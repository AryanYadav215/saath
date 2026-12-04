const categories = ['Children & Families', 'Environment', 'Education', 'Community Care'];
const examples = [
  {
    id: 'mela', title: 'A day at the mela', category: categories[0], city: 'Jaipur, Rajasthan', organizer: 'Saath demo',
    description: 'Give children from a local care home a joyful day of rides, games and chaat. The care home would lead the outing, with its staff accompanying the group. Volunteers can help the organizer with transport, tickets and activity kits.',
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

async function list(db, user) {
  const [ideas, roles, contacts] = await db.batch([
    db.prepare('SELECT * FROM ideas ORDER BY created_at DESC, id DESC'),
    db.prepare(`SELECT roles.*, COUNT(offers.user_id) AS filled,
      MAX(CASE WHEN offers.user_id = ? THEN 1 ELSE 0 END) AS joined
      FROM roles LEFT JOIN offers ON offers.role_id = roles.id
      GROUP BY roles.id ORDER BY roles.position`).bind(user),
    db.prepare(`SELECT offers.role_id, offers.display_name, offers.contact FROM offers
      JOIN roles ON roles.id = offers.role_id JOIN ideas ON ideas.id = roles.idea_id
      WHERE ideas.owner_id = ?`).bind(user),
  ]);
  const rolesByIdea = new Map();
  const contactsByRole = new Map();
  for (const contact of contacts.results) {
    if (!contactsByRole.has(contact.role_id)) contactsByRole.set(contact.role_id, []);
    contactsByRole.get(contact.role_id).push({ name: contact.display_name, contact: contact.contact });
  }
  for (const role of roles.results) {
    if (!rolesByIdea.has(role.idea_id)) rolesByIdea.set(role.idea_id, []);
    rolesByIdea.get(role.idea_id).push({ id: role.id, title: role.title, capacity: role.capacity, filled: role.filled, joined: Boolean(role.joined), offers: contactsByRole.get(role.id) ?? [] });
  }
  return ideas.results.map(({ id, title, category, city, description, organizer, owner_id, completed }) => ({
    id, title, category, city, description, organizer, completed: Boolean(completed), own: owner_id === user, roles: rolesByIdea.get(id) ?? [],
  }));
}

async function create(db, user, body) {
  const title = clean(body.title, 80);
  const city = clean(body.city, 70);
  const organizer = clean(body.organizer, 60);
  const description = clean(body.description, 1500);
  const category = clean(body.category, 40);
  const roles = Array.isArray(body.roles) && body.roles.length <= 6 ? body.roles : [];
  if (!title || !city || !organizer || !description || !categories.includes(category) || !roles.length) return fail('Fill in the idea details and add at least one volunteer role.');
  if (roles.some(role => !role || !clean(role.title, 70) || !Number.isInteger(role.capacity) || role.capacity < 1 || role.capacity > 50)) return fail('Give each role a name and between 1 and 50 spots.');
  const id = crypto.randomUUID();
  await db.batch([
    db.prepare('INSERT INTO ideas (id, title, category, city, description, organizer, owner_id) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(id, title, category, city, description, organizer, user),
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
    WHERE roles.id = ? AND ideas.completed = 0 AND ideas.owner_id != ?
    AND (SELECT COUNT(*) FROM offers WHERE offers.role_id = roles.id) < roles.capacity`).bind(user, name, contact, role, user).run();
  if (result.meta.changes || await db.prepare('SELECT 1 FROM offers WHERE role_id = ? AND user_id = ?').bind(role, user).first()) return json({ ok: true });
  return fail('This role is already full or closed.', 409);
}

async function api(request, env, pathname) {
  const user = request.headers.get('oai-authenticated-user-id') || '';
  if (request.method === 'GET' && pathname === '/api/ideas') return json({ signedIn: Boolean(user), ideas: [...await list(env.DB, user), ...examples] });
  if (!user) return fail('Sign in to continue.', 401);
  if (request.headers.get('origin') && request.headers.get('origin') !== new URL(request.url).origin) return fail('Invalid request origin.', 403);
  let body = {};
  if (request.method === 'POST') {
    if (!request.headers.get('content-type')?.includes('application/json')) return fail('Expected a JSON request.', 415);
    const raw = await request.text();
    if (raw.length > 12000) return fail('The submission is too long.', 413);
    try { body = JSON.parse(raw); } catch { return fail('Invalid submission.'); }
    if (!body || typeof body !== 'object' || Array.isArray(body)) return fail('Invalid submission.');
  }
  if (request.method === 'POST' && pathname === '/api/ideas') return create(env.DB, user, body);
  const completion = pathname.match(/^\/api\/ideas\/([\da-f-]{36})\/complete$/);
  if (request.method === 'POST' && completion) {
    const result = await env.DB.prepare('UPDATE ideas SET completed = 1 WHERE id = ? AND owner_id = ?').bind(completion[1], user).run();
    return result.meta.changes ? json({ ok: true }) : fail('You can only close your own idea.', 403);
  }
  const role = pathname.match(/^\/api\/roles\/([\da-f-]{36})\/offer$/);
  if (role && ['POST', 'DELETE'].includes(request.method)) return offer(env.DB, user, role[1], request.method, body);
  return fail('Page not found.', 404);
}

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname.startsWith('/api/')) {
      try { return await api(request, env, pathname); }
      catch (error) {
        console.error(error);
        return fail('The community board could not be updated. Please try again.', 500);
      }
    }
    const asset = Object.hasOwn(assets, pathname) ? assets[pathname] : null;
    if (!asset) return new Response('Page not found', { status: 404 });
    return new Response(request.method === 'HEAD' ? null : Uint8Array.from(atob(asset[1]), char => char.charCodeAt(0)), {
      headers: { 'Content-Type': asset[0], 'X-Content-Type-Options': 'nosniff' },
    });
  },
};
