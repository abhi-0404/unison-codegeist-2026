import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = new URL('../../src/frontend', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? files(full) : [full];
  });
}

const all = files(ROOT).filter((f) => /\.tsx?$/.test(f));
const read = (f: string): string => readFileSync(f, 'utf8');

test('there are screens, components and logic to check', () => {
  assert.ok(all.length >= 25);
});

test('no long dashes anywhere in the frontend', () => {
  for (const file of all) assert.doesNotMatch(read(file), /[\u2013\u2014]/, file);
});

test('no emoji in the frontend', () => {
  for (const file of all) assert.doesNotMatch(read(file), /\p{Extended_Pictographic}/u, file);
});

test('colours are design tokens: no hex or rgb values in components', () => {
  for (const file of all.filter((f) => /[\\/]ui[\\/]|[\\/]screens[\\/]/.test(f))) {
    assert.doesNotMatch(read(file), /#[0-9a-fA-F]{3,8}\b|rgba?\(/, file);
  }
});

test('relative imports have no file extension', () => {
  for (const file of all) {
    for (const match of read(file).matchAll(/from '(\.{1,2}\/[^']+)'/g)) {
      assert.doesNotMatch(match[1] ?? '', /\.(ts|tsx|js)$/, `${file}: ${match[1]}`);
    }
  }
});

test('logic files stay free of React and Forge so they can be tested', () => {
  for (const file of all.filter((f) => /[\\/]logic[\\/]/.test(f))) {
    assert.doesNotMatch(read(file), /from '(react|@forge\/[^']+)'/, file);
  }
});

test('copy never calls a page correct and never shouts', () => {
  for (const file of all.filter((f) => /[\\/]ui[\\/]|[\\/]screens[\\/]|[\\/]logic[\\/]/.test(f))) {
    const strings = [...read(file).matchAll(/'([^'\n]{12,})'|`([^`\n]{12,})`/g)].map((m) => m[1] ?? m[2] ?? '');
    for (const text of strings) {
      assert.doesNotMatch(text, /\bcorrect\b/i, `${file}: ${text}`);
      assert.doesNotMatch(text, /[a-z]!(\s|$)/, `${file}: ${text}`);
    }
  }
});
