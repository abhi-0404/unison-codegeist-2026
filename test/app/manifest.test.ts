import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

/** The manifest has no parser dependency here, so these are plain text checks of the things that break a deploy. */
const manifest = readFileSync(new URL('../../manifest.yml', import.meta.url), 'utf8');

function block(name: string): string {
  const match = new RegExp(`^  ${name.replace(':', '\\:')}:\\n((?:    .*\\n|\\n)*)`, 'm').exec(manifest);
  assert.ok(match, `module ${name}`);
  return match[1] as string;
}

describe('manifest.yml', () => {
  it('has a registered app ID and a supported runtime', () => {
    assert.match(manifest, /id: ari:cloud:ecosystem::app\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/);
    assert.doesNotMatch(manifest, /app\/00000000-0000-0000-0000-000000000000/);
    assert.match(manifest, /name: nodejs(22|24|26)\.x/);
  });

  it('function keys are short and every handler file and export exists', async () => {
    const functions = [...block('function').matchAll(/- key: (\S+)\n\s+handler: (\S+)/g)];
    assert.equal(functions.length, 7);
    for (const [, key, handler] of functions) {
      assert.ok((key as string).length <= 23, `${key} is too long`);
      const dot = (handler as string).lastIndexOf('.');
      const file = (handler as string).slice(0, dot);
      const name = (handler as string).slice(dot + 1);
      const path = new URL(`../../src/${file}.ts`, import.meta.url);
      assert.ok(existsSync(path), `src/${file}.ts for ${key}`);
      assert.match(readFileSync(path, 'utf8'), new RegExp(`export (async function |const )${name}\\b`), `${name} exported from ${file}`);
    }
  });

  it('every function a module uses is defined', () => {
    const defined = new Set([...block('function').matchAll(/- key: (\S+)/g)].map((m) => m[1]));
    for (const [, name] of manifest.matchAll(/function: (\S+)/g)) assert.ok(defined.has(name), `${name} is defined`);
  });

  it('trigger: updated page only, no Jira-only ignoreSelf filter, no write scope for trash events', () => {
    const trigger = block('trigger');
    assert.deepEqual([...trigger.matchAll(/- (avi:\S+)/g)].map((m) => m[1]), ['avi:confluence:updated:page']);
    assert.doesNotMatch(trigger, /ignoreSelf/);
    assert.ok(!/write:confluence-content/.test(manifest));
  });

  it('byline and global page share one resource and one resolver', () => {
    assert.match(block('confluence:contentBylineItem'), /resource: main[\s\S]*function: resolver[\s\S]*dynamicProperties:\n\s+function: byline-props/);
    assert.match(block('confluence:globalPage'), /route: unison[\s\S]*resource: main[\s\S]*function: resolver/);
    assert.match(manifest, /resources:\n  - key: main\n    path: src\/frontend\/index.tsx/);
  });

  it('actions are all GET and wired to the agent and the MCP server', () => {
    const verbs = [...block('action').matchAll(/actionVerb: (\w+)/g)].map((m) => m[1]);
    assert.deepEqual(verbs, ['GET', 'GET', 'GET']);
    const keys = [...block('action').matchAll(/^    - key: (\S+)/gm)].map((m) => m[1]);
    assert.deepEqual(keys, ['check-translation', 'list-mismatches', 'explain-mismatch']);
    for (const module of ['rovo:agent', 'rovo:mcp']) {
      for (const key of keys) assert.ok(new RegExp(`- ${key}\\b`).test(block(module)), `${module} uses ${key}`);
    }
  });

  it('declares app.rovo with a tag of at most 8 characters', () => {
    const tag = /^    tag: (\S+)/m.exec(manifest)?.[1];
    assert.ok(tag && tag.length <= 8);
  });

  it('asks for the smallest scopes that work, and has no egress', () => {
    const scopes = [...(/permissions:\n  scopes:\n((?:    - \S+\n?)+)/.exec(manifest)?.[1] ?? '').matchAll(/- (\S+)/g)].map((m) => m[1]);
    assert.deepEqual(scopes, [
      'storage:app',
      'read:page:confluence',
      'write:page:confluence',
      'delete:page:confluence',
      'read:space:confluence',
      'read:confluence-content.summary',
    ]);
    assert.ok(!/external:|egress/.test(manifest));
  });

  it('does not use characters the house style bans', () => {
    assert.ok(!/[\u2013\u2014]/.test(manifest));
  });
});
