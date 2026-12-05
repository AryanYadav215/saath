const categories = ['Children & Families', 'Environment', 'Education', 'Community Care'];
const examples = [
  {
    id: 'mela', title: 'A day at the mela', category: categories[0], city: 'Jaipur, Rajasthan', organizer: 'Saath demo',
    description: 'Give children from a local care home a joyful day of rides, games and chaat. The care home would lead the outing, with its staff accompanying the group. Volunteers can help the organizer with transport, tickets and activity kits.',
    venue: 'Local mela · meeting point to be confirmed',
    agenda: 'Meet the care home team at the agreed meeting point. Help set up activity kits and coordinate tickets with staff. Finish with a group check-out led by the care home.',
    preparation: 'Bring water and comfortable shoes. Agree your role with the organizer beforehand. The care home staff accompany the children throughout the outing.',
    accessibility: 'The organizer would confirm step-free access and quiet rest areas with the fair before announcing the route.',
    roles: [['Transport coordination', 2], ['Fair tickets and logistics', 3], ['Activity kits', 4]],
  },
  {
    id: 'garden', title: 'Bring the park back to life', category: categories[1], city: 'Pune, Maharashtra', organizer: 'Saath demo',
    description: 'Spend a Sunday morning clearing litter and planting native flowers in a neighbourhood park. Bring a pair of gloves and help make the space welcoming again.',
    roles: [['Planting crew', 5], ['Cleanup crew', 6], ['Tools and supplies', 2]],
  },
  {
    id: 'books', title: 'Build a little street library', category: categories[2], city: 'Bengaluru, Karnataka', organizer: 'Saath demo',
    description: 'Turn an unused corner into a free neighbourhood book exchange. Help gather books, build shelves, or take a turn looking after the library.',
    roles: [['Book collection', 4], ['Build the shelves', 2], ['Library upkeep', 3]],
  },
].map(idea => ({ ...idea, sample: true, roles: idea.roles.map(([title, capacity], index) => ({ id: `${idea.id}-${index}`, title, capacity, filled: 0, joined: false })) }));

