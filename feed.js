const mediaMax = 12 * 1024 * 1024;
const mediaTypes = new Set(['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/webm']);
const regionalCity = "TRIM(SUBSTR(i.city, 1, INSTR(i.city || ',', ',') - 1))";

async function feedOverview(db, account, scope) {
  const location = await profile(db, account.id);
  const hasLocation = Boolean(location.city && location.region && location.country);
  const nearby = scope !== 'all' && hasLocation;
  const postRegion = nearby ? 'AND f.city = ? COLLATE NOCASE AND f.region = ? COLLATE NOCASE AND f.country = ?' : '';
  const projectRegion = nearby ? `AND ${regionalCity} = ? COLLATE NOCASE AND (p.country IS NULL OR (p.region = ? COLLATE NOCASE AND p.country = ?))` : '';
  const region = nearby ? [location.city, location.region, location.country] : [];
  const [posts, events, own, eligible, responses] = await db.batch([
    db.prepare(`SELECT f.id, f.kind, f.title, f.body, f.city, f.region, f.created_at AS createdAt,
      f.author_name AS author, f.idea_id AS ideaId, f.media_type AS mediaType,
      f.author_id = ? AS own, EXISTS(SELECT 1 FROM feed_responses WHERE post_id = f.id AND user_id = ?) AS responded
      FROM feed_posts f LEFT JOIN ideas i ON i.id = f.idea_id WHERE f.status = 'approved' AND (f.idea_id IS NULL OR i.hidden = 0) ${postRegion}
      ORDER BY f.created_at DESC, f.id DESC LIMIT 24`).bind(account.id, account.id, ...region),
    db.prepare(`SELECT i.id, i.title, i.description AS body, i.city, i.organizer AS author,
      CASE WHEN i.completed = 1 THEN 'achievement' ELSE 'idea' END AS kind,
      COALESCE(i.completed_at, i.created_at) AS createdAt, i.id AS ideaId
      FROM ideas i LEFT JOIN profiles p ON p.user_id = i.owner_id WHERE i.hidden = 0 ${projectRegion}
      ORDER BY COALESCE(i.completed_at, i.created_at) DESC, i.id DESC LIMIT 24`).bind(...region),
    db.prepare(`SELECT id, title, kind, status, media_type AS mediaType FROM feed_posts WHERE author_id = ? AND status != 'removed' ORDER BY created_at DESC LIMIT 20`).bind(account.id),
    db.prepare(`SELECT i.id, i.title FROM ideas i WHERE i.hidden = 0 AND (i.owner_id = ? OR EXISTS
      (SELECT 1 FROM attendance a WHERE a.idea_id = i.id AND a.user_id = ?)) ORDER BY i.created_at DESC LIMIT 50`).bind(account.id, account.id),
    db.prepare(`SELECT f.title, r.name, r.email, r.message FROM feed_responses r JOIN feed_posts f ON f.id = r.post_id
      WHERE f.author_id = ? AND f.status = 'approved' ORDER BY r.rowid DESC LIMIT 30`).bind(account.id),
  ]);
  const items = scope === 'nearby' && !hasLocation ? [] : [...posts.results, ...events.results].sort((a,b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id)).slice(0, 30);
  return json({ location: hasLocation ? location.city : null, items, own: own.results, events: eligible.results, responses: responses.results });
}

async function uploadForm(request) {
  if (!request.headers.get('content-type')?.startsWith('multipart/form-data;')) return fail('Upload using the post form.', 415);
  const limit = mediaMax + 64 * 1024;
  if (Number(request.headers.get('content-length')) > limit || !request.body) return fail('Files must be 12 MB or smaller.', 413);
  const reader = request.body.getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) { await reader.cancel(); return fail('Files must be 12 MB or smaller.', 413); }
    chunks.push(value);
  }
  try { return await new Response(new Blob(chunks), { headers: { 'Content-Type': request.headers.get('content-type') } }).formData(); }
  catch { return fail('The file could not be read. Choose it again.'); }
}

function mediaSignature(type, data) {
  const bytes = new Uint8Array(data, 0, Math.min(data.byteLength, 16));
  const ascii = (start, end) => String.fromCharCode(...bytes.slice(start, end));
  if (type === 'image/jpeg') return bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
  if (type === 'image/png') return bytes[0] === 137 && ascii(1, 4) === 'PNG' && bytes[4] === 13 && bytes[5] === 10;
  if (type === 'image/webp') return ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP';
  if (type === 'video/mp4') return ascii(4, 8) === 'ftyp';
  return bytes[0] === 26 && bytes[1] === 69 && bytes[2] === 223 && bytes[3] === 163;
}

