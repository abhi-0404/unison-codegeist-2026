/**
 * Seeded fuzz test (no Math.random): generated pages with tables, lists and paragraphs are
 * translated word for word, then values are shifted or swapped. A fact must never AGREE with a
 * fact of another block, and clean pages must agree on every fact.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { AdfNode, Fact } from '../../src/engine/types';
import { doc, h, p, pipeline } from './helpers';

type Rng = () => number;

function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface FactSpec {
  v: number;
  u: 'days' | 'EUR';
}
interface BlockSpec {
  uid: number;
  kind: 'para' | 'li' | 'row';
  len: number;
  f: FactSpec[];
}
interface SecSpec {
  uid: number;
  level: number;
  bs: BlockSpec[];
}

const WORDS = 'lorem ipsum dolor amet consetetur sadip elitr nonumy eirmod tempor invidunt labore magna aliquyam erat voluptua vero accusam justo duo dolores rebum'.split(' ');
const VALUES = [1, 2, 3, 5, 7, 10, 14, 20, 30, 30, 60, 90];

class Gen {
  uid = 0;
  rnd: Rng;
  constructor(rnd: Rng) {
    this.rnd = rnd;
  }
  int(n: number): number {
    return Math.floor(this.rnd() * n);
  }
  pick<T>(a: readonly T[]): T {
    return a[this.int(a.length)]!;
  }
  words(n: number): string {
    return Array.from({ length: Math.max(1, n) }, () => this.pick(WORDS)).join(' ');
  }
  block(kind: BlockSpec['kind']): BlockSpec {
    const count = this.pick([0, 0, 1, 1, 1, 2, 3]);
    return {
      uid: this.uid++,
      kind,
      len: kind === 'row' ? 1 + this.int(3) : 3 + this.int(15),
      f: Array.from({ length: count }, () => ({ v: this.pick(VALUES), u: this.pick(['days', 'days', 'EUR'] as const) })),
    };
  }
  page(): SecSpec[] {
    const secs: SecSpec[] = [];
    for (let i = 0, n = 3 + this.int(6); i < n; i++) {
      const bs: BlockSpec[] = [];
      for (let g = 0, m = 1 + this.int(3); g < m; g++) {
        const kind = this.pick(['para', 'li', 'row'] as const);
        for (let j = 0, c = kind === 'para' ? 1 : 2 + this.int(5); j < c; j++) bs.push(this.block(kind));
      }
      secs.push({ uid: this.uid++, level: this.pick([1, 2, 2]), bs });
    }
    return secs;
  }
  /** Render a page. The translation has other words and lengths but the same structure and facts. */
  render(secs: SecSpec[], de: boolean): AdfNode {
    const content: AdfNode[] = [];
    let last = '';
    for (const s of secs) {
      content.push({ ...h(s.level, this.words(2)), uid: s.uid });
      for (const b of s.bs) {
        const n = Math.round(b.len * (de ? 0.8 + this.rnd() * 0.7 : 1));
        const parts = [this.words(Math.ceil(n / (b.f.length + 1)))];
        for (const f of b.f) {
          parts.push(`${f.v} ${f.u === 'days' ? (de ? 'Tage' : 'days') : 'EUR'}`);
          if (b.kind !== 'row') parts.push(this.words(Math.ceil(n / (b.f.length + 1))));
        }
        let node: AdfNode;
        if (b.kind === 'para') node = p(parts.join(' '));
        else if (b.kind === 'li') node = { type: 'listItem', content: [p(parts.join(' '))] };
        else node = { type: 'tableRow', content: parts.map((x) => ({ type: 'tableCell', content: [p(x)] })) };
        node.uid = b.uid;
        if (b.kind === 'para') content.push(node);
        else {
          const listType = b.kind === 'li' ? 'bulletList' : 'table';
          if (last === b.kind) content[content.length - 1]!.content!.push(node);
          else content.push({ type: listType, content: [node] });
        }
        last = b.kind;
      }
    }
    return doc(...content);
  }
}

type Mutation = (secs: SecSpec[], g: Gen) => void;

