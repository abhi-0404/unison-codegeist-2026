import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkPair, fixFor } from '../../src/engine/check';
import type { Lang } from '../../src/engine/types';
import { page } from '../dev/markup';

/* Re-sorted rows, French clock times, traded values without a name, and units. All pages are invented. */

function run(source: string, target: string, lang: Lang) {
  const a = checkPair(page(source), page(target), { lang: 'en' }, { lang });
  const all = a.result.findings.map((f) => `${f.verdict} ${f.source?.fact.quote ?? '-'} > ${f.target?.fact.quote ?? '-'}`);
  const fixes = a.result.findings.flatMap((f) => {
    const fix = fixFor(f, a.target, { lang });
    return fix === undefined ? [] : [`${fix.oldText} > ${fix.newText}`];
  });
  const verdicts = a.result.findings.map((f) => f.verdict);
  return { all, fixes, verdicts, text: all.join('; ') };
}

const list = (...lines: string[]): string => lines.map((l) => `- ${l}`).join('\n');
const table = (...rows: string[]): string => rows.map((r) => `| ${r} |`).join('\n');
const allAgree = (r: ReturnType<typeof run>): boolean => r.verdicts.length > 0 && r.verdicts.every((v) => v === 'AGREES');

// ---------- 1: rows that were sorted again ----------

const SHOPS = table('Bakery | 12 | €90', 'Garden | 16 | €140', 'Library | 30 | €180', 'Office | 8 | €60', 'Studio | 20 | €150');
const LADEN = table('Bibliothek | 30 | 180 €', 'Büro | 8 | 60 €', 'Bäckerei | 12 | 90 €', 'Garten | 16 | 140 €', 'Atelier | 20 | 150 €');
const SORTED_DE = table('Bäckerei | 12 | 90 €', 'Bibliothek | 30 | 180 €', 'Büro | 8 | 60 €', 'Garten | 16 | 140 €', 'Werkstatt | 20 | 150 €');

test('1: a table sorted again in the translation agrees row by row', () => {
  const r = run(SHOPS, SORTED_DE, 'de');
  assert.ok(allAgree(r), r.text);
});

test('1: not without alphabetical order on both pages, nor with fewer than five rows', () => {
  assert.ok(!allAgree(run(SHOPS, LADEN, 'de')), 'translation in no order');
  const shuffled = table('Office | 8 | €60', 'Bakery | 12 | €90', 'Library | 30 | €180', 'Garden | 16 | €140', 'Studio | 20 | €150');
  assert.ok(!allAgree(run(shuffled, SORTED_DE, 'de')), 'source in no order');
  const four = run(
    table('Bakery | 12 | €90', 'Garden | 16 | €140', 'Library | 30 | €180', 'Office | 8 | €60'),
    table('Bäckerei | 12 | 90 €', 'Bibliothek | 30 | 180 €', 'Büro | 8 | 60 €', 'Garten | 16 | 140 €'),
    'de',
  );
  assert.ok(!allAgree(four), four.text);
});

test('1: a row that one wrong value could explain is not moved', () => {
  const r = run(
    table('Bakery | 12 | €90', 'Garden | 16 | €140', 'Library | 12 | €180', 'Office | 8 | €60'),
    table('Bäckerei | 12 | 180 €', 'Bibliothek | 12 | 90 €', 'Büro | 8 | 60 €', 'Garten | 16 | 140 €'),
    'de',
  );
  assert.ok(!r.verdicts.slice(0, 2).includes('AGREES') || r.verdicts.includes('CANNOT TELL') || r.verdicts.includes('DIFFERS'), r.text);
  assert.ok(!allAgree(r), r.text);
});

test('1: duplicated rows stay unsure', () => {
  const r = run(
    table('Bakery | 12 | €90', 'Garden | 12 | €90', 'Library | 30 | €180', 'Office | 8 | €60'),
    table('Bibliothek | 30 | 180 €', 'Büro | 8 | 60 €', 'Bäckerei | 12 | 90 €', 'Garten | 12 | 90 €'),
    'de',
  );
  assert.ok(!allAgree(r), r.text);
});

test('1: a name that stayed while its values moved forbids the match', () => {
  const r = run(
    table('Atlas | 12 | €90', 'Berlin | 16 | €140', 'Cairo | 30 | €180', 'Delhi | 8 | €60'),
    table('Atlas | 16 | 140 €', 'Berlin | 30 | 180 €', 'Cairo | 8 | 60 €', 'Delhi | 12 | 90 €'),
    'de',
  );
  assert.ok(!r.verdicts.includes('AGREES'), r.text);
});

test('1: one name and one value on a list of two do not settle the other line', () => {
  const r = run(list('Helpline: 8 days', 'Support: 5 days'), list('Support: 5 Tage', 'Kundendienst: 8 Tage'), 'de');
  assert.ok(!allAgree(r), r.text);
});