const json = (data, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
const fail = (error, status = 400) => json({ error }, status);
const clean = (value, max) => typeof value === 'string' && value.trim().length <= max ? value.trim() : '';
const pointsPerEvent = 10;
const publicPages = new Set(['/login', '/signup', '/verify', '/recover', '/reset', '/pricing', '/about']);
async function attendanceRef(role, user) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${role}:${user}`));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

async function profile(db, user) {
  return db.prepare(`SELECT display_name AS name, city, region, country, ranked, bio, show_on_events AS showOnEvents,
    (SELECT COUNT(*) FROM attendance WHERE user_id = ?) AS events,
    (SELECT COUNT(*) FROM ideas WHERE owner_id = ?) AS projects,
    (SELECT COUNT(*) FROM saved_ideas WHERE user_id = ?) AS saved
    FROM (SELECT 1) LEFT JOIN profiles ON profiles.user_id = ?`).bind(user, user, user, user).first();
}

async function saveProfile(db, user, body) {
  const name = clean(body.name, 60);
  const city = clean(body.city, 70);
  const region = clean(body.region, 70);
  const country = clean(body.country, 2).toUpperCase();
  const bio = clean(body.bio, 500);
  if (!name || !city || !region || !/^[A-Z]{2}$/.test(country)) return fail('Enter a display name, area, state and two-letter country code.');
  if (body.bio != null && (typeof body.bio !== 'string' || body.bio.trim().length > 500)) return fail('Keep your bio to 500 characters.');
  await db.prepare(`INSERT INTO profiles (user_id, display_name, city, region, country, ranked, bio, show_on_events) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (user_id) DO UPDATE SET display_name = excluded.display_name, city = excluded.city,
      region = excluded.region, country = excluded.country, ranked = excluded.ranked,
      bio = excluded.bio, show_on_events = excluded.show_on_events`).bind(user, name, city, region, country, Number(body.ranked === true), bio, Number(body.showOnEvents === true)).run();
  return json({ ok: true });
}

async function leaderboard(db, user, scope) {
  const areas = { city: ['AND p.region = ? COLLATE NOCASE AND p.city = ? COLLATE NOCASE', ['region', 'city']], region: ['AND p.region = ? COLLATE NOCASE', ['region']], country: ['', []] };
  if (!Object.hasOwn(areas, scope)) return fail('Choose an area, state or country.');
  const location = await profile(db, user);
  if (!location.country) return json({ needsProfile: true, pointsPerEvent, rows: [] });
  const [filter, fields] = areas[scope];
  const { results } = await db.prepare(`SELECT p.display_name AS name, p.city, p.region, COUNT(a.idea_id) AS events
    FROM profiles p JOIN attendance a ON a.user_id = p.user_id
    WHERE p.ranked = 1 AND p.country = ? ${filter}
    GROUP BY p.user_id ORDER BY events DESC, p.display_name COLLATE NOCASE, p.user_id LIMIT 50`)
    .bind(location.country, ...fields.map(field => location[field])).all();
  return json({ location, pointsPerEvent, rows: results });
}

async function allowAction(db, user, action, maximum) {
  const bucket = Math.floor(Date.now() / 3600000);
  const [result] = await db.batch([
    db.prepare(`INSERT INTO action_limits (user_id, action, bucket, attempts) VALUES (?, ?, ?, 1)
      ON CONFLICT (user_id, action, bucket) DO UPDATE SET attempts = attempts + 1 WHERE attempts < ?`).bind(user, action, bucket, maximum),
    db.prepare('DELETE FROM action_limits WHERE bucket < ?').bind(bucket - 24),
  ]);
  return Boolean(result.meta.changes);
}

async function checkAttendance(db, organizer, idea, role, reference, attended) {
  const { results } = await db.prepare(`SELECT o.user_id FROM offers o JOIN roles r ON r.id = o.role_id
    JOIN ideas i ON i.id = r.idea_id WHERE r.id = ? AND i.id = ? AND i.owner_id = ? AND i.completed = 1 AND i.hidden = 0`)
    .bind(role, idea, organizer).all();
  const references = await Promise.all(results.map(offer => attendanceRef(role, offer.user_id)));
  const candidate = results[references.indexOf(reference)];
  if (!candidate) return fail('Only the organizer can confirm a volunteer on a completed idea.', 403);
  if (attended) {
    await db.prepare('INSERT OR IGNORE INTO attendance (idea_id, user_id) VALUES (?, ?)').bind(idea, candidate.user_id).run();
  } else {
    await db.prepare('DELETE FROM attendance WHERE idea_id = ? AND user_id = ?').bind(idea, candidate.user_id).run();
  }
  return json({ ok: true });
}

async function readBody(request) {
  if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') return fail('Expected a JSON request.', 415);
  if (!request.body) return fail('Invalid submission.');
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let raw = '';
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > 12000) {
      await reader.cancel();
      return fail('The submission is too long.', 413);
    }
    raw += decoder.decode(value, { stream: true });
  }
  try {
    const body = JSON.parse(raw + decoder.decode());
    return body && typeof body === 'object' && !Array.isArray(body) ? body : fail('Invalid submission.');
  } catch { return fail('Invalid submission.'); }
}

async function list(db, user) {
  const [ideas, roles, contacts] = await db.batch([
    db.prepare(`SELECT ideas.*, EXISTS (SELECT 1 FROM attendance WHERE idea_id = ideas.id AND user_id = ?) AS attended,
      EXISTS (SELECT 1 FROM saved_ideas WHERE idea_id = ideas.id AND user_id = ?) AS saved
      FROM ideas WHERE hidden = 0 ORDER BY created_at DESC, id DESC`).bind(user, user),
    db.prepare(`SELECT roles.*, COUNT(offers.user_id) AS filled,
      MAX(CASE WHEN offers.user_id = ? THEN 1 ELSE 0 END) AS joined
      FROM roles LEFT JOIN offers ON offers.role_id = roles.id
      WHERE EXISTS (SELECT 1 FROM ideas WHERE ideas.id = roles.idea_id AND hidden = 0)
      GROUP BY roles.id ORDER BY roles.position`).bind(user),
    db.prepare(`SELECT offers.user_id, offers.role_id, offers.display_name, offers.contact,
      attendance.user_id IS NOT NULL AS attended FROM offers
      JOIN roles ON roles.id = offers.role_id JOIN ideas ON ideas.id = roles.idea_id
      LEFT JOIN attendance ON attendance.idea_id = ideas.id AND attendance.user_id = offers.user_id
      WHERE ideas.owner_id = ? AND ideas.hidden = 0`).bind(user),
  ]);
  const rolesByIdea = new Map();
  const contactsByRole = new Map();
  const references = await Promise.all(contacts.results.map(contact => attendanceRef(contact.role_id, contact.user_id)));
  for (const [index, contact] of contacts.results.entries()) {
    if (!contactsByRole.has(contact.role_id)) contactsByRole.set(contact.role_id, []);
    contactsByRole.get(contact.role_id).push({ reference: references[index], name: contact.display_name, contact: contact.contact, attended: Boolean(contact.attended) });
  }
  for (const role of roles.results) {
    if (!rolesByIdea.has(role.idea_id)) rolesByIdea.set(role.idea_id, []);
    rolesByIdea.get(role.idea_id).push({ id: role.id, title: role.title, capacity: role.capacity, filled: role.filled, joined: Boolean(role.joined), offers: contactsByRole.get(role.id) ?? [] });
  }
  return ideas.results.map(({ id, title, category, city, description, organizer, owner_id, completed, attended, saved, event_date }) => ({
    id, title, category, city, description, organizer, eventDate: event_date, saved: Boolean(saved), completed: Boolean(completed), attended: Boolean(attended), own: owner_id === user, roles: rolesByIdea.get(id) ?? [],
  }));
}

async function create(db, user, body) {
  const title = clean(body.title, 80);
  const city = clean(body.city, 70);
  const organizer = clean(body.organizer, 60);
  const description = clean(body.description, 1500);
  const details = eventDetails(body);
  const category = clean(body.category, 40);
  const roles = Array.isArray(body.roles) && body.roles.length <= 6 ? body.roles : [];
  if (!title || !city || !organizer || !description || !categories.includes(category) || !roles.length) return fail('Fill in the idea details and add at least one volunteer role.');
  if (details instanceof Response) return details;
  if (roles.some(role => !role || !clean(role.title, 70) || !Number.isInteger(role.capacity) || role.capacity < 1 || role.capacity > 50)) return fail('Give each role a name and between 1 and 50 spots.');
  const id = crypto.randomUUID();
  await db.batch([
    db.prepare(`INSERT INTO ideas (id, title, category, city, description, organizer, owner_id, event_date, venue, starts_at, agenda, preparation, accessibility)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(id, title, category, city, description, organizer, user, ...Object.values(details)),
    ...roles.map((role, position) => db.prepare('INSERT INTO roles (id, idea_id, title, capacity, position) VALUES (?, ?, ?, ?, ?)').bind(crypto.randomUUID(), id, role.title.trim(), role.capacity, position)),
  ]);
  return json({ id }, 201);
}