const withFacts = (s: SecSpec): BlockSpec[] => s.bs.filter((b) => b.f.length > 0);

const MUTATIONS: Record<string, Mutation> = {
  /** Every block of a run takes the facts of the next one (a shifted table column). */
  shift(secs, g) {
    const runs = secs.map(withFacts).filter((x) => x.length > 2);
    if (runs.length === 0) return;
    const run = g.pick(runs);
    const first = run[0]!.f;
    for (let i = 0; i < run.length - 1; i++) run[i]!.f = run[i + 1]!.f;
    run[run.length - 1]!.f = first;
  },
  /** Two neighbouring blocks swap their facts. */
  swapRows(secs, g) {
    const runs = secs.map(withFacts).filter((x) => x.length > 1);
    if (runs.length === 0) return;
    const run = g.pick(runs);
    const i = g.int(run.length - 1);
    [run[i]!.f, run[i + 1]!.f] = [run[i + 1]!.f, run[i]!.f];
  },
  /** Two values of one block swap places. */
  swapIn(secs, g) {
    const c = secs.flatMap((s) => s.bs).filter((b) => b.f.length > 1 && b.f[0]!.u === b.f[1]!.u && b.f[0]!.v !== b.f[1]!.v);
    if (c.length === 0) return;
    const b = g.pick(c);
    [b.f[0]!.v, b.f[1]!.v] = [b.f[1]!.v, b.f[0]!.v];
  },
};

interface Stats {
  docs: number;
  facts: number;
  agrees: number;
  differs: number;
  cannotTell: number;
  falseAgree: number;
}

function uidAt(adf: AdfNode, path: number[]): number {
  let n: AdfNode = adf;
  for (const i of path) n = n.content![i]!;
  return n.uid as number;
}

function run(name: string, mutate: Mutation | undefined, docs: number, seed: number): Stats {
  const rnd = mulberry32(seed);
  const g = new Gen(rnd);
  const st: Stats = { docs: 0, facts: 0, agrees: 0, differs: 0, cannotTell: 0, falseAgree: 0 };
  for (let k = 0; k < docs; k++) {
    const a = g.page();
    const b = structuredClone(a);
    if (mutate) mutate(b, g);
    const sa = g.render(a, false);
    const ta = g.render(b, true);
    const r = pipeline(sa, ta);
    const tByUid = new Map(r.t.blocks.map((x) => [uidAt(ta, x.path), x.index]));
    st.docs++;
    for (const f of r.findings) {
      st.facts++;
      if (f.verdict === 'AGREES') st.agrees++;
      else if (f.verdict === 'DIFFERS') st.differs++;
      else if (f.verdict === 'CANNOT TELL') st.cannotTell++;
      if (f.verdict !== 'AGREES' || !f.source || !f.target) continue;
      const su = uidAt(sa, r.s.blocks[f.source.blockIndex]!.path);
      const tu = uidAt(ta, r.t.blocks[f.target.blockIndex]!.path);
      if (su === tu) continue;
      const ti = tByUid.get(su);
      const has = ti !== undefined && r.tf[ti]!.some((x: Fact) => x.type === f.source!.fact.type && x.value === f.source!.fact.value);
      if (!has) st.falseAgree++;
    }
    if (!mutate) assert.ok(r.findings.every((f) => f.verdict === 'AGREES'), `${name}: clean page ${k} has a finding that is not AGREES`);
  }
  return st;
}

const DOCS = 150;

test('fuzz: clean generated pages agree on every fact', (tc) => {
  const st = run('clean', undefined, 300, 7);
  tc.diagnostic(JSON.stringify(st));
  assert.ok(st.facts > 1000);
  assert.equal(st.agrees, st.facts);
});

for (const [name, mutate] of Object.entries(MUTATIONS)) {
  test(`fuzz: ${name} never produces a false AGREES`, (tc) => {
    const st = run(name, mutate, DOCS, 11);
    tc.diagnostic(JSON.stringify(st));
    assert.equal(st.falseAgree, 0);
    assert.ok(st.differs + st.cannotTell > 0, 'the mutation must be visible');
    assert.ok(st.agrees < st.facts);
  });
}