test('1: on a short list, names that agree by chance do not pair the lines', () => {
  const r = run(
    list('Eirmod 1 days Magna 5 days Labore 3 days Lorem', 'Magna 7 EUR Lorem 10 days Amet'),
    list('Amet 7 EUR Rebum 10 Tage Tempor', 'Lorem 1 Tage Accusam 5 Tage Nonumy 3 Tage Rebum'),
    'de',
  );
  assert.ok(!r.verdicts.includes('AGREES'), r.text);
});

// ---------- 2: French clock times ----------

test('2: a French H h MM is a clock time when the other page has a time', () => {
  const same = run(table('Geneva | 15:05', 'Paris | 14:18'), table('Genève | 15 h 05', 'Paris | 14 h 18'), 'fr');
  assert.ok(allAgree(same), same.text);
  const wrong = run('The meeting starts at 14:00.', 'La réunion commence à 16 h 30.', 'fr');
  assert.deepEqual(wrong.verdicts, ['DIFFERS'], wrong.text);
  const bare = run(list('Opens: 7:15', 'Closes: 15:00'), list('Ouverture : 7 h 15', 'Fermeture : 15 h'), 'fr');
  assert.ok(allAgree(bare), bare.text);
});

test('2: lengths of time stay lengths of time', () => {
  const long = run('It takes 2 hours 30 minutes.', 'Cela prend 2 h 30.', 'fr');
  assert.ok(allAgree(long), long.text);
  const mixed = run('The call starts at 9:00 and takes 2 hours.', 'L’appel commence à 9 h et dure 3 h.', 'fr');
  assert.deepEqual(mixed.verdicts, ['AGREES', 'DIFFERS'], mixed.text);
  assert.deepEqual(mixed.fixes, ['3 h > 2 h'], mixed.text);
  const none = run('The battery lasts 16 hours.', 'La batterie tient 16 h.', 'fr');
  assert.ok(allAgree(none), none.text);
  const lead = run('Lunch is at 2:00.', 'La pause dure 2 h.', 'fr');
  assert.ok(!allAgree(lead), lead.text);
});

// ---------- 3: traded values that no name settles ----------

test('3: a list in no order was not sorted again, so the swap is reported without a fix', () => {
  const r = run(
    list('Brake adjustment: €18', 'Puncture repair: €12', 'Gear service: €9'),
    list('Réglage des freins : 12 €', 'Réparation d’une crevaison : 18 €', 'Entretien des vitesses : 9 €'),
    'fr',
  );
  assert.deepEqual(r.verdicts, ['DIFFERS', 'DIFFERS', 'AGREES'], r.text);
  assert.deepEqual(r.fixes, [], r.text);
});

test('3: alphabetical order, a short list, or a last line for the rest keep it unsure', () => {
  const sorted = run(
    list('Gear service: €18', 'Puncture repair: €12', 'Saddle: €35'),
    list('Crevaison : 18 €', 'Dérailleur : 35 €', 'Selle : 12 €'),
    'fr',
  );
  assert.ok(!sorted.verdicts.includes('DIFFERS'), sorted.text);
  const two = run(list('Brake: €18', 'Puncture: €12'), list('Réglage : 12 €', 'Crevaison : 18 €'), 'fr');
  assert.deepEqual(two.verdicts, ['CANNOT TELL', 'CANNOT TELL'], two.text);
  const rest = run(
    list('Gear: €18', 'Puncture: €12', 'Saddle: €35', 'Other: €9'),
    list('Crevaison : 18 €', 'Dérailleur : 35 €', 'Selle : 12 €', 'Autre : 9 €'),
    'fr',
  );
  assert.ok(!rest.verdicts.includes('DIFFERS'), rest.text);
});

test('3: a translation sorted by its values keeps it unsure', () => {
  const r = run(
    list('Gamma pass: €35', 'Alpha pass: €12', 'Delta pass: €18'),
    list('Ticket jaune : 12 €', 'Ticket vert : 18 €', 'Ticket bleu : 35 €'),
    'fr',
  );
  assert.ok(!r.verdicts.includes('DIFFERS'), r.text);
});

test('3: a line that keeps its own number in place is reported, without a fix', () => {
  const r = run(
    list('Severity 1: first response within 10 minutes.', 'Severity 2: first response within 45 minutes.', 'Severity 3: first response within 4 hours.'),
    list('Stufe 1: erste Reaktion innerhalb von 10 Minuten.', 'Stufe 2: erste Reaktion innerhalb von 4 Stunden.', 'Stufe 3: erste Reaktion innerhalb von 45 Minuten.'),
    'de',
  );
  assert.deepEqual(r.verdicts.filter((v) => v !== 'AGREES'), ['DIFFERS', 'DIFFERS'], r.text);
  assert.deepEqual(r.fixes, [], r.text);
});

