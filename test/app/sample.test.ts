import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Result } from '../../src/app/contract';
import { realEngine } from '../../src/app/engine';
import { createService } from '../../src/app/service';
import { SAMPLE_SUFFIX, sampleContent } from '../../src/app/sample';
import { keys } from '../../src/app/store';
import { hookedStore, rig, page } from './fakes';

function ok<T>(result: Result<T>): T {
  assert.equal(result.ok, true, result.ok ? '' : `${result.code}: ${result.message}`);
  return (result as { ok: true; data: T }).data;
}

describe('createSample', () => {
  it('creates a parent and four handbooks, links them and checks them with the real engine', async () => {
    const r = rig();
    const svc = createService(r.ports);
    const set = ok(await svc.createSample({ spaceId: '10' }));
    assert.equal(set.sample, true);
    assert.equal(set.source.access, 'ok');
    assert.equal(r.site.pages.size, 5);
    for (const p of r.site.pages.values()) assert.ok(p.title.endsWith(SAMPLE_SUFFIX), p.title);
    const parent = [...r.site.pages.values()].find((p) => !p.parentId);
    assert.ok([...r.site.pages.values()].filter((p) => p.parentId === parent?.id).length === 4);

    const byLang = Object.fromEntries(set.pairs.map((p) => [p.target.access === 'ok' ? p.target.page.lang : '?', p.counts]));
    assert.equal(byLang.de?.differs, 1);
    assert.equal(byLang.de?.missing, 0);
    assert.equal(byLang.fr?.differs, 1);
    assert.equal(byLang.fr?.missing, 1);
    assert.equal(byLang.es?.cannotTell, 1);
    assert.equal(byLang.es?.differs, 0);
    for (const c of Object.values(byLang)) assert.ok((c?.agrees ?? 0) >= 12, 'everything else agrees');
  });

  it('gets its results from the engine, not from a table', async () => {
    const r = rig();
    const svc = createService(r.ports);
    const set = ok(await svc.createSample({ spaceId: '10' }));
    const content = sampleContent();
    for (const pair of set.pairs) {
      const target = pair.target.access === 'ok' ? pair.target.page : undefined;
      assert.ok(target);
      const direct = realEngine.analyse(content.englishEdited, content.translations.find((t) => t.lang === target.lang)!.adf, { lang: 'en' }, { lang: target.lang });
      assert.equal(pair.counts?.differs, direct.result.counts.DIFFERS);
      assert.equal(pair.counts?.agrees, direct.result.counts.AGREES);
    }
    // A change to a sample page changes the result: nothing is canned.
    const fr = set.pairs.find((p) => p.target.access === 'ok' && p.target.page.lang === 'fr');
    const frId = fr?.targetId as string;
    r.site.edit(frId, page('# Recours\nVous disposez de 30 jours pour contester une décision.'));
    const view = ok(await svc.checkPair({ sourceId: set.source.access === 'ok' ? set.source.page.id : '', targetId: frId }));
    assert.notEqual(view.counts.agrees, fr?.counts?.agrees);
  });

  it('writes real history: the English edit is version 2 and the cause names it', async () => {
    const r = rig();
    const svc = createService(r.ports);
    const set = ok(await svc.createSample({ spaceId: '10' }));
    const source = set.source.access === 'ok' ? set.source.page : undefined;
    assert.equal(source?.version, 2);
    const de = set.pairs.find((p) => p.target.access === 'ok' && p.target.page.lang === 'de');
    const view = ok(await svc.checkPair({ sourceId: source!.id, targetId: de!.targetId! }));
    const finding = view.findings.find((f) => f.verdict === 'DIFFERS');
    assert.ok(finding);
    const cause = ok(
      await svc.explainFinding({
        sourceId: source!.id,
        targetId: de!.targetId!,
        key: finding.key,
        sourceVersion: view.source.version,
        targetVersion: view.target.version,
      }),
    );
    assert.equal(cause.summary, 'English changed from 14 days to 30 days in version 2. The German page was not updated.');
    // French is written after the edit, so its price error has always been there.
    const fr = set.pairs.find((p) => p.target.access === 'ok' && p.target.page.lang === 'fr');
    const frView = ok(await svc.checkPair({ sourceId: source!.id, targetId: fr!.targetId! }));
    const price = frView.findings.find((f) => f.type === 'money');
    const frCause = ok(
      await svc.explainFinding({ sourceId: source!.id, targetId: fr!.targetId!, key: price!.key, sourceVersion: frView.source.version, targetVersion: frView.target.version }),
    );
    assert.equal(frCause.kind, 'always');
  });

  it('shows up in the overview, and a second sample is refused', async () => {
    const r = rig();
    const svc = createService(r.ports);
    ok(await svc.createSample({ spaceId: '10' }));
    const overview = ok(await svc.getOverview());
    assert.equal(overview.hasSample, true);
    assert.equal(overview.sets[0]?.sample, true);
    const again = await svc.createSample({ spaceId: '10' });
    assert.equal(!again.ok && again.code, 'BAD_INPUT');
  });

  it('rejects a bad space ID', async () => {
    const svc = createService(rig().ports);
    const res = await svc.createSample({ spaceId: 'abc' });
    assert.equal(!res.ok && res.code, 'BAD_INPUT');
  });

  it('cleans up completely when creation fails halfway', async () => {
    const r = rig();
    const svc = createService(r.ports);
    r.site.createBudget = 3; // parent, English, German. French fails.
    const res = await svc.createSample({ spaceId: '10' });
    assert.equal(!res.ok && res.code, 'TEMPORARY');
    assert.equal(r.site.pages.size, 0, 'every page that was created is deleted again');
    assert.deepEqual(r.store.keys(), []);
    // And a retry works.
    r.site.createBudget = Infinity;
    ok(await svc.createSample({ spaceId: '10' }));
  });

  it('does not delete a page that already existed when its title is taken', async () => {
    const r = rig();
    const svc = createService(r.ports);
    const mine = r.site.seed(`Employee handbook ${SAMPLE_SUFFIX}`, page('# Mine\nKeep me.'), '10');
    const res = await svc.createSample({ spaceId: '10' });
    assert.equal(!res.ok && res.code, 'BAD_INPUT');
    assert.ok(r.site.pages.has(mine), 'a page we did not create stays');
    assert.equal(r.site.pages.size, 1);
    assert.deepEqual(r.store.keys(), []);
  });
});