async function offer(db, user, role, method, body) {
  if (method === 'DELETE') {
    await db.prepare(`DELETE FROM offers WHERE role_id = ? AND user_id = ? AND EXISTS
      (SELECT 1 FROM roles JOIN ideas ON ideas.id = roles.idea_id WHERE roles.id = offers.role_id AND ideas.completed = 0)`).bind(role, user).run();
    return json({ ok: true });
  }
  const name = clean(body.name, 60);
  const contact = clean(body.contact, 180);
  if (!name || !contact) return fail('Enter your name and a way for the organizer to reach you.');
  const result = await db.prepare(`INSERT OR IGNORE INTO offers (role_id, user_id, display_name, contact)
    SELECT roles.id, ?, ?, ? FROM roles JOIN ideas ON ideas.id = roles.idea_id
    WHERE roles.id = ? AND ideas.completed = 0 AND ideas.hidden = 0 AND ideas.owner_id != ?
    AND (SELECT COUNT(*) FROM offers WHERE offers.role_id = roles.id) < roles.capacity`).bind(user, name, contact, role, user).run();
  if (result.meta.changes || await db.prepare('SELECT 1 FROM offers WHERE role_id = ? AND user_id = ?').bind(role, user).first()) return json({ ok: true });
  return fail('This role is already full or closed.', 409);
}

