import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { Readable } from 'node:stream';
import { DatabaseSync } from 'node:sqlite';
import worker from './dist/server/index.js';

const host = '127.0.0.1';
const port = Number(process.env.SAATH_PORT ?? 3000);
const user = process.env.SAATH_DEV_USER ?? 'local-organizer';
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('SAATH_PORT must be an integer from 1 to 65535.');
}
if (!/^[a-z0-9_-]{1,80}$/i.test(user)) {
  throw new Error('SAATH_DEV_USER must use letters, numbers, hyphens or underscores.');
}

const sqlite = new DatabaseSync(new URL('./saath-local.sqlite', import.meta.url), { timeout: 5000 });
sqlite.exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;');
const initialSchema = await readFile(new URL('./drizzle/0000_board.sql', import.meta.url), 'utf8');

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
  if (sqlite.prepare('PRAGMA user_version').get().user_version === 0) {
    sqlite.exec(initialSchema);
    sqlite.exec('PRAGMA user_version = 1');
  }
});

const db = {
  prepare(sql) {
    const statement = sqlite.prepare(sql);
    const readsRows = sql.trimStart().startsWith('SELECT');
    const bind = (...params) => ({
      execute: () => {
        if (readsRows) return { results: statement.all(...params) };
        return { meta: statement.run(...params) };
      },
      run: () => ({ meta: statement.run(...params) }),
      first: () => statement.get(...params),
    });
    return { ...bind(), bind };
  },
  batch: statements => transaction(() => statements.map(statement => statement.execute())),
};

const allowedHosts = new Set([`${host}:${port}`, `localhost:${port}`]);
const server = createServer(async (incoming, outgoing) => {
  if (!allowedHosts.has(incoming.headers.host) || !incoming.url?.startsWith('/') || incoming.url.startsWith('//')) {
    outgoing.writeHead(400).end('Use the local Saath address.');
    return;
  }
  try {
    const init = { method: incoming.method, headers: { ...incoming.headers, 'oai-authenticated-user-id': user } };
    if (incoming.method !== 'GET' && incoming.method !== 'HEAD') {
      init.body = Readable.toWeb(incoming);
      init.duplex = 'half';
    }
    const request = new Request(`http://${incoming.headers.host}${incoming.url}`, init);
    const response = await worker.fetch(request, { DB: db });
    outgoing.writeHead(response.status, Object.fromEntries(response.headers));
    outgoing.end(Buffer.from(await response.arrayBuffer()));
  } catch (error) {
    console.error(error);
    if (!outgoing.headersSent) outgoing.writeHead(500);
    outgoing.end('The local server could not handle the request.');
  }
});

server.listen(port, host, () => console.log(`Saath is running at http://${host}:${port} as ${user}`));
