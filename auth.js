import { argon2id } from '@noble/hashes/argon2.js';

const linkLife = 15 * 60;
const sessionLife = 7 * 24 * 60 * 60;
const tokenPattern = /^[a-f0-9]{64}$/;
const seconds = () => Math.floor(Date.now() / 1000);
const hex = bytes => Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
const secretToken = () => hex(crypto.getRandomValues(new Uint8Array(32)));
const tokenDigest = async value => hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))));

function validPassword(password) {
  return typeof password === 'string' && Array.from(password).length >= 12 && password.length <= 128;
}

function hashPassword(password, salt = crypto.getRandomValues(new Uint8Array(16))) {
  return `argon2id-v1:${hex(salt)}:${hex(argon2id(password, salt, { m: 19456, t: 2, p: 1, dkLen: 32 }))}`;
}

function matchesPassword(password, stored) {
  const match = /^argon2id-v1:([a-f0-9]{32}):[a-f0-9]{64}$/.exec(stored || '');
  const salt = match ? Uint8Array.from(match[1].match(/../g), pair => Number.parseInt(pair, 16)) : new Uint8Array(16);
  const calculated = hashPassword(password, salt);
  let different = 0;
  const expected = match ? stored : '0'.repeat(calculated.length);
  for (let index = 0; index < calculated.length; index++) different |= calculated.charCodeAt(index) ^ expected.charCodeAt(index);
  return Boolean(match) && different === 0;
}

const emailAddress = input => clean(input, 254).toLowerCase();
const validEmail = email => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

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

async function sendAccountLink(request, env, email, token, path, next) {
  const url = new URL(path, env.localAuth ? request.url : env.SAATH_ORIGIN);
  if (!env.localAuth && url.protocol !== 'https:') throw new Error('SAATH_ORIGIN must use HTTPS.');
  if (typeof next === 'string' && eventPagePath.test(next)) url.searchParams.set('next', next);
  url.hash = token;
  if (env.localAuth) return url.href;
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: env.SAATH_MAIL_FROM, to: [email], subject: path === '/reset' ? 'Reset your Saath password' : 'Verify your Saath email', text: `Continue to Saath: ${url.href}\n\nThis link expires in 15 minutes and can be used once. If you did not request it, ignore this email.` }),
  });
  if (!response.ok) throw new Error(`Saath email delivery failed (${response.status}).`);
}

async function startSignup(request, env, body) {
  const email = emailAddress(body.email);
  const name = clean(body.name, 60);
  if (!validEmail(email) || !name) return fail('Enter a valid email and display name.');
  if (!validPassword(body.password)) return fail('Use a password between 12 and 128 characters.');
  if (!env.localAuth && !(env.RESEND_API_KEY && env.SAATH_MAIL_FROM && env.SAATH_ORIGIN)) return fail('Account verification email is temporarily unavailable.', 503);
  if (!await allowAction(env.DB, await addressKey(request, env), 'auth-mail', 25) ||
      !await allowAction(env.DB, `email:${await tokenDigest(email)}`, 'auth-email', 5)) return fail('Too many requests. Wait before requesting another link.', 429);

  const known = await env.DB.prepare('SELECT id FROM accounts WHERE email = ?').bind(email).first();
  if (known) return env.localAuth ? fail('An account already exists. Log in or reset its password.', 409) : json({ ok: true });
  const trusted = platformAccount(request, env);
  const id = trusted?.email === email ? trusted.id : crypto.randomUUID();
  const passwordHash = hashPassword(body.password);
  if (env.localAuth) {
    const result = await env.DB.prepare('INSERT OR IGNORE INTO accounts (id, email, display_name, password_hash) VALUES (?, ?, ?, ?)')
      .bind(id, email, name, passwordHash).run();
    if (!result.meta.changes) return fail('An account already exists. Log in or reset its password.', 409);
    return newSession(env, id, passwordHash);
  }
  const token = secretToken();
  const digest = await tokenDigest(token);
  const now = seconds();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM auth_links WHERE expires <= ?').bind(now),
    env.DB.prepare("INSERT INTO auth_links (digest, kind, email, account_id, display_name, expires, password_hash) VALUES (?, 'signup', ?, ?, ?, ?, ?)")
      .bind(digest, email, id, name, now + linkLife, passwordHash),
  ]);
  try { await sendAccountLink(request, env, email, token, '/verify', body.next); }
  catch (error) {
    console.error(error.message);
    await env.DB.prepare('DELETE FROM auth_links WHERE digest = ?').bind(digest).run();
    return fail('The verification email could not be sent. Please try again later.', 503);
  }
  return json({ ok: true });
}