async function api(request, env, pathname) {
  const method = request.method;
  const db = env.DB;
  const origin = request.headers.get('origin');
  const ownOrigin = new URL(request.url).origin;
  if (method !== 'GET' && (request.headers.get('sec-fetch-site') === 'cross-site' || (origin && origin !== ownOrigin))) return fail('Invalid request origin.', 403);
  if (pathname.startsWith('/api/auth/')) {
    if (origin !== ownOrigin) return fail('Invalid request origin.', 403);
    const authBody = method === 'POST' ? await readBody(request) : {};
    return authBody instanceof Response ? authBody : authRoute(request, env, pathname, authBody);
  }
  const signedIn = await sessionAccount(request, env);
  if (!signedIn) return fail('Sign in to continue.', 401);
  const user = signedIn.id;
  if (pathname === '/api/feed' && method === 'GET') return feedOverview(db, signedIn, new URL(request.url).searchParams.get('scope') === 'all' ? 'all' : 'nearby');
  if (pathname === '/api/feed' && method === 'POST') {
    if (origin !== ownOrigin) return fail('Invalid request origin.', 403);
    return createFeedPost(request, env, signedIn);
  }
  if (pathname === '/api/opportunities' && method === 'GET') return opportunities(db, signedIn);
  const media = pathname.match(/^\/api\/feed\/([a-f0-9-]{36})\/media$/);
  if (media && method === 'GET') return serveFeedMedia(request, env, signedIn, media[1]);
  const event = pathname.match(eventApiPath);
  if (event && method === 'GET') return getEvent(db, user, event[1]);
  if (method === 'GET' && pathname === '/api/ideas') return json({ signedIn: true, ideas: [...await list(db, user), ...examples] });
  if (method === 'GET' && pathname === '/api/profile') {
    const record = await profile(db, user);
    return json({ ...record, name: record.name || signedIn.name, email: signedIn.email, admin: isAdmin(env, signedIn), pointsPerEvent });
  }
  if (method === 'GET' && pathname === '/api/admin') return isAdmin(env, signedIn) ? moderationQueue(db) : fail('Administrator access is required.', 403);
  if (method === 'GET' && pathname === '/api/pilot') {
    const enquiry = await db.prepare('SELECT organization, description FROM pilot_enquiries WHERE account_id = ?').bind(user).first();
    return json({ email: signedIn.email, enquiry: enquiry ?? null });
  }
  if (method === 'GET' && pathname === '/api/leaderboard') return leaderboard(db, user, new URL(request.url).searchParams.get('scope') || 'city');
  let body = {};
  if (method === 'POST') {
    body = await readBody(request);
    if (body instanceof Response) return body;
  }
  if (method === 'POST' && pathname === '/api/profile') {
    if (!await allowAction(db, user, 'profile', 20)) return fail('Too many updates. Please try again later.', 429);
    return saveProfile(db, user, body);
  }
  if (pathname === '/api/opportunities' && method === 'POST') return postPaidRole(db, signedIn, body);
  const paid = pathname.match(/^\/api\/opportunities\/([a-f0-9-]{36})\/(apply|close)$/);
  if (paid && method === 'POST') {
    if (paid[2] === 'apply') return applyPaidRole(db, signedIn, paid[1], body);
    const changed = await db.prepare('UPDATE paid_roles SET closed=1 WHERE id=? AND account_id=?').bind(paid[1],user).run();
    return changed.meta.changes ? json({ ok: true }) : fail('You can only close your own listings.', 403);
  }
  const update = pathname.match(/^\/api\/feed\/([a-f0-9-]{36})(\/respond)?$/);
  if (update && update[2] && method === 'POST') return respondToAppeal(db, signedIn, update[1], body);
  if (update && !update[2] && method === 'DELETE') {
    const changed = await db.prepare("UPDATE feed_posts SET status='removed' WHERE id=? AND author_id=?").bind(update[1],user).run();
    if (!changed.meta.changes) return fail('You can only remove your own posts.', 403);
    if (env.MEDIA) await env.MEDIA.delete(update[1]).catch(() => {});
    return json({ ok: true });
  }
  const ops = pathname.match(/^\/api\/admin\/(feed|plans)\/([a-f0-9-]{36})$/);
  if (ops && method === 'POST') {
    if (!isAdmin(env, signedIn)) return fail('Administrator access is required.', 403);
    if (ops[1] === 'plans') return setOrganizationPlan(db, ops[2], body);
    if (!['approved','rejected'].includes(body.status)) return fail('Choose whether to publish the post.');
    const changed = await db.prepare("UPDATE feed_posts SET status=? WHERE id=? AND status!='removed'").bind(body.status,ops[2]).run();
    return changed.meta.changes ? json({ ok: true }) : fail('Post not found.', 404);
  }
  const detailEdit = pathname.match(/^\/api\/ideas\/([a-f0-9-]{36})\/details$/);
  if (detailEdit && method === 'POST') {
    if (!await allowAction(db, user, 'edit-event', 20)) return fail('You’ve reached the hourly editing limit.', 429);
    return updateDetails(db, user, detailEdit[1], body);
  }
  if (method === 'POST' && pathname === '/api/pilot') return pilotEnquiry(db, signedIn, body);
  const report = pathname.match(/^\/api\/ideas\/([\da-f-]{36})\/report$/);
  if (method === 'POST' && report) return saveReport(db, user, report[1], body);
  const review = pathname.match(/^\/api\/admin\/reports\/([\da-f-]{36})$/);
  if (method === 'POST' && review) return isAdmin(env, signedIn) ? moderate(db, review[1], body.action) : fail('Administrator access is required.', 403);
  if (method === 'POST' && pathname === '/api/ideas') {
    if (!await allowAction(db, user, 'post', 3)) return fail('You have reached the hourly posting limit.', 429);
    return create(db, user, body);
  }
  const saved = pathname.match(/^\/api\/ideas\/([\da-f-]{36})\/save$/);
  if (saved && ['POST', 'DELETE'].includes(method)) {
    if (!await allowAction(db, user, 'save', 60)) return fail('Too many changes to saved ideas. Please try again later.', 429);
    if (method === 'POST') {
      await db.prepare('INSERT OR IGNORE INTO saved_ideas (user_id, idea_id) SELECT ?, id FROM ideas WHERE id = ? AND hidden = 0').bind(user, saved[1]).run();
    } else {
      await db.prepare('DELETE FROM saved_ideas WHERE user_id = ? AND idea_id = ?').bind(user, saved[1]).run();
    }
    return json({ ok: true });
  }
  const attendance = pathname.match(/^\/api\/ideas\/([\da-f-]{36})\/attendance\/([\da-f-]{36})\/([\da-f]{64})$/);
  if (attendance && ['POST', 'DELETE'].includes(method)) {
    if (!await allowAction(db, user, 'attendance', 350)) return fail('Too many attendance updates. Please try again later.', 429);
    return checkAttendance(db, user, attendance[1], attendance[2], attendance[3], method === 'POST');
  }
  const completion = pathname.match(/^\/api\/ideas\/([\da-f-]{36})\/complete$/);
  if (request.method === 'POST' && completion) {
    const result = await env.DB.prepare('UPDATE ideas SET completed = 1, completed_at = COALESCE(completed_at, CURRENT_TIMESTAMP) WHERE id = ? AND owner_id = ? AND hidden = 0').bind(completion[1], user).run();
    return result.meta.changes ? json({ ok: true }) : fail('You can only close your own idea.', 403);
  }
  const role = pathname.match(/^\/api\/roles\/([\da-f-]{36})\/offer$/);
  if (role && ['POST', 'DELETE'].includes(method)) {
    if (!await allowAction(db, user, 'offer', 20)) return fail('You have reached the hourly volunteer action limit.', 429);
    return offer(db, user, role[1], method, body);
  }
  return fail('Page not found.', 404);
}

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname === '/healthz' && request.method === 'GET') {
      try { await env.DB.prepare('SELECT 1 FROM accounts LIMIT 1').first(); return json({ status: 'ok' }); }
      catch { return json({ status: 'unavailable' }, 503); }
    }
    if (pathname.startsWith('/api/')) {
      try { return await api(request, env, pathname); }
      catch (error) {
        console.error(error);
        return fail('The community board could not be updated. Please try again.', 500);
      }
    }
    const eventPage = eventPagePath.test(pathname);
    const asset = eventPage ? assets['/ideas/:id'] : Object.hasOwn(assets, pathname) ? assets[pathname] : null;
    if (!asset) return new Response('Page not found', { status: 404 });
    if (request.method !== 'GET' && request.method !== 'HEAD') return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } });
    const isPage = asset[0].startsWith('text/html');
    if (isPage && !publicPages.has(pathname)) {
      try {
        const account = await sessionAccount(request, env);
        if (!account) return new Response(null, { status: 302, headers: { Location: eventPage ? `/login?next=${encodeURIComponent(pathname)}` : '/login', 'Cache-Control': 'no-store' } });
        if (pathname === '/admin' && !isAdmin(env, account)) return new Response('Administrator access is required.', { status: 403, headers: { 'Cache-Control': 'no-store' } });
      } catch (error) {
        console.error(error.message);
        return new Response('The sign-in service is temporarily unavailable.', { status: 503 });
      }
    }
    return new Response(request.method === 'HEAD' ? null : Uint8Array.from(atob(asset[1]), char => char.charCodeAt(0)), {
      headers: {
        'Content-Type': asset[0], 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
        ...(isPage ? { 'Cache-Control': 'no-store', 'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; object-src 'none'; base-uri 'none'; form-action 'self'" } : {}),
      },
    });
  },
};
