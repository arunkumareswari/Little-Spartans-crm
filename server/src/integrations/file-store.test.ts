import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LocalFileStore } from './file-store.js';

let dir: string;
let store: LocalFileStore;
beforeAll(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'ls-files-'));
  store = new LocalFileStore(dir);
});
afterAll(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe('LocalFileStore', () => {
  it('saves under a nested key and reads it back; a missing key is null', async () => {
    await store.save('coach-attendance/abc/def/check-in.jpg', Buffer.from('hello'));
    expect((await store.read('coach-attendance/abc/def/check-in.jpg'))?.toString()).toBe('hello');
    expect(await store.read('coach-attendance/none.jpg')).toBeNull();
  });

  it('refuses keys that could leave the folder', async () => {
    for (const key of ['../escape.jpg', 'a/../../escape.jpg', '/etc/passwd', 'a//b.jpg', 'C:/x.jpg', 'a/b c.jpg', '']) {
      await expect(store.save(key, Buffer.from('x')), key).rejects.toThrow('Unsafe file key');
      await expect(store.read(key), key).rejects.toThrow('Unsafe file key');
    }
  });
});
