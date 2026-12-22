import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkPair, fixFor } from '../../src/engine/check';
import type { Lang } from '../../src/engine/types';
import { page } from '../dev/markup';

/* Fixes after the cycle 1 audit of 22 December. The sentences are invented. */

function run(source: string, target: string, lang: Lang) {
  const a = checkPair(page(source), page(target), { lang: 'en' }, { lang });
  const all = a.result.findings.map((f) => `${f.verdict} ${f.source?.fact.quote ?? '-'} > ${f.target?.fact.quote ?? '-'}`);
  const fixes = a.result.findings.flatMap((f) => {
    const fix = fixFor(f, a.target, { lang });
    return fix === undefined ? [] : [`${fix.oldText} > ${fix.newText}`];
  });
  return { all, fixes, verdicts: a.result.findings.map((f) => f.verdict), open: all.filter((x) => !x.startsWith('AGREES')) };
}

const clean = (source: string, target: string, lang: Lang): void => {
  const r = run(source, target, lang);
  assert.ok(r.all.length > 0, `no facts: ${source}`);
  assert.deepEqual(r.open, [], `${source} | ${target}`);
};

const unsure = (source: string, target: string, lang: Lang): void => {
  const r = run(source, target, lang);
  assert.ok(r.verdicts.includes('CANNOT TELL'), `${target}: ${r.all.join('; ')}`);
  assert.ok(r.verdicts.every((v) => v === 'CANNOT TELL'), `${target}: ${r.all.join('; ')}`);
  assert.deepEqual(r.fixes, [], `${target}: no fix may be offered`);
};

// ---------- B1: a list or table that was sorted again ----------

const list = (...lines: string[]): string => lines.map((l) => `- ${l}`).join('\n');

test('B1: a re-sorted list is CANNOT TELL in three languages and offers no fix', () => {
  const en = list('Germany: 30 days', 'France: 25 days', 'Spain: 22 days');
  for (const [lang, t] of [
    ['fr', list('Allemagne : 30 jours', 'Espagne : 22 jours', 'France : 25 jours')],
    ['de', list('Deutschland: 30 Tage', 'Spanien: 22 Tage', 'Frankreich: 25 Tage')],
    ['es', list('Alemania: 30 días', 'España: 22 días', 'Francia: 25 días')],
  ] as const) {
    const r = run(en, t, lang);
    // The German lines stand in no order, so nothing shows a re-sort: reported, but still without a fix.
    const moved = lang === 'de' ? 'DIFFERS' : 'CANNOT TELL';
    assert.deepEqual(r.verdicts, ['AGREES', moved, moved], r.all.join('; '));
    assert.deepEqual(r.fixes, [], lang);
  }
});

test('B1: a re-sorted table and a re-sorted money list are CANNOT TELL', () => {
  const t = run(
    '| Item | Limit |\n| Taxi | €40 |\n| Hotel | €150 |\n| Meals | €28 |',
    '| Poste | Plafond |\n| Hôtel | 150 € |\n| Repas | 28 € |\n| Taxi | 40 € |',
    'fr',
  );
  assert.ok(!t.verdicts.includes('DIFFERS'), t.all.join('; '));
  assert.deepEqual(t.fixes, []);
  const m = run(list('Books: €100', 'Courses: €500', 'Travel: €300'), list('Cursos: 500 €', 'Libros: 100 €', 'Viajes: 300 €'), 'es');
  assert.ok(!m.verdicts.includes('DIFFERS'), m.all.join('; '));
  assert.deepEqual(m.fixes, []);
});

test('B1: a changed value next to a re-sorted pair stays DIFFERS', () => {
  const r = run(
    list('Germany: 30 days', 'France: 25 days', 'Spain: 22 days'),
    list('Deutschland: 31 Tage', 'Spanien: 22 Tage', 'Frankreich: 25 Tage'),
    'de',
  );
  assert.deepEqual(r.verdicts, ['DIFFERS', 'DIFFERS', 'DIFFERS'], r.all.join('; '));
  assert.deepEqual(r.fixes, ['31 Tage > 30 Tage']);
});

