import { mkdir, readFile } from 'node:fs/promises';
import { build } from 'esbuild';

await mkdir('dist/server', { recursive: true });
const assets = {};
const pages = { 'index.html': '/', 'activity.html': '/activity', 'profile.html': '/profile', 'leaderboard.html': '/leaderboard', 'login.html': '/login', 'signup.html': '/signup', 'verify.html': '/verify', 'recover.html': '/recover', 'reset.html': '/reset', 'pricing.html': '/pricing', 'admin.html': '/admin', 'about.html': '/about', 'event.html': '/ideas/:id', 'feed.html': '/feed', 'opportunities.html': '/opportunities' };
const types = { html: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8', jpg: 'image/jpeg' };
for (const file of [...Object.keys(pages), 'style.css', 'auth.css', 'app.js', 'auth-ui.js', 'profile.js', 'leaderboard.js', 'pricing.js', 'admin.js', 'api.js', 'events.css', 'event.js', 'event-fields.js', 'community.css', 'community-ui.js', 'feed.js', 'opportunities.js', 'mela.jpg']) {
  try {
    const data = await readFile(`public/${file}`);
    assets[pages[file] ?? `/${file}`] = [types[file.split('.').at(-1)], data.toString('base64')];
  } catch (error) {
    if (file !== 'mela.jpg' || error.code !== 'ENOENT') throw error;
  }
}
const source = await readFile('worker.js', 'utf8');
const auth = await readFile('auth.js', 'utf8');
const operations = await readFile('operations.js', 'utf8');
const eventDetails = await readFile('event-details.js', 'utf8');
const community = await Promise.all(['feed.js', 'opportunities.js'].map(file => readFile(file, 'utf8')));
await build({
  stdin: { contents: [`const assets = ${JSON.stringify(assets)};`, auth, operations, eventDetails, ...community, source].join('\n'), resolveDir: process.cwd(), sourcefile: 'saath-worker.js' },
  bundle: true,
  format: 'esm',
  platform: 'browser',
  target: 'es2022',
  outfile: 'dist/server/index.js',
});