test('3: a line that keeps its own code did not move and keeps its fix', () => {
  const r = run(
    list('Plan HR-1: 10 days', 'Plan HR-2: 45 days', 'Plan HR-3: 4 days'),
    list('Tarif HR-1 : 10 jours', 'Tarif HR-2 : 4 jours', 'Tarif HR-3 : 45 jours'),
    'fr',
  );
  assert.deepEqual(r.verdicts.filter((v) => v !== 'AGREES'), ['DIFFERS', 'DIFFERS'], r.text);
  assert.equal(r.fixes.length, 2, r.text);
});

test('3: paragraphs in another order are not read as a swap', () => {
  const r = run(
    'Refunds take 30 days.\nThe trial lasts 14 days.\nNotice is 60 days.',
    'Die Probezeit dauert 30 Tage.\nErstattungen dauern 14 Tage.\nDie Frist ist 60 Tage.',
    'de',
  );
  assert.ok(!r.verdicts.includes('DIFFERS'), r.text);
});

test('3: a bare numbering column does not show that a line stayed', () => {
  const r = run(
    table('1 | Brake | €18', '2 | Puncture | €12', '3 | Saddle | €35'),
    table('1 | Selle | 35 €', '2 | Réglage | 18 €', '3 | Crevaison | 12 €'),
    'fr',
  );
  assert.deepEqual(r.fixes, [], r.text);
});

test('3: a table of 400 traded lines in no order is judged quickly', () => {
  const rows = Array.from({ length: 400 }, (_, i) => ({ name: `Item ${String.fromCharCode(97 + (i % 26))}${i}`, price: i + 1 }));
  const source = table(...rows.map((x) => `${x.name} | €${x.price}`));
  const target = table(...rows.map((x, i) => `Article ${String.fromCharCode(97 + ((i * 7) % 26))}x | ${rows[(i + 1) % 400]!.price} €`));
  const t0 = performance.now();
  run(source, target, 'fr');
  assert.ok(performance.now() - t0 < 8000, `${Math.round(performance.now() - t0)} ms`);
});

// ---------- 4: the same number in another unit ----------

test('4: the same number in a unit of another size is DIFFERS without a fix', () => {
  for (const [source, target, lang] of [
    [table('Single file | 250 MB'), table('Einzelne Datei | 250 GB'), 'de'],
    ['The range is 90 km.', 'La autonomía es de 90 millas.', 'es'],
    ['The bag holds 23 kg.', 'Die Tasche fasst 23 Pfund.', 'de'],
    ['Keep 2 m away.', 'Gardez 2 km de distance.', 'fr'],
  ] as const) {
    const r = run(source, target, lang);
    assert.deepEqual(r.verdicts, ['DIFFERS'], r.text);
    assert.deepEqual(r.fixes, [], r.text);
  }
});

test('4: a possible conversion, a near size or another kind of unit stays CANNOT TELL', () => {
  for (const [source, target, lang] of [
    ['Add 5 lbs.', 'Geben Sie 5 Pfund dazu.', 'de'],
    ['The route is 5 km long.', 'La route fait 3,1 miles.', 'fr'],
    ['The route is 5 km long.', 'Die Strecke ist 5000 m lang.', 'de'],
    ['The room has 40 m² of space.', 'Der Raum hat 40 m Platz.', 'de'],
    ['The box is 10 kg.', 'Die Kiste ist 10 km.', 'de'],
  ] as const) {
    const r = run(source, target, lang);
    assert.deepEqual(r.verdicts, ['CANNOT TELL'], r.text);
  }
});

// ---------- 5: small ones ----------

test('5: German "zwischen 8 und 18 Uhr" is two clock times, also in French', () => {
  for (const [target, lang] of [
    ['Das Fenster ist zwischen 8 und 18 Uhr.', 'de'],
    ['La fenêtre est entre 8 et 18 h.', 'fr'],
  ] as const) {
    const r = run('The window is 08:00 to 18:00.', target, lang);
    assert.ok(allAgree(r), r.text);
  }
  // 'and' alone joins two different things: the first number stays a number.
  const apart = run('Room 8 opens at 18:00.', 'Raum 8 und 18 Uhr Öffnung.', 'de');
  assert.ok(allAgree(apart), apart.text);
  const amounts = run('Pick between 5 and 10 days.', 'Wählen Sie zwischen 5 und 10 Tagen.', 'de');
  assert.ok(allAgree(amounts), amounts.text);
});

test('5: "a second review" is not a second of time, "within a second" is', () => {
  assert.deepEqual(run('You can ask for a second review.', 'Sie können eine zweite Prüfung verlangen.', 'de').verdicts, []);
  assert.ok(allAgree(run('It answers within a second.', 'Es antwortet innerhalb einer Sekunde.', 'de')));
  const delay = run('Add a second delay.', 'Fügen Sie eine Verzögerung von zwei Sekunden ein.', 'de');
  assert.ok(!delay.verdicts.includes('AGREES') && delay.verdicts.length > 0, delay.text);
});