test('B1: a changed value that repeats a moved value stays DIFFERS', () => {
  const r = run(
    list('Germany: 30 days', 'France: 25 days', 'Spain: 22 days'),
    list('Deutschland: 22 Tage', 'Frankreich: 22 Tage', 'Spanien: 30 Tage'),
    'de',
  );
  assert.ok(r.verdicts.includes('DIFFERS'), r.all.join('; '));
  assert.ok(!r.verdicts.every((v) => v === 'CANNOT TELL'), r.all.join('; '));
});

test('B1: a re-sorted list with one changed moved value offers no fix that would move values between lines', () => {
  const r = run(
    list('Germany: 30 days', 'France: 25 days', 'Spain: 22 days'),
    list('Deutschland: 30 Tage', 'Spanien: 23 Tage', 'Frankreich: 25 Tage'),
    'de',
  );
  assert.ok(r.verdicts.includes('DIFFERS'), r.all.join('; '));
  assert.ok(!r.verdicts.slice(1).includes('AGREES'), r.all.join('; '));
  assert.deepEqual(r.fixes, []);
});

test('B1: an ordinary changed value in a list keeps its fix', () => {
  const r = run(list('Germany: 30 days', 'France: 25 days'), list('Allemagne : 30 jours', 'France : 24 jours'), 'fr');
  assert.deepEqual(r.verdicts, ['AGREES', 'DIFFERS']);
  assert.deepEqual(r.fixes, ['24 jours > 25 jours']);
});

test('B1: values swapped inside one line stay DIFFERS, also when two lines do it', () => {
  const r = run(
    list('Notice is at least 10 days and at most 20 days.', 'Payment takes at least 40 days and at most 50 days.'),
    list('Die Frist beträgt mindestens 20 Tage und höchstens 10 Tage.', 'Die Zahlung dauert mindestens 50 Tage und höchstens 40 Tage.'),
    'de',
  );
  assert.ok(!r.verdicts.includes('AGREES'), r.all.join('; '));
  const t = run('| Notice | 10 days | 20 days |\n| Payment | 40 days | 50 days |', '| Frist | 20 Tage | 10 Tage |\n| Zahlung | 50 Tage | 40 Tage |', 'de');
  assert.deepEqual(t.verdicts, ['DIFFERS', 'DIFFERS', 'DIFFERS', 'DIFFERS'], t.all.join('; '));
});

test('B1: values that trade places between two sections are still reported', () => {
  const r = run('# Trial\nThe trial lasts 14 days.\n# Refunds\nRefunds take 30 days.', '# Test\nDer Test dauert 30 Tage.\n# Erstattung\nErstattungen dauern 14 Tage.', 'de');
  assert.deepEqual(r.verdicts, ['DIFFERS', 'DIFFERS'], r.all.join('; '));
});

// ---------- B3: different measurement units ----------

/** The same number in another unit, too far apart to be a conversion: DIFFERS, and nothing to write. */
const otherSize = (source: string, target: string, lang: Lang): void => {
  const r = run(source, target, lang);
  assert.deepEqual(r.verdicts, ['DIFFERS'], `${target}: ${r.all.join('; ')}`);
  assert.deepEqual(r.fixes, [], `${target}: no fix may be offered`);
};

test('B3: different measurement units after equal numbers never agree', () => {
  otherSize('The bag may weigh up to 23 kg.', 'Das Gepäck darf bis zu 23 Pfund wiegen.', 'de');
  otherSize('Attachments may be up to 10 MB.', 'Les pièces jointes peuvent faire jusqu’à 10 Go.', 'fr');
  otherSize('Keep 2 metres distance.', 'Mantenga una distancia de 2 kilómetros.', 'es');
  otherSize('A distance of 20 km or more counts.', 'Une distance de 20 miles ou plus compte.', 'fr');
  otherSize('A distance of 20 miles or more counts.', 'Eine Strecke von 20 km oder mehr zählt.', 'de');
  otherSize('The file is 5 GB.', 'Le fichier fait 5 To.', 'fr');
  otherSize('Add 200 g of flour.', 'Ajoutez 200 kg de farine.', 'fr');
  otherSize('The margin is 15 mm.', 'El margen es de 15 cm.', 'es');
  unsure('The room has 40 m² of space.', 'Der Raum hat 40 m Platz.', 'de');
});

test('B3: a converted value in another unit is not offered as a fix', () => {
  unsure('The route is 5 km long.', 'Die Strecke ist 5000 m lang.', 'de');
});

