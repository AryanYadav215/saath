import { mkdir, readFile, writeFile } from 'node:fs/promises';

await mkdir('dist/server', { recursive: true });
const assets = {};
const pages = { 'index.html': '/', 'activity.html': '/activity', 'profile.html': '/profile', 'leaderboard.html': '/leaderboard', 'login.html': '/login', 'signup.html': '/signup', 'verify.html': '/verify', 'recover.html': '/recover' };
const types = { html: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8', jpg: 'image/jpeg' };
for (const file of [...Object.keys(pages), 'style.css', 'auth.css', 'app.js', 'auth-ui.js', 'profile.js', 'leaderboard.js', 'api.js', 'mela.jpg']) {
  try {
    const data = await readFile(`public/${file}`);
    assets[pages[file] ?? `/${file}`] = [types[file.split('.').at(-1)], data.toString('base64')];
  } catch (error) {
    if (file !== 'mela.jpg' || error.code !== 'ENOENT') throw error;
  }
}
const source = await readFile('worker.js', 'utf8');
const auth = await readFile('auth.js', 'utf8');
await writeFile('dist/server/index.js', `const assets = ${JSON.stringify(assets)};\n${auth}\n${source}`);
