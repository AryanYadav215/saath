const linkLife = 15 * 60;
const sessionLife = 7 * 24 * 60 * 60;
const tokenPattern = /^[a-f0-9]{64}$/;
const seconds = () => Math.floor(Date.now() / 1000);
const hex = bytes => Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
const secretToken = () => hex(crypto.getRandomValues(new Uint8Array(32)));
const tokenDigest = async value => hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))));

function sessionToken(request, local) {
  const name = local ? 'saath_session_dev' : '__Host-saath_session';
  const cookie = request.headers.get('cookie')?.split(';').map(value => value.trim()).find(value => value.startsWith(`${name}=`));
  const token = cookie?.slice(name.length + 1);
  return tokenPattern.test(token || '') ? token : null;
}

function setSession(response, local, token = '', maxAge = 0) {
  const name = local ? 'saath_session_dev' : '__Host-saath_session';
  response.headers.set('Set-Cookie', `${name}=${token}; Path=/; Max-Age=${maxAge}; HttpOnly; SameSite=Lax${local ? '' : '; Secure'}`);
  return response;
}

async function sessionAccount(request, env) {
  const token = sessionToken(request, env.localAuth);
  if (token) {
    const member = await env.DB.prepare(`SELECT a.id, a.email, a.display_name AS name FROM sessions s
      JOIN accounts a ON a.id = s.account_id WHERE s.digest = ? AND s.expires > ?`)
      .bind(await tokenDigest(token), seconds()).first();
    if (member) return member;
  }
  return env.localAuth?.account ?? null;
}

function platformAccount(request, env) {
  if (env.SAATH_TRUST_PLATFORM !== '1') return null;
  const id = request.headers.get('oai-authenticated-user-id');
  const email = request.headers.get('oai-authenticated-user-email')?.trim().toLowerCase();
  return id && email ? { id, email } : null;
}

async function addressKey(request, env) {
  const source = env.localAuth ? 'loopback' : request.headers.get('cf-connecting-ip') || 'unknown';
  return `address:${await tokenDigest(source)}`;
}

async function sendAccountLink(request, env, email, token) {
  const url = new URL('/verify', env.localAuth ? request.url : env.SAATH_ORIGIN);
  if (!env.localAuth && url.protocol !== 'https:') throw new Error('SAATH_ORIGIN must use HTTPS.');
  url.hash = token;
  if (env.localAuth) return env.localAuth.sendLink(email, url.href);
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: env.SAATH_MAIL_FROM, to: [email], subject: 'Your secure Saath link', text: `Continue to Saath: ${url.href}\n\nThis link expires in 15 minutes and can be used once. If you did not request it, ignore this email.` }),
  });
  if (!response.ok) throw new Error(`Saath email delivery failed (${response.status}).`);
}

async function startAuth(request, env, kind, body) {
  const email = clean(body.email, 254).toLowerCase();
  const name = clean(body.name, 60);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || (kind === 'signup' && !name)) return fail('Enter a valid email and the requested details.');
  if (!env.localAuth && !(env.RESEND_API_KEY && env.SAATH_MAIL_FROM && env.SAATH_ORIGIN)) return fail('Email sign-in is temporarily unavailable.', 503);
  if (!await allowAction(env.DB, await addressKey(request, env), 'auth-mail', 25) ||
      !await allowAction(env.DB, `email:${await tokenDigest(email)}`, 'auth-email', 5)) return fail('Too many requests. Wait before requesting another link.', 429);

  const known = await env.DB.prepare('SELECT id, display_name FROM accounts WHERE email = ?').bind(email).first();
  if (kind === 'login' && !known) return json({ ok: true });
  const trusted = platformAccount(request, env);
  const id = known?.id ?? (trusted?.email === email ? trusted.id : crypto.randomUUID());
  const token = secretToken();
  const digest = await tokenDigest(token);
  const now = seconds();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM auth_links WHERE expires <= ?').bind(now),
    env.DB.prepare('INSERT INTO auth_links (digest, kind, email, account_id, display_name, expires) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(digest, known ? 'login' : kind, email, id, known?.display_name ?? name, now + linkLife),
  ]);
  try { await sendAccountLink(request, env, email, token); }
  catch (error) {
    console.error(error.message);
    await env.DB.prepare('DELETE FROM auth_links WHERE digest = ?').bind(digest).run();
    return fail('The sign-in email could not be sent. Please try again later.', 503);
  }
  return json({ ok: true });
}

async function verifyLink(request, env, body) {
  const value = body.token;
  const email = clean(body.email, 254).toLowerCase();
  if (typeof value !== 'string' || !tokenPattern.test(value) || !email) return fail('Open the link from your email and enter your email address.');
  if (!await allowAction(env.DB, await addressKey(request, env), 'auth-verify', 50)) return fail('Too many verification attempts. Wait before trying again.', 429);
  const now = seconds();
  const digest = await tokenDigest(value);
  const token = secretToken();
  const session = await tokenDigest(token);
  const [, result] = await env.DB.batch([
    env.DB.prepare(`INSERT OR IGNORE INTO accounts (id, email, display_name)
      SELECT account_id, email, display_name FROM auth_links WHERE digest = ? AND email = ? AND expires > ? AND kind = 'signup'`).bind(digest, email, now),
    env.DB.prepare(`INSERT INTO sessions (digest, account_id, expires)
      SELECT ?, a.id, ? FROM auth_links l JOIN accounts a ON a.email = l.email
      WHERE l.digest = ? AND l.email = ? AND l.expires > ?`).bind(session, now + sessionLife, digest, email, now),
    env.DB.prepare('DELETE FROM auth_links WHERE digest = ? AND email = ?').bind(digest, email),
    env.DB.prepare('DELETE FROM sessions WHERE expires <= ?').bind(now),
  ]);
  if (!result.meta.changes) return fail('The email or link could not be verified. Check the address or request a new link.', 400);
  return setSession(json({ ok: true }), env.localAuth, token, sessionLife);
}

async function authRoute(request, env, pathname, body) {
  if (request.method !== 'POST') return fail('Page not found.', 404);
  if (pathname === '/api/auth/signup') return startAuth(request, env, 'signup', body);
  if (pathname === '/api/auth/login') return startAuth(request, env, 'login', body);
  if (pathname === '/api/auth/verify') return verifyLink(request, env, body);
  if (pathname === '/api/auth/logout') {
    const token = sessionToken(request, env.localAuth);
    if (token) await env.DB.prepare('DELETE FROM sessions WHERE digest = ?').bind(await tokenDigest(token)).run();
    return setSession(json({ ok: true }), env.localAuth);
  }
  return fail('Page not found.', 404);
}