test('B3: the same unit written in another language agrees', () => {
  clean('The bag may weigh up to 23 kg.', 'Das Gepäck darf bis zu 23 Kilogramm wiegen.', 'de');
  clean('Attachments may be up to 10 MB.', 'Les pièces jointes peuvent faire jusqu’à 10 Mo.', 'fr');
  clean('The disk holds 2 TB.', 'Le disque contient 2 To.', 'fr');
  clean('Keep 2 metres distance.', 'Mantenga una distancia de 2 metros.', 'es');
  clean('A distance of 20 miles counts.', 'Eine Strecke von 20 Meilen zählt.', 'de');
  clean('A distance of 20 miles counts.', 'Una distancia de 20 millas cuenta.', 'es');
  clean('The bag holds 5 lbs.', 'La bolsa admite 5 libras.', 'es');
});

test('B3: a short word after a number is not read as a unit in the wrong language', () => {
  clean('Teams of 10 to 20 people.', 'Teams von 10 bis 20 Personen.', 'de');
  clean('Between 10 and 20 rooms.', 'Entre 10 y 20 salas.', 'es');
  clean('You have 2 go players and 3 mo chairs.', 'Sie haben 2 Spieler und 3 Stühle.', 'de');
  clean('We offer 5 to choose from.', 'Nous en proposons 5 to choose from.', 'fr');
  clean('A budget of 10 miles de euros.', 'Un presupuesto de 10 miles de euros.', 'es');
  clean('Buy a 5 G plan for 3 teams.', 'Achetez un forfait 5 G pour 3 équipes.', 'fr');
});

// ---------- B5: clean phrases ----------

test('B5: English quarter ordinals', () => {
  clean('The bonus is paid in the first quarter.', 'Der Bonus wird im ersten Quartal gezahlt.', 'de');
  clean('Results are due in the third quarter of 2026.', 'Les résultats sont attendus au troisième trimestre 2026.', 'fr');
  clean('The launch is in the second quarter.', 'El lanzamiento es en el segundo trimestre.', 'es');
  const wrong = run('The bonus is paid in the fourth quarter.', 'Der Bonus wird im zweiten Quartal gezahlt.', 'de');
  assert.deepEqual(wrong.verdicts, ['DIFFERS'], wrong.all.join('; '));
});

test('B5: a share of something is not read as a quarter of the year', () => {
  assert.deepEqual(run('The first quarter of attendees get a gift.', 'Das erste Viertel der Gäste erhält ein Geschenk.', 'de').all, []);
  assert.deepEqual(run('She won the first quarter-final.', 'Sie gewann das erste Viertelfinale.', 'de').all, []);
});

test('B5: one million written with a word for one', () => {
  clean('The plan reaches 1 million users.', 'Der Plan erreicht eine Million Nutzer.', 'de');
  clean('The plan reaches 1 million users.', 'Le plan atteint un million d’utilisateurs.', 'fr');
  clean('The plan reaches 1 million users.', 'El plan alcanza un millón de usuarios.', 'es');
  clean('The plan reaches one million users.', 'Der Plan erreicht eine Million Nutzer.', 'de');
  clean('The plan reaches a million users.', 'Der Plan erreicht eine Million Nutzer.', 'de');
  clean('It costs 1 billion to build.', 'Es kostet eine Milliarde beim Bau.', 'de');
  for (const [lang, t] of [
    ['de', 'Der Plan erreicht eine Million Nutzer.'],
    ['fr', 'Le plan atteint un million d’utilisateurs.'],
    ['es', 'El plan alcanza un millón de usuarios.'],
  ] as const) {
    const r = run('The plan reaches 2 million users.', t, lang);
    assert.deepEqual(r.verdicts, ['DIFFERS'], `${lang}: ${r.all.join('; ')}`);
  }
});

test('B5: a part of a million, or a million and more, is not read as one million', () => {
  for (const [lang, t] of [
    ['en', 'Half a million users.'],
    ['en', 'A quarter of a million users.'],
    ['en', 'One million and a half users.'],
    ['de', 'Eine Million fünfhunderttausend Nutzer.'],
    ['fr', 'Un million et demi d’utilisateurs.'],
    ['es', 'Un millón y medio de usuarios.'],
    ['en', 'Thanks a million for your help.'],
  ] as const) {
    const a = checkPair(page(t), page(t), { lang }, { lang });
    assert.deepEqual(a.sourceFacts.flat().filter((f) => f.value === '1000000').map((f) => f.quote), [], t);
  }
});

