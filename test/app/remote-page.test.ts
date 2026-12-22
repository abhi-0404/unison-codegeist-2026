import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { toPage } from '../../src/app/remote-page';

const body = { atlas_doc_format: { representation: 'atlas_doc_format', value: JSON.stringify({ type: 'doc', version: 1, content: [] }) } };
const json = (status: string) => ({ id: '42', status, title: 'T', spaceId: '1', version: { number: 3, createdAt: 'x' }, body });

describe('toPage', () => {
  it('accepts current and archived pages', () => {
    assert.equal(toPage(json('current'))?.id, '42');
    assert.equal(toPage(json('archived'))?.id, '42');
  });

  it('refuses a historical page unless a version was asked for, so the cause search can read old versions', () => {
    assert.equal(toPage(json('historical')), undefined);
    const old = toPage(json('historical'), undefined, true);
    assert.equal(old?.version.number, 3);
    assert.ok(old?.adf);
  });

  it('still refuses trashed and draft pages for a version request', () => {
    assert.equal(toPage(json('trashed'), undefined, true), undefined);
    assert.equal(toPage(json('draft'), undefined, true), undefined);
  });
});