async function createFeedPost(request, env, account) {
  const db = env.DB;
  const location = await profile(db, account.id);
  if (!location.city || !location.region || !location.country) return fail('Set your city, state and country in Profile first.');
  if (!await allowAction(db, account.id, 'feed-post', 4)) return fail('You’ve reached the hourly post limit.', 429);
  const form = await uploadForm(request);
  if (form instanceof Response) return form;
  const kind = form.get('kind');
  const title = clean(form.get('title'), 100);
  const body = clean(form.get('body'), 1400);
  const event = clean(form.get('ideaId'), 36);
  const file = form.get('media');
  const hasFile = file instanceof File && file.size > 0;
  let city = location.city;
  if (!['event','help'].includes(kind) || !title || !body || form.get('consent') !== 'yes') return fail('Add a title, details and confirm consent before posting.');
  if (kind === 'event') {
    const allowed = await db.prepare(`SELECT ${regionalCity} AS city FROM ideas i WHERE i.id = ? AND i.hidden = 0 AND (i.owner_id = ? OR EXISTS
      (SELECT 1 FROM attendance WHERE idea_id = i.id AND user_id = ?))`).bind(event, account.id, account.id).first();
    if (!allowed || !hasFile || !file.type.startsWith('image/')) return fail('Choose an event you organized or attended and add a photo.');
    city = allowed.city || city;
  }
  const id = crypto.randomUUID();
  if (hasFile) {
    if (!env.MEDIA) return fail('Media storage is temporarily unavailable.', 503);
    if (file.size > mediaMax || !mediaTypes.has(file.type)) return fail('Use a JPG, PNG, WebP, MP4 or WebM file up to 12 MB.');
    const bytes = await file.arrayBuffer();
    if (!mediaSignature(file.type, bytes)) return fail('The file type doesn’t match the uploaded file.');
    await env.MEDIA.put(id, bytes);
  }
  try {
    await db.prepare(`INSERT INTO feed_posts (id,author_id,author_name,kind,title,body,city,region,country,idea_id,media_type,media_size,status)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?, 'pending')`).bind(id, account.id, location.name || account.name, kind, title, body, city, location.region,
      location.country, kind === 'event' ? event : null, hasFile ? file.type : null, hasFile ? file.size : null).run();
  } catch (error) {
    if (hasFile) await env.MEDIA.delete(id).catch(() => {});
    throw error;
  }
  return json({ id, status: 'pending' }, 201);
}

function mediaRange(value, size) {
  if (!value) return undefined;
  const match = /^bytes=(\d*)-(\d*)$/.exec(value);
  if (!match || (!match[1] && !match[2])) return null;
  const offset = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = !match[1] || !match[2] ? size - 1 : Math.min(size - 1, Number(match[2]));
  return offset < size && end >= offset ? { offset, length: end - offset + 1 } : null;
}

async function serveFeedMedia(request, env, account, id) {
  const post = await env.DB.prepare(`SELECT f.author_id, f.status, f.media_type, f.media_size, i.hidden AS eventHidden
    FROM feed_posts f LEFT JOIN ideas i ON i.id = f.idea_id WHERE f.id = ? AND f.media_type IS NOT NULL AND f.status != 'removed'`).bind(id).first();
  if (!post || !env.MEDIA || ((post.status !== 'approved' || post.eventHidden) && post.author_id !== account.id && !isAdmin(env, account))) return fail('Media not available.', 404);
  const range = mediaRange(request.headers.get('range'), post.media_size);
  if (range === null) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${post.media_size}` } });
  const object = await env.MEDIA.get(id, range ? { range } : undefined);
  if (!object) return fail('Media not available.', 404);
  const headers = { 'Content-Type': post.media_type, 'Content-Length': String(range?.length ?? post.media_size), 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };
  if (range) headers['Content-Range'] = `bytes ${range.offset}-${range.offset + range.length - 1}/${post.media_size}`;
  return new Response(object.body, { status: range ? 206 : 200, headers });
}

async function respondToAppeal(db, account, id, body) {
  const message = clean(body.message, 600);
  if (!message) return fail('Describe the help you can offer.');
  if (!await allowAction(db, account.id, 'feed-response', 12)) return fail('You’ve reached the hourly response limit.', 429);
  const result = await db.prepare(`INSERT OR IGNORE INTO feed_responses (post_id,user_id,name,email,message)
    SELECT id,?,?,?,? FROM feed_posts WHERE id = ? AND kind = 'help' AND status = 'approved' AND author_id != ?`)
    .bind(account.id, account.name, account.email, message, id, account.id).run();
  return result.meta.changes ? json({ ok: true }, 201) : fail('This appeal is unavailable or you already responded.', 409);
}