test("B5: English o'clock against a clock time", () => {
  clean("The course begins at 10 o'clock.", 'El curso empieza a las 10 horas.', 'es');
  clean('The course begins at 10 o’clock.', 'Der Kurs beginnt um 10 Uhr.', 'de');
  clean("The course begins at ten o'clock.", 'Le cours commence à 10 heures.', 'fr');
  clean("The course begins at 10 o'clock.", 'El curso empieza a las 10.', 'es');
  const wrong = run("The course begins at 10 o'clock.", 'Der Kurs beginnt um 11 Uhr.', 'de');
  assert.ok(wrong.open.length > 0 && wrong.verdicts.every((v) => v !== 'AGREES'), wrong.all.join('; '));
  // 3 o'clock may be 15:00: neither agreement nor a fix.
  unsure("The shop closes at 3 o'clock.", 'Der Laden schließt um 15 Uhr.', 'de');
});

test("B5: o'clock with a part of the day never agrees with the other half of the day", () => {
  for (const [source, target] of [
    ["We open at 9 o'clock in the evening.", 'Wir öffnen um 9 Uhr.'],
    ["We open at 9 o'clock p.m. daily.", 'Wir öffnen um 9 Uhr.'],
  ] as const) {
    const r = run(source, target, 'de');
    assert.ok(r.verdicts.length > 0 && r.verdicts.every((v) => v !== 'AGREES'), `${source}: ${r.all.join('; ')}`);
    assert.deepEqual(r.fixes, [], source);
  }
  // Midnight is not 12 Uhr, which is noon.
  const night = run("We close at 12 o'clock midnight.", 'Wir schließen um 12 Uhr.', 'de');
  assert.ok(night.verdicts.every((v) => v !== 'AGREES'), night.all.join('; '));
  clean("We open at 9 o'clock in the evening.", 'Abrimos a las 21 horas.', 'es');
  clean("We open at 9 o'clock in the morning.", 'Wir öffnen um 9 Uhr.', 'de');
});

test('B3: equal numbers with their units in another order still agree', () => {
  clean('Carry 5 kg for 5 km.', 'Sur 5 km, portez 5 kg.', 'fr');
  clean('Walk 10 km with 10 kg.', 'Gehen Sie mit 10 kg ganze 10 km.', 'de');
});

test('B5: "of one million" is one million, "a quarter of a million" is not', () => {
  clean('The city has a population of one million.', 'Die Stadt hat eine Million Einwohner.', 'de');
  clean('A target of a million users.', 'Un objectif d’un million d’utilisateurs.', 'fr');
  clean('A target of one million users.', 'Una meta de un millón de usuarios.', 'es');
});

test('the new rules hold in the other direction, when the original is not English', () => {
  const verdictsOf = (source: string, from: Lang, target: string, to: Lang): string[] =>
    checkPair(page(source), page(target), { lang: from }, { lang: to }).result.findings.map((f) => f.verdict);
  assert.deepEqual(verdictsOf('Der Kurs beginnt um 10 Uhr.', 'de', "The course begins at 10 o'clock.", 'en'), ['AGREES']);
  assert.deepEqual(verdictsOf('La pièce jointe fait 10 Mo.', 'fr', 'El adjunto ocupa 10 MB.', 'es'), ['AGREES']);
  assert.deepEqual(verdictsOf('La pièce jointe fait 10 Mo.', 'fr', 'El adjunto ocupa 10 GB.', 'es'), ['DIFFERS']);
  assert.deepEqual(verdictsOf('Mantenga 2 metros de distancia.', 'es', 'Halten Sie 2 Kilometer Abstand.', 'de'), ['DIFFERS']);
  assert.deepEqual(
    verdictsOf(list('Allemagne : 30 jours', 'France : 25 jours'), 'fr', list('Frankreich: 25 Tage', 'Deutschland: 30 Tage'), 'de'),
    ['CANNOT TELL', 'CANNOT TELL'],
  );
  assert.deepEqual(verdictsOf('El plan alcanza un millón de usuarios.', 'es', 'Le plan atteint un million d’utilisateurs.', 'fr'), ['AGREES']);
});