async function newSession(env, accountId, passwordHash) {
  const token = secretToken();
  const now = seconds();
  const [result] = await env.DB.batch([
    env.DB.prepare('INSERT INTO sessions (digest, account_id, expires) SELECT ?, id, ? FROM accounts WHERE id = ? AND password_hash = ?')
      .bind(await tokenDigest(token), now + sessionLife, accountId, passwordHash),
    env.DB.prepare('DELETE FROM sessions WHERE expires <= ?').bind(now),
  ]);
  if (!result.meta.changes) return fail('Account credentials changed. Please log in again.', 409);
  return setSession(json({ ok: true, signedIn: true }), env.localAuth, token, sessionLife);
}

async function passwordLogin(request, env, body) {
  const email = emailAddress(body.email);
  if (!validEmail(email) || typeof body.password !== 'string' || !body.password || body.password.length > 128) return fail('Enter your email and password.');
  if (!await allowAction(env.DB, await addressKey(request, env), 'password-login', 35) ||
      !await allowAction(env.DB, `email:${await tokenDigest(email)}`, 'password-login', 8)) return fail('Too many sign-in attempts. Try again later or reset your password.', 429);
  const known = await env.DB.prepare('SELECT id, password_hash FROM accounts WHERE email = ?').bind(email).first();
  if (!matchesPassword(body.password, known?.password_hash)) return fail('The email or password is incorrect. You can reset your password if needed.', 400);
  return newSession(env, known.id, known.password_hash);
}

async function verifyLink(request, env, body) {
  const value = body.token;
  const email = emailAddress(body.email);
  if (typeof value !== 'string' || !tokenPattern.test(value) || !email) return fail('Open the link from your email and enter your email address.');
  if (!await allowAction(env.DB, await addressKey(request, env), 'auth-verify', 50)) return fail('Too many verification attempts. Wait before trying again.', 429);
  const now = seconds();
  const digest = await tokenDigest(value);
  const pending = await env.DB.prepare('SELECT password_hash FROM auth_links WHERE digest = ? AND email = ? AND expires > ?').bind(digest, email, now).first();
  if (!pending || !validPassword(body.password) || !matchesPassword(body.password, pending.password_hash)) return fail('The email, password or verification link could not be verified.');
  const token = secretToken();
  const session = await tokenDigest(token);
  const [, result] = await env.DB.batch([
    env.DB.prepare(`INSERT OR IGNORE INTO accounts (id, email, display_name, password_hash)
      SELECT account_id, email, display_name, password_hash FROM auth_links WHERE digest = ? AND email = ? AND expires > ? AND kind = 'signup'`).bind(digest, email, now),
    env.DB.prepare(`INSERT INTO sessions (digest, account_id, expires)
      SELECT ?, a.id, ? FROM auth_links l JOIN accounts a ON a.email = l.email
      WHERE l.digest = ? AND l.email = ? AND l.expires > ? AND a.password_hash = l.password_hash`).bind(session, now + sessionLife, digest, email, now),
    env.DB.prepare('DELETE FROM auth_links WHERE digest = ? AND email = ?').bind(digest, email),
    env.DB.prepare('DELETE FROM sessions WHERE expires <= ?').bind(now),
  ]);
  if (!result.meta.changes) return fail('The email or link could not be verified. Check the address or request a new link.', 400);
  return setSession(json({ ok: true, signedIn: true }), env.localAuth, token, sessionLife);
}

