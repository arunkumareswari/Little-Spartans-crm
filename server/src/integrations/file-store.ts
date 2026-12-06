import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

/** Where uploaded files live. Services depend on this interface, so the local folder can later become a cloud bucket without changing them. */
export interface FileStore {
  save(key: string, data: Buffer): Promise<void>;
  /** The file, or null when there is none under that key. */
  read(key: string): Promise<Buffer | null>;
}

// A key is a relative path of safe characters: no "..", no absolute path, no odd characters.
const SAFE_KEY = /^[a-z0-9][a-z0-9/_.-]*$/i;
const assertSafe = (key: string): void => {
  if (!SAFE_KEY.test(key) || key.includes('..') || key.includes('//')) throw new Error(`Unsafe file key: ${key}`);
};

/** Files in a folder on the server's disk (UPLOAD_DIR). Fine for one server; use a bucket when there are several. */
export class LocalFileStore implements FileStore {
  constructor(private readonly root: string) {}

  private resolve(key: string): string {
    assertSafe(key);
    const target = path.resolve(this.root, key);
    if (!target.startsWith(path.resolve(this.root) + path.sep)) throw new Error(`Unsafe file key: ${key}`);
    return target;
  }

  async save(key: string, data: Buffer): Promise<void> {
    const target = this.resolve(key);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, data);
  }

  async read(key: string): Promise<Buffer | null> {
    try {
      return await readFile(this.resolve(key));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw error;
    }
  }
}
