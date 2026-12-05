import { mkdir, open, rm, writeFile } from 'node:fs/promises';

export function localMedia(root) {
  const location = key => {
    if (!/^[a-f0-9-]{36}$/.test(key)) throw new Error('Invalid media key.');
    return new URL(key, root);
  };
  return {
    async put(key, bytes) {
      await mkdir(root, { recursive: true });
      await writeFile(location(key), new Uint8Array(bytes), { flag: 'wx' });
    },
    async get(key, { range } = {}) {
      const file = await open(location(key), 'r').catch(error => { if (error.code !== 'ENOENT') throw error; });
      if (!file) return null;
      try {
        const size = (await file.stat()).size;
        const offset = range?.offset ?? 0;
        const bytes = Buffer.alloc(range?.length ?? size);
        const { bytesRead } = await file.read(bytes, 0, bytes.length, offset);
        return { body: bytes.subarray(0, bytesRead) };
      } finally { await file.close(); }
    },
    async delete(key) { await rm(location(key), { force: true }); },
  };
}
