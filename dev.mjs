import { readdir, readFile } from 'node:fs/promises';
import { localMedia } from './local-media.mjs';
import { createServer } from 'node:http';
import { Readable } from 'node:stream';
import { DatabaseSync } from 'node:sqlite';
import worker from './dist/server/index.js';

const host = '127.0.0.1';
const port = Number(process.env.SAATH_PORT ?? 3000);
const user = process.env.SAATH_DEV_USER;
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('SAATH_PORT must be an integer from 1 to 65535.');
}
if (user && !/^[a-z0-9_-]{1,80}$/i.test(user)) {
  throw new Error('SAATH_DEV_USER must use letters, numbers, hyphens or underscores.');
}

const sqlite = new DatabaseSync(new URL('./saath-local.sqlite', import.meta.url), { timeout: 5000 });
sqlite.exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;');
const migrationDir = new URL('./drizzle/', import.meta.url);
const migrationFiles = (await readdir(migrationDir)).filter(file => /^\d{4}_.+\.sql$/.test(file)).sort();
const migrations = await Promise.all(migrationFiles.map(file => readFile(new URL(file, migrationDir), 'utf8')));

function transaction(run) {
  sqlite.exec('BEGIN IMMEDIATE');
  try {
    const result = run();
    sqlite.exec('COMMIT');
    return result;
  } catch (error) {
    sqlite.exec('ROLLBACK');
    throw error;
  }
}

transaction(() => {
  const version = sqlite.prepare('PRAGMA user_version').get().user_version;
  for (const sql of migrations.slice(version)) sqlite.exec(sql);
  if (version < migrations.length) sqlite.exec(`PRAGMA user_version = ${migrations.length}`);
});

const db = {
  prepare(sql) {
    const statement = sqlite.prepare(sql);
    const readsRows = sql.trimStart().startsWith('SELECT');
    const bind = (...params) => {
      const all = () => ({ results: statement.all(...params) });
      const run = () => ({ meta: statement.run(...params) });
      return { all, run, first: () => statement.get(...params), execute: readsRows ? all : run };
    };
    return { ...bind(), bind };
  },
  batch: statements => transaction(() => statements.map(statement => statement.execute())),
};

const allowedHosts = new Set([`${host}:${port}`, `localhost:${port}`]);
const media = localMedia(new URL('./.saath-media/', import.meta.url));
const server = createServer(async (incoming, outgoing) => {
  if (!allowedHosts.has(incoming.headers.host) || !incoming.url?.startsWith('/') || incoming.url.startsWith('//')) {
    outgoing.writeHead(400).end('Use the local Saath address.');
    return;
  }
  try {
    const headers = new Headers(incoming.headers);
    const init = { method: incoming.method, headers };
    if (incoming.method !== 'GET' && incoming.method !== 'HEAD') {
      init.body = Readable.toWeb(incoming);
      init.duplex = 'half';
    }
    const request = new Request(`http://${incoming.headers.host}${incoming.url}`, init);
    const response = await worker.fetch(request, {
      DB: db,
      MEDIA: media,
      SAATH_ADMIN_EMAILS: process.env.SAATH_ADMIN_EMAILS,
      localAuth: {
        account: user ? { id: user, email: `${user}@example.test`, name: user } : null,
      },
    });
    outgoing.writeHead(response.status, Object.fromEntries(response.headers));
    outgoing.end(Buffer.from(await response.arrayBuffer()));
  } catch (error) {
    console.error(error);
    if (!outgoing.headersSent) outgoing.writeHead(500);
    outgoing.end('The local server could not handle the request.');
  }
});

server.listen(port, host, () => console.log(`Saath is running at http://${host}:${port}${user ? ` as test user ${user}` : ''}`));