async function recoverPassword(request, env, body) {
  const email = emailAddress(body.email);
  if (!validEmail(email)) return fail('Enter your account email.');
  if (!env.localAuth && !(env.RESEND_API_KEY && env.SAATH_MAIL_FROM && env.SAATH_ORIGIN)) return fail('Password recovery email is temporarily unavailable.', 503);
  if (!await allowAction(env.DB, await addressKey(request, env), 'recovery', 20) ||
      !await allowAction(env.DB, `email:${await tokenDigest(email)}`, 'recovery', 5)) return fail('Too many reset requests. Please try again later.', 429);
  const token = secretToken();
  const digest = await tokenDigest(token);
  const now = seconds();
  const [result] = await env.DB.batch([
    env.DB.prepare('INSERT INTO password_resets (digest, email, expires) SELECT ?, email, ? FROM accounts WHERE email = ?').bind(digest, now + linkLife, email),
    env.DB.prepare('DELETE FROM password_resets WHERE expires <= ?').bind(now),
  ]);
  if (!result.meta.changes) return json({ ok: true });
  try {
    const previewUrl = await sendAccountLink(request, env, email, token, '/reset');
    return json(previewUrl ? { ok: true, previewUrl } : { ok: true });
  } catch (error) {
    console.error(error.message);
    await env.DB.prepare('DELETE FROM password_resets WHERE digest = ?').bind(digest).run();
    return fail('The reset email could not be sent. Please try again later.', 503);
  }
}

async function resetPassword(request, env, body) {
  const email = emailAddress(body.email);
  if (!validEmail(email) || typeof body.token !== 'string' || !tokenPattern.test(body.token) || !validPassword(body.password)) return fail('Enter your email and a new password with at least 12 characters.');
  if (!await allowAction(env.DB, await addressKey(request, env), 'password-reset', 20)) return fail('Too many attempts. Please try again later.', 429);
  const digest = await tokenDigest(body.token);
  const now = seconds();
  const valid = await env.DB.prepare('SELECT 1 FROM password_resets WHERE digest = ? AND email = ? AND expires > ?').bind(digest, email, now).first();
  if (!valid) return fail('This reset link has expired or was already used. Request a new one.');
  const guard = 'EXISTS (SELECT 1 FROM password_resets WHERE digest = ? AND email = ? AND expires > ?)';
  const [result] = await env.DB.batch([
    env.DB.prepare(`UPDATE accounts SET password_hash = ? WHERE email = ? AND ${guard}`).bind(hashPassword(body.password), email, digest, email, now),
    env.DB.prepare(`DELETE FROM sessions WHERE account_id IN (SELECT id FROM accounts WHERE email = ?) AND ${guard}`).bind(email, digest, email, now),
    env.DB.prepare(`DELETE FROM password_resets WHERE email = ? AND ${guard}`).bind(email, digest, email, now),
  ]);
  if (!result.meta.changes) return fail('This reset link has expired or was already used. Request a new one.');
  return setSession(json({ ok: true }), env.localAuth);
}

async function authRoute(request, env, pathname, body) {
  if (request.method !== 'POST') return fail('Page not found.', 404);
  if (pathname === '/api/auth/signup') return startSignup(request, env, body);
  if (pathname === '/api/auth/login') return passwordLogin(request, env, body);
  if (pathname === '/api/auth/verify') return verifyLink(request, env, body);
  if (pathname === '/api/auth/recover') return recoverPassword(request, env, body);
  if (pathname === '/api/auth/reset') return resetPassword(request, env, body);
  if (pathname === '/api/auth/logout') {
    const token = sessionToken(request, env.localAuth);
    if (token) await env.DB.prepare('DELETE FROM sessions WHERE digest = ?').bind(await tokenDigest(token)).run();
    return setSession(json({ ok: true }), env.localAuth);
  }
  return fail('Page not found.', 404);
}
