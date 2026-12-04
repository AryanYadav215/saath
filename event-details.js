const detailLengths = { venue: 140, startsAt: 5, agenda: 1500, preparation: 800, accessibility: 800 };
const eventIdPattern = '(?:mela|garden|books|[a-f0-9-]{36})';
const eventPagePath = new RegExp(`^/ideas/(${eventIdPattern})$`);
const eventApiPath = new RegExp(`^/api/ideas/(${eventIdPattern})$`);

function eventDetails(body) {
  const date = clean(body.eventDate, 10);
  if (body.eventDate && (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date)) return fail('Enter a valid event date.');
  const details = { eventDate: date || null };
  for (const [key, max] of Object.entries(detailLengths)) {
    const value = body[key];
    if (value != null && (typeof value !== 'string' || value.trim().length > max)) return fail(`Check the event details. One field is longer than ${max} characters.`);
    details[key] = clean(value, max);
  }
  if (details.startsAt && !/^([01]\d|2[0-3]):[0-5]\d$/.test(details.startsAt)) return fail('Enter a valid local start time.');
  return details;
}

async function updateDetails(db, user, id, body) {
  const details = eventDetails(body);
  if (details instanceof Response) return details;
  const result = await db.prepare(`UPDATE ideas SET event_date = ?, venue = ?, starts_at = ?, agenda = ?, preparation = ?, accessibility = ?
    WHERE id = ? AND owner_id = ? AND completed = 0 AND hidden = 0`).bind(...Object.values(details), id, user).run();
  return result.meta.changes ? json({ ok: true }) : fail('Only the organizer can edit an open event.', 403);
}

async function getEvent(db, user, id) {
  const sample = examples.find(idea => idea.id === id);
  if (sample) return json({ ...sample, volunteers: [], host: null });
  const [ideaResult, roleResult, volunteerResult] = await db.batch([
    db.prepare(`SELECT i.id, i.title, i.description, i.category, i.city, i.organizer, i.completed,
      i.owner_id = ? AS own, i.event_date AS eventDate, i.starts_at AS startsAt, i.venue, i.agenda, i.preparation, i.accessibility,
      COALESCE(p.display_name, a.display_name, i.organizer) AS hostName, COALESCE(p.bio, '') AS hostBio,
      (SELECT COUNT(*) FROM ideas previous WHERE previous.owner_id = i.owner_id AND previous.completed = 1 AND previous.hidden = 0) AS eventsOrganized,
      (SELECT COUNT(*) FROM attendance WHERE user_id = i.owner_id) AS eventsAttended,
      EXISTS(SELECT 1 FROM saved_ideas WHERE user_id = ? AND idea_id = i.id) AS saved
      FROM ideas i LEFT JOIN profiles p ON p.user_id = i.owner_id LEFT JOIN accounts a ON a.id = i.owner_id
      WHERE i.id = ? AND i.hidden = 0`).bind(user, user, id),
    db.prepare(`SELECT r.id, r.title, r.capacity, COUNT(o.user_id) AS filled, MAX(CASE WHEN o.user_id = ? THEN 1 ELSE 0 END) AS joined
      FROM roles r JOIN ideas i ON i.id = r.idea_id LEFT JOIN offers o ON o.role_id = r.id
      WHERE i.id = ? AND i.hidden = 0 GROUP BY r.id ORDER BY r.position`).bind(user, id),
    db.prepare(`SELECT p.display_name AS name, p.bio, GROUP_CONCAT(r.title, char(10)) AS roles,
      (SELECT COUNT(*) FROM attendance a WHERE a.user_id = p.user_id) AS eventsAttended,
      EXISTS (SELECT 1 FROM attendance a WHERE a.user_id = p.user_id AND a.idea_id = i.id) AS attended
      FROM ideas i JOIN roles r ON r.idea_id = i.id JOIN offers o ON o.role_id = r.id JOIN profiles p ON p.user_id = o.user_id
      WHERE i.id = ? AND i.hidden = 0 AND p.show_on_events = 1 GROUP BY p.user_id ORDER BY p.display_name COLLATE NOCASE, p.user_id`).bind(id),
  ]);
  const result = ideaResult.results[0];
  if (!result) return fail('This idea is unavailable.', 404);
  const { hostName, hostBio, eventsOrganized, eventsAttended, ...idea } = result;
  return json({ ...idea, host: { name: hostName, bio: hostBio, eventsOrganized, eventsAttended }, roles: roleResult.results, volunteers: volunteerResult.results });
}