describe('removeSample', () => {
  it('deletes the pages it created and cleans storage', async () => {
    const r = rig();
    const svc = createService(r.ports);
    const other = r.site.seed(`Unrelated ${SAMPLE_SUFFIX}`, page('# Other'), '10');
    const set = ok(await svc.createSample({ spaceId: '10' }));
    const source = set.source.access === 'ok' ? set.source.page.id : '';
    // Some history in storage to remove, too.
    const de = set.pairs.find((p) => p.target.access === 'ok' && p.target.page.lang === 'de')!;
    const view = ok(await svc.checkPair({ sourceId: source, targetId: de.targetId! }));
    const f = view.findings.find((x) => x.verdict === 'DIFFERS')!;
    ok(await svc.applyFix({ sourceId: source, targetId: de.targetId!, key: f.key, sourceVersion: view.source.version, targetVersion: view.target.version, newText: '30 Tage' }));
    assert.equal(r.store.keys('fix:').length, 1);

    assert.deepEqual(ok(await svc.removeSample()), { removed: 5 });
    assert.deepEqual([...r.site.pages.keys()], [other], 'only recorded pages go');
    assert.deepEqual(r.store.keys(), []);
    assert.equal(ok(await svc.getOverview()).hasSample, false);
    assert.deepEqual(ok(await svc.removeSample()), { removed: 0 });
  });

  it('leaves a page alone that was renamed or moved since', async () => {
    const r = rig();
    const svc = createService(r.ports);
    const set = ok(await svc.createSample({ spaceId: '10' }));
    const renamed = set.pairs[0]?.targetId as string;
    r.site.must(renamed).title = 'Now my own notes';
    const moved = set.pairs[1]?.targetId as string;
    r.site.must(moved).spaceId = '99';
    assert.deepEqual(ok(await svc.removeSample()), { removed: 3 });
    assert.deepEqual([...r.site.pages.keys()].sort(), [renamed, moved].sort());
    assert.equal(r.store.data.has(keys.sample), false);
  });

  it('keeps the record while a recorded page could not be opened, and finishes once it can', async () => {
    const r = rig();
    const svc = createService(r.ports);
    const set = ok(await svc.createSample({ spaceId: '10' }));
    const hidden = set.pairs[0]?.targetId as string;
    r.site.hidden.add(hidden);
    assert.deepEqual(ok(await svc.removeSample()), { removed: 4, left: 1 });
    assert.deepEqual([...r.site.pages.keys()], [hidden]);
    const record = JSON.parse(r.store.data.get(keys.sample) as string);
    assert.deepEqual(record.pages.map((p: { id: string }) => p.id), [hidden]);
    assert.ok(r.store.keys('set:').length === 1 && r.store.keys('page:').length === 4, 'storage is kept for the retry');
    assert.equal(ok(await svc.getOverview()).hasSample, true);
    r.site.hidden.clear();
    assert.deepEqual(ok(await svc.removeSample()), { removed: 1 });
    assert.deepEqual(r.store.keys(), []);
  });

  it('counts a page that is gone as left, not as removed', async () => {
    const r = rig();
    const svc = createService(r.ports);
    const set = ok(await svc.createSample({ spaceId: '10' }));
    r.site.pages.delete(set.pairs[1]?.targetId as string);
    assert.deepEqual(ok(await svc.removeSample()), { removed: 4, left: 1 });
    assert.ok(r.store.data.has(keys.sample));
  });

  it('reports NO_WRITE_ACCESS and keeps the record so it can be retried', async () => {
    const r = rig();
    const svc = createService(r.ports);
    const set = ok(await svc.createSample({ spaceId: '10' }));
    r.site.readOnly.add(set.pairs[2]?.targetId as string);
    const res = await svc.removeSample();
    assert.equal(!res.ok && res.code, 'NO_WRITE_ACCESS');
    assert.ok(r.store.data.has(keys.sample));
    r.site.readOnly.clear();
    assert.ok(ok(await svc.removeSample()).removed >= 1);
    assert.deepEqual(r.store.keys(), []);
  });
});

