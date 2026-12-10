// The sign-in files and the mock state must not carry the old demo addresses or passwords, nor a generated
// parent password. The strings are kept only as SHA-256 hashes, so this test never names them, and a failure
// reports only the file.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const FILES = [
  'src/components/auth/SpartzenLoginPage.jsx',
  'src/components/common/LoginModal.jsx',
  'src/services/enrollmentService.js',
  'src/services/authApi.js',
  'src/context/CrmContext.jsx',
  'src/data/mockData.js',
  'src/App.jsx',
];

// Old demo passwords and fake password hashes (sha256 hex): forbidden everywhere.
const SECRETS = new Set([
  '0670b57157bee89ae2c49896081208a324a3dd6257acf3296da6698dae452106',
  '122f79b5a3528c2c3889839d27e5106bd2c3224d9efe589d688a7c33b1922a06',
  '1b5deade73f0bf7482174da4aef59790f159ca1eda1b23f317a229746a61080d',
  '61ec51bba0bc6a89bb765b6cc48ee6b8083487906bab5119fedbb0b6479bfced',
  '8c24e7fda1982626824c54507de0ca4c2b3ccdce4d3b38a2901aca0942a7b5e9',
  'b9e51fd1742e586de6b5656630fe01d7a34869a73dd063745d6f46a8c41de46d',
  'c5534489933a3c2424f34f71afbd2ed91922e8356e8f544632df00e840a0c6ec',
]);
// Old demo sign-in addresses (sha256 hex). mockData.js still seeds them as contacts of the mock pages
// (no password); they go when those pages are wired, so the address check skips that one file.
const ADDRESSES = new Set([
  'a3a3d50a88ecff063c0a5708da9df6e9b82f64c99f2d1d6c630aeb5331b8ac00',
  'c3d12069bdb00642cd0e8a5d16a7099d933405229c465fa3c4873d062a4880d9',
  'e352a737de852968dceba8f39eeaac462abe0a4a86b49ba1fad9e8e21551b3ae',
  'e8951817430ca1c8cc1efd88b90ea7e9ffedc4b13a3b2579804bfd79efa02bce',
  'fae702a25e8e7bd8c30bf611a43b5840a465ce8ca18610be86c8724c97bd03d9',
]);
const MOCK_SEED = 'src/data/mockData.js';

const TOKEN = /[A-Za-z0-9@._$+!#%&*-]{4,}/g;
const sha256 = (s) => createHash('sha256').update(s).digest('hex');

const read = (file) => readFileSync(resolve(process.cwd(), file), 'utf8');

describe('no demo credentials in the sign-in files', () => {
  it.each(FILES)('%s has no known demo address or password', (file) => {
    const tokens = new Set(read(file).match(TOKEN) || []);
    const forbidden = (h) => SECRETS.has(h) || (file !== MOCK_SEED && ADDRESSES.has(h));
    const hits = [...tokens].filter((t) => forbidden(sha256(t))).length;
    expect(hits, `${file} contains a demo credential`).toBe(0);
  });

  it.each(FILES)('%s builds no password from a template or a phone number', (file) => {
    const text = read(file);
    expect(/generateParentPassword|tempPasswordDisplay|tempPassword\b/.test(text), `${file} still creates a parent password`).toBe(false);
    expect(/['"`][A-Za-z]+@\$\{/.test(text), `${file} builds a password from a template`).toBe(false);
    expect(/password(Hash)?\s*:\s*['"`][^'"`]+['"`]/i.test(text), `${file} holds a password value`).toBe(false);
  });
});
