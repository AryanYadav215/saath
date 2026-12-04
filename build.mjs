import { mkdir, readFile, writeFile } from 'node:fs/promises';

await mkdir('dist/server', { recursive: true });
const assets = {};
for (const [file, mime] of Object.entries({ 'index.html': 'text/html; charset=utf-8', 'style.css': 'text/css; charset=utf-8', 'app.js': 'text/javascript; charset=utf-8', 'mela.jpg': 'image/jpeg' })) {
  try {
    const data = await readFile(`public/${file}`);
    assets[file === 'index.html' ? '/' : `/${file}`] = [mime, data.toString('base64')];
  } catch (error) {
    if (file !== 'mela.jpg' || error.code !== 'ENOENT') throw error;
  }
}
const source = await readFile('worker.js', 'utf8');
await writeFile('dist/server/index.js', `const assets = ${JSON.stringify(assets)};\n${source}`);