describe('removeSample partial failures and forgetSample', () => {
  it('stores the shortened record after each delete, so a throw on the 2nd page still finishes on retry', async () => {
    const r = rig();
    const svc = createService(r.ports);
    ok(await svc.createSample({ spaceId: '10' }));
    const created = [...r.site.pages.keys()]; // parent, English, German, French, Spanish
    const [parent, en, de] = created as [string, string, string];
    // Deleting goes from the last created page back: Spanish, French, then German fails.
    r.site.readOnly.add(de);
    const first = await svc.removeSample();
    assert.equal(!first.ok && first.code, 'NO_WRITE_ACCESS');
    assert.deepEqual([...r.site.pages.keys()], [parent, en, de]);
    const record = JSON.parse(r.store.data.get(keys.sample) as string);
    assert.deepEqual(record.pages.map((p: { id: string }) => p.id), [parent, en, de], 'deleted pages are out of the record');
    r.site.readOnly.clear();
    assert.deepEqual(ok(await svc.removeSample()), { removed: 3 });
    assert.equal(r.site.pages.size, 0);
    assert.deepEqual(r.store.keys(), []);
  });

  it('a page deleted by hand is left, and forgetting clears the record so createSample works again', async () => {
    const r = rig();
    const svc = createService(r.ports);
    const set = ok(await svc.createSample({ spaceId: '10' }));
    const gone = set.pairs[1]?.targetId as string;
    r.site.pages.delete(gone);
    assert.deepEqual(ok(await svc.removeSample()), { removed: 4, left: 1 });
    assert.deepEqual(ok(await svc.removeSample()), { removed: 0, left: 1 }, 'stuck without the forget action');
    const blocked = await svc.createSample({ spaceId: '10' });
    assert.equal(!blocked.ok && blocked.code, 'BAD_INPUT');

    const appCalls = r.site.calls.app;
    const writes = r.site.writes;
    assert.deepEqual(ok(await svc.forgetSample()), { forgotten: 1 });
    assert.equal(r.site.writes, writes, 'no page is deleted or changed');
    assert.equal(r.site.calls.app, appCalls, 'no app identity needed');
    assert.deepEqual(r.store.keys(), []);
    assert.equal(ok(await svc.getOverview()).hasSample, false);
    assert.equal(ok(await svc.createSample({ spaceId: '10' })).sample, true);
  });

  it('forgetSample with nothing recorded does nothing, and leaves a page that still exists alone', async () => {
    const r = rig();
    const svc = createService(r.ports);
    assert.deepEqual(ok(await svc.forgetSample()), { forgotten: 0 });
    ok(await svc.createSample({ spaceId: '10' }));
    const pages = r.site.pages.size;
    assert.deepEqual(ok(await svc.forgetSample()), { forgotten: 5 });
    assert.equal(r.site.pages.size, pages, 'pages stay in the site');
    assert.deepEqual(r.store.keys(), []);
  });
});

describe('createSample races', () => {
  it('two parallel requests: one wins, the loser deletes nothing of the winner', async () => {
    const r = rig();
    const svc = createService(r.ports);
    const results = await Promise.all([svc.createSample({ spaceId: '10' }), svc.createSample({ spaceId: '10' })]);
    assert.equal(results.filter((x) => x.ok).length, 1);
    const loser = results.find((x) => !x.ok);
    assert.equal(loser && !loser.ok && loser.code, 'BUSY', 'the sample lock stops the second caller before it touches anything');
    assert.equal(r.site.pages.size, 5);
    assert.ok(r.store.data.has(keys.sample));
    assert.equal(r.store.keys('set:').length, 1);
    assert.equal(r.store.keys('page:').length, 4);
    assert.equal(ok(await svc.getOverview()).sets.length, 1);
  });

  it('a failed creation never deletes a record that belongs to another caller', async () => {
    const r = rig();
    let writes = 0;
    const store = hookedStore(r.store, {
      afterSet: (key) => {
        // Another caller removed our claim and made its own while we were still creating pages.
        if (key === keys.sample && ++writes === 2) {
          r.store.data.set(key, JSON.stringify({ token: 'someone-else', createdAt: 'x', spaceId: '10', pages: [] }));
        }
      },
    });
    const svc = createService({ ...r.ports, store });
    r.site.createBudget = 2;
    const res = await svc.createSample({ spaceId: '10' });
    assert.equal(res.ok, false);
    assert.equal(r.site.pages.size, 0, 'its own pages are removed');
    const left = JSON.parse(r.store.data.get(keys.sample) as string);
    assert.equal(left.token, 'someone-else');
  });
});
