import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkPair } from '../../src/engine/check';
import type { Lang } from '../../src/engine/types';
import { page } from '../dev/markup';
import { ordinalWords } from '../../src/engine/equiv';
import { ex } from './facts/helpers';

/*
 * One small group of tests per false-alarm class found on the third blind set. The sentences are invented.
 * Every group also holds negative tests: a real change must never AGREE.
 */

function run(source: string, target: string, lang: Lang): string[] {
  const { result } = checkPair(page(source), page(target), { lang: 'en' }, { lang });
  return result.findings.map((f) => `${f.verdict} ${f.source?.fact.quote ?? '-'} > ${f.target?.fact.quote ?? '-'}`);
}

const verdictsOnly = (source: string, target: string, lang: Lang): string[] =>
  run(source, target, lang).map((x) => x.split(' ')[0] as string);

function assertAllAgree(source: string, target: string, lang: Lang): void {
  const v = run(source, target, lang);
  assert.ok(v.length > 0, 'at least one finding');
  assert.ok(v.every((x) => x.startsWith('AGREES')), v.join(' | '));
}

function assertNoAgreeOnChange(source: string, target: string, lang: Lang): void {
  const v = run(source, target, lang);
  assert.ok(v.some((x) => !x.startsWith('AGREES')), `expected a flag: ${v.join(' | ')}`);
}

/** Bridge rules may never AGREE on a guess: every finding is AGREES (an exact match) or CANNOT TELL, never a false alarm. */
function assertSafe(source: string, target: string, lang: Lang): void {
  const v = run(source, target, lang);
  assert.ok(v.length > 0, 'at least one finding');
  assert.ok(v.every((x) => x.startsWith('AGREES') || x.startsWith('CANNOT TELL')), v.join(' | '));
}

// ---------- 1. A unit word on one side only (ages) ----------

test('class 1: an age with years on one side only is at worst CANNOT TELL', () => {
  assertSafe('Drivers under 25 pay a surcharge.', 'Fahrer unter 25 Jahren zahlen einen Zuschlag.', 'de');
  assertSafe('Children under 12 travel half price.', 'Les enfants de moins de 12 ans voyagent à moitié prix.', 'fr');
  assertSafe('Children aged 6 to 12 pay 11.', 'Los niños de 6 a 12 años pagan 11.', 'es');
  assertSafe('Free for children (under 6).', 'Gratis para niños (menores de 6 años).', 'es');
});

test('class 1: a changed age or a changed unit still flags', () => {
  assertNoAgreeOnChange('Drivers under 25 pay a surcharge.', 'Fahrer unter 30 Jahren zahlen einen Zuschlag.', 'de');
  assertNoAgreeOnChange('Children under 12 travel half price.', 'Les enfants de moins de 12 mois voyagent à moitié prix.', 'fr');
  assertNoAgreeOnChange('Children aged 6 to 12 pay 11.', 'Los niños de 6 a 14 años pagan 11.', 'es');
  assertNoAgreeOnChange('Up to 25 users may log in.', 'Bis zu 25 Jahren dürfen sich anmelden.', 'de');
});

// ---------- 2. Ordinals ----------

test('class 2: a digit ordinal against a spelled-out ordinal is at worst CANNOT TELL', () => {
  assertSafe('Meet your mentor in your 2nd week.', 'In der zweiten Woche lernen Sie Ihren Mentor kennen.', 'de');
  assertSafe('The office is on the 3rd floor.', 'La oficina está en la tercera planta.', 'es');
  assertSafe('A 13th month is paid in December.', 'Un treizième mois est versé en décembre.', 'fr');
});

test('class 2: a different ordinal never agrees', () => {
  assertNoAgreeOnChange('Meet your mentor in your 2nd week.', 'In der dritten Woche lernen Sie Ihren Mentor kennen.', 'de');
  assertNoAgreeOnChange('The office is on the 3rd floor.', 'La oficina está en la cuarta planta.', 'es');
  assertNoAgreeOnChange('A 13th month is paid in December.', 'Un quatorzième mois est versé en décembre.', 'fr');
  assertNoAgreeOnChange('The office is on the 3rd floor.', 'La oficina está en la planta baja.', 'es');
});

// ---------- 3. 24/7 ----------

test('class 3: 24 hours agrees with 24 h/24, and 24/7 with its long forms', () => {
  assertAllAgree('The ski room is open 24 hours.', 'Le local à skis est ouvert 24 h/24.', 'fr');
  assertAllAgree('Response to a critical ticket: 1 hour, around the clock.', 'Délai de réponse : 1 heure, 24 h/24.', 'fr');
  assertAllAgree('Chat support is available 24/7.', 'El chat está disponible las 24 horas, los 7 días de la semana.', 'es');
  assertAllAgree('Support is available 24/7.', 'Support disponible 24 h/24 et 7 j/7.', 'fr');
});

test('class 3: a different number of hours or days still flags', () => {
  assertNoAgreeOnChange('The ski room is open 24 hours.', 'Le local à skis est ouvert 12 h/24.', 'fr');
  assertNoAgreeOnChange('Chat support is available 24/7.', 'El chat está disponible las 12 horas, los 7 días de la semana.', 'es');
  assertNoAgreeOnChange('Chat support is available 24/7.', 'El chat está disponible las 24 horas, los 5 días de la semana.', 'es');
  assertNoAgreeOnChange('Chat support is available 24/7.', 'El chat está disponible.', 'es');
});

// ---------- 4. Phone numbers ----------

test('class 4: a phone number is one fact on both sides', () => {
  assertAllAgree('Call +33 4 72 00 11 22 (9:00-17:00).', 'Appelez le +33 4 72 00 11 22 (de 9 h à 17 h).', 'fr');
  assertAllAgree('Call 900 123 456 (toll-free) from Monday to Friday.', 'Llame al 900 123 456 (gratuito) de lunes a viernes.', 'es');
});

test('class 4: a different phone number differs, and a dropped one is reported', () => {
  assert.ok(verdictsOnly('Call +33 4 72 00 11 22 (9:00-17:00).', 'Appelez le +33 4 72 00 11 23 (de 9 h à 17 h).', 'fr').includes('DIFFERS'));
  assert.ok(verdictsOnly('Call 900 123 456 (toll-free) now.', 'Llame al 900 123 457 (gratuito) ahora.', 'es').includes('DIFFERS'));
  assertNoAgreeOnChange('Call +33 4 72 00 11 22 (9:00-17:00).', 'Appelez-nous (de 9 h à 17 h).', 'fr');
});

// ---------- 5. Versions ----------

test('class 5: version strings agree across the words for version and release', () => {
  assertAllAgree('Patch release 2.8.1 includes 14 fixes.', 'La version corrective 2.8.1 contient 14 correctifs.', 'fr');
  assertAllAgree('Upgrade to 5.3 takes 10 minutes.', 'La mise à niveau vers la version 5.3 prend 10 minutes.', 'fr');
  assertAllAgree('Release 5.3', 'Version 5.3', 'fr');
});

test('class 5: a different version differs, and a date is not a version', () => {
  assertNoAgreeOnChange('Patch release 2.8.1 includes 14 fixes.', 'La version corrective 2.8.2 contient 14 correctifs.', 'fr');
  assertNoAgreeOnChange('Upgrade to 5.3 takes 10 minutes.', 'La mise à niveau vers la version 5.4 prend 10 minutes.', 'fr');
  assertNoAgreeOnChange('Release 5.3', 'Version 5.4', 'fr');
  assertNoAgreeOnChange('Release on 12.01.2027.', 'Veröffentlichung am 13.01.2027.', 'de');
});

// ---------- 6. Currency and plain numbers against a number with a unit ----------

test('class 6: a bare $ against US-Dollar is at worst CANNOT TELL, other currencies flag', () => {
  assertSafe('A flat fee of $40 applies. Late fee: US$5.', 'Es fällt eine Pauschale von 40 US-Dollar an. Verzug: 5 US-Dollar.', 'de');
  assertSafe('Orders $5,000.01 to $50,000 need a transfer. Fee USD 10.', 'Aufträge von 5.000,01 bis 50.000 US-Dollar erfordern eine Überweisung. Gebühr 10 USD.', 'de');
  // Without a USD on the page the dollar may be any dollar.
  assertFlagged('A flat fee of $40 applies.', 'Es fällt eine Pauschale von 40 US-Dollar an.', 'de');
  assertNoAgreeOnChange('A flat fee of $40 applies.', 'Es fällt eine Pauschale von 50 US-Dollar an.', 'de');
  assertNoAgreeOnChange('A flat fee of $40 applies.', 'Es fällt eine Pauschale von 40 Euro an.', 'de');
  assertNoAgreeOnChange('A flat fee of $40 applies.', 'Es fällt eine Pauschale von 40 kanadischen Dollar an.', 'de');
});

test('class 6: a number with the unit a few words later is at worst CANNOT TELL, a different unit flags', () => {
  assertSafe('Up to 5 unused days may be carried over.', 'Se pueden trasladar hasta 5 días no disfrutados.', 'es');
  assertSafe('All staff receive 30 days of leave.', 'Alle Beschäftigten haben Anspruch auf 30 bezahlte Urlaubstage.', 'de');
  assertSafe('The first 8 weeks pay 100%.', 'Las primeras 8 semanas pagan el 100 %.', 'es');
  assertSafe('Pay for the first 8 weeks is 100%.', 'Pendant les 8 premières semaines, 100 % du salaire.', 'fr');
  assertNoAgreeOnChange('Up to 5 unused days may be carried over.', 'Se pueden trasladar hasta 5 meses no disfrutados.', 'es');
  assertNoAgreeOnChange('Up to 5 unused days may be carried over.', 'Se pueden trasladar hasta 6 días no disfrutados.', 'es');
  assertNoAgreeOnChange('Up to 5 items may be carried over.', 'Se pueden trasladar hasta 5 días.', 'es');
});

// ---------- 7. A code repeated in the heading ----------

test('class 7: a code in a body line is not missing when the translated heading has it', () => {
  const source = '# Phone HD-440 overview\nA wireless headset, model HD-440.\n| Battery | 40 hours |';
  const target = '# Telefon HD-440 im Überblick\nEin kabelloses Headset.\n| Akku | 40 Stunden |';
  assertAllAgree(source, target, 'de');
});

test('class 7: a code that is nowhere in the translation or a different code still flags', () => {
  const source = '# Phone overview\nA wireless headset, model HD-440.\n| Battery | 40 hours |';
  const target = '# Telefon im Überblick\nEin kabelloses Headset.\n| Akku | 40 Stunden |';
  assertNoAgreeOnChange(source, target, 'de');
  const other = '# Telefon HD-441 im Überblick\nEin kabelloses Headset.\n| Akku | 40 Stunden |';
  assertNoAgreeOnChange('# Phone HD-440 overview\nA wireless headset, model HD-440.\n| Battery | 40 hours |', other, 'de');
});

// ---------- extraction details ----------

test('a bare dotted version is a code, a date or a thousands group is not', () => {
  assert.deepEqual(ex('fr', 'La version corrective 2.8.1 contient 14 correctifs.'), ['code:v2.8.1=2.8.1', 'number:14=14']);
  assert.deepEqual(ex('de', 'Am 12.01.2027 erscheint 6.0.8.'), ['date:2027-01-12=12.01.2027', 'code:v6.0.8=6.0.8']);
  assert.deepEqual(ex('de', 'Es kostet 1.000.000 Euro.'), ['money:1000000/EUR=1.000.000 Euro']);
  assert.ok(!ex('de', 'Am 1.12.24 war es so.').some((x) => x.startsWith('code:')));
});

test('24/7 is 24 hours and 7 days, but a date after a date word stays two numbers', () => {
  assert.deepEqual(ex('en', 'Open 24/7.'), ['duration:1440/minute=24', 'duration:7/day=7']);
  assert.deepEqual(ex('en', 'Open on 24/7.'), ['number:24=24', 'number:7=7']);
  assert.deepEqual(ex('fr', 'Ouvert 24 h/24 et 7 j/7.'), ['duration:1440/minute=24 h/24', 'duration:7/day=7 j/7']);
});

test('a clock phrase and its figures are one fact', () => {
  assert.deepEqual(ex('de', 'Rund um die Uhr (24/7) erreichbar.'), ['duration:1440/minute=24', 'duration:7/day=7']);
  assert.deepEqual(ex('en', 'Open around the clock.'), ['duration:1440/minute=around the clock']);
});

test('a phone number with a bracket after it is still one fact', () => {
  assert.deepEqual(ex('fr', 'Appelez le +33 4 72 00 11 22 (de 9 h à 17 h).'), ['code:+33472001122=+33 4 72 00 11 22', 'time:09:00=9 h', 'time:17:00=17 h']);
  assert.deepEqual(ex('en', 'Call +33 4 72 00 11 22 (9:00-17:00).'), ['code:+33472001122=+33 4 72 00 11 22', 'time:09:00=9:00', 'time:17:00=17:00']);
  assert.deepEqual(ex('es', 'Llame al 900 123 456 (gratuito).'), ['code:900123456=900 123 456']);
});

// ---------- the number one and positions ----------

test('a plain 1 against the article that may say one is at worst CANNOT TELL, and a changed count is flagged', () => {
  const ok = checkPair(page('Use 1 digit and 1 special character.'), page('Verwenden Sie eine Ziffer und ein Sonderzeichen.'), { lang: 'en' }, { lang: 'de' }).result.findings.map((x) => x.verdict);
  assert.ok(ok.every((x) => x === 'AGREES' || x === 'CANNOT TELL'), ok.join(','));
  assertNoAgreeOnChange('Use 1 digit and 1 special character.', 'Verwenden Sie eine Ziffer und zwei Sonderzeichen.', 'de');
  assertNoAgreeOnChange('Use 1 digit and 1 special character.', 'Verwenden Sie eine Ziffer und Sonderzeichen.', 'de');
  assertNoAgreeOnChange('Use 2 digits.', 'Verwenden Sie eine Ziffer.', 'de');
});

test('week 1 against the first week is at worst CANNOT TELL, another week flags', () => {
  assertSafe('Complete the training by the end of week 1.', 'Schließen Sie die Schulung bis Ende der ersten Woche ab.', 'de');
  assertNoAgreeOnChange('Complete the training by the end of week 1.', 'Schließen Sie die Schulung bis Ende der zweiten Woche ab.', 'de');
  assertNoAgreeOnChange('Complete the training by the end of week 1.', 'Schließen Sie die Schulung bis Ende des ersten Monats ab.', 'de');
});

test('a number is an age only when the line speaks of people, and a section number is no version', () => {
  assertNoAgreeOnChange('Over 25 users may log in.', 'Über 25 Jahre dürfen sich anmelden.', 'de');
  assertNoAgreeOnChange('Reports under 25 pages are free.', 'Berichte unter 25 Jahren sind kostenlos.', 'de');
  const heading = checkPair(page('# 2.8.1 Scope'), page('# 2.8.1 Geltungsbereich'), { lang: 'en' }, { lang: 'de' });
  assert.deepEqual(heading.sourceFacts.flat(), []);
});

// ---------- review blockers ----------

function assertFlagged(source: string, target: string, lang: Lang): void {
  const v = run(source, target, lang);
  assert.ok(v.length === 0 || v.some((x) => !x.startsWith('AGREES')), `all agree: ${v.join(' | ')}`);
  const { result } = checkPair(page(source), page(target), { lang: 'en' }, { lang });
  assert.ok(result.findings.some((f) => f.verdict !== 'AGREES'), `all agree: ${v.join(' | ')}`);
}

test('B1: a 1 is never paired with an article by luck', () => {
  assertFlagged('You get 1 free month.', 'Sie erhalten keinen kostenlosen Monat, aber einen Rabatt.', 'de');
  assertFlagged('Allow 1 retry per login.', 'Autoriser aucune nouvelle tentative pour une connexion.', 'fr');
  assertFlagged('Add 1 user to the team.', 'Fügen Sie ein paar Nutzer zum Team hinzu.', 'de');
  assertFlagged('Upload 1 file per folder.', 'Laden Sie Dateien in einen Ordner hoch.', 'de');
  assertFlagged('See section 1 for details.', 'Details finden Sie in einem Abschnitt unten.', 'de');
  assertFlagged('Enter 1 code in the field.', 'Geben Sie zwei Codes in einem Feld ein.', 'de');
  assert.ok(verdictsOnly('Enter 1 code in the field.', 'Geben Sie zwei Codes in einem Feld ein.', 'de').includes('DIFFERS'));
});

test('B2: homographs and leftovers never make an ordinal agree', () => {
  assertFlagged('Payment is due on the 8th.', 'Die Zahlung ist am neunten fällig. Bitte achten Sie darauf.', 'de');
  assertFlagged('The office is on the 4th floor.', 'La oficina está en la quinta planta, junto al cuarto de baño.', 'es');
  assertFlagged('Add a second approver on the 3rd floor.', 'Ajoutez un approbateur au 2e étage.', 'fr');
  assertFlagged('Payment is due on the 8th.', 'Die Zahlung ist am achten fällig. Bitte achten Sie darauf.', 'de');
});

test('B3: a dollar is US dollars only when the page says so', () => {
  assertFlagged('Fee of $40 CAD applies.', 'Gebühr von 40 US-Dollar.', 'de');
  assertFlagged('All prices are in Canadian dollars. Fee of $40 applies.', 'Alle Preise in kanadischen Dollar. Gebühr von 40 US-Dollar.', 'de');
  assertFlagged('Fee: $40. All prices in CAD.', 'Gebühr: 40 USD. Alle Preise in CAD.', 'de');
  assertFlagged('Prices in Mexico: $40 per night.', 'Preise in Mexiko: 40 US-Dollar pro Nacht.', 'de');
  assertFlagged('Prices in Mexico: $40 per night.', 'Precios en México: 40 dólares estadounidenses por noche.', 'es');
  assertSafe('Fee of US$40 applies. Late fee: $5.', 'Gebühr von 40 US-Dollar. Verspätungsgebühr: 5 US-Dollar.', 'de');
});

test('B4: a code is excused only by the nearest heading of the block', () => {
  assertFlagged('# Downloads\n| Windows | 5.3.1 |\n| macOS | 5.3.1 |', '# Downloads\n| Windows | 5.3.1 |\n| macOS | bald |', 'de');
  assertFlagged(
    '# Contact\n- Sales: +49 30 1234 5678\n- Support: +49 30 1234 5678',
    '# Kontakt\n- Vertrieb: +49 30 1234 5678\n- Support: per E-Mail',
    'de',
  );
  assertFlagged('# HD-440 manual\n## Safety\nNever open HD-440 while charging.', '# HD-440 Handbuch\n## Sicherheit\nÖffnen Sie das Gerät nie beim Laden.', 'de');
  assertFlagged('# Manual\nModel HD-440.\n# Other\nModel HD-441.', '# Handbuch\nModell HD-440.\n# Anderes\nModell.', 'de');
  assertFlagged('# Phone\nHD-440 is the model.', '# Telefon HD-440\nDas ist das Modell.\n- Zusatz HD-441', 'de');
});

test('B5: around the clock is dropped only next to an explicit 24 hours', () => {
  assertFlagged('Support around the clock. Replies within 24 hours.', 'Support rund um die Uhr. Antworten erfolgen schnell.', 'de');
  assert.ok(verdictsOnly('Support around the clock. Replies within 24 hours.', 'Support rund um die Uhr. Antworten erfolgen innerhalb von 48 Stunden.', 'de').includes('DIFFERS'));
  assert.ok(!run('Support around the clock. Replies within 24 hours.', 'Support rund um die Uhr. Antworten erfolgen innerhalb von 48 Stunden.', 'de').some((x) => x.startsWith('EXTRA')));
  assertAllAgree('Staffed around the clock (24/7).', 'Rund um die Uhr (24/7) besetzt.', 'de');
});

test('B6: a unit a few words away and an age cue need a safe context', () => {
  assertFlagged('Book up to 2 tickets per day.', 'Buchen Sie bis zu 2 Tage im Voraus.', 'de');
  assertFlagged('Send 10 reminders per month.', 'Senden Sie 10 Monate lang Erinnerungen.', 'de');
  assertFlagged('Customers with over 25 orders get a discount.', 'Kunden über 25 Jahren erhalten einen Rabatt.', 'de');
  assertFlagged('Drivers with over 25 accidents pay more.', 'Fahrer mit über 25 Jahren zahlen mehr.', 'de');
  assertSafe('Drivers under 25 pay a surcharge.', 'Fahrer unter 25 Jahren zahlen einen Zuschlag.', 'de');
  assertSafe('Children (under 6) are free.', 'Kinder (unter 6 Jahren) sind frei.', 'de');
  assertSafe('Up to 5 unused days may be carried over.', 'Se pueden trasladar hasta 5 días no disfrutados.', 'es');
});

test('M1: a dotted number that is not a date is a version, never silently dropped', () => {
  assertFlagged('Requires 1.2.12 or later.', 'Erfordert 1.2.13 oder neuer.', 'de');
  assertAllAgree('Requires 1.2.12 or later.', 'Erfordert 1.2.12 oder neuer.', 'de');
});

test('M2: only h/24 and j/7 are the round-the-clock forms', () => {
  assertFlagged('Open 7 days a week.', 'Ouvert 7 j/30.', 'fr');
  assertFlagged('Open 24 hours.', 'Ouvert 24 h/12.', 'fr');
  assertFlagged('Open 7 days a week.', 'Ouvert 7 h/7.', 'fr');
  assertAllAgree('Open 7 days a week.', 'Ouvert 7 j/7.', 'fr');
});

test('M3: no word bridge while the other side still has a fact of that kind', () => {
  assertFlagged('The 2nd invoice is due.', 'Die zweite Mahnung ist fällig, nicht die 3. Rechnung.', 'de');
  assertFlagged('Step 1 covers the setup.', 'Schritt 2 behandelt eine Einrichtung.', 'de');
  assertFlagged('The 2nd invoice is due.', 'La seconde facture et la 3e facture sont dues.', 'fr');
});

// ---------- second review: bridges only ever say CANNOT TELL ----------

function agreeing(source: string, sLang: Lang, target: string, tLang: Lang): string[] {
  const { result } = checkPair(page(source), page(target), { lang: sLang }, { lang: tLang });
  return result.findings.filter((f) => f.verdict === 'AGREES').map((f) => `${f.source?.fact.quote ?? '-'} > ${f.target?.fact.quote ?? '-'}`);
}

/** No finding is DIFFERS, MISSING or EXTRA, none AGREES for a fact the bridge touched, and something is CANNOT TELL. */
function assertOnlyCannotTell(source: string, target: string, lang: Lang): void {
  const { result } = checkPair(page(source), page(target), { lang: 'en' }, { lang });
  const v = result.findings.map((f) => f.verdict);
  assert.ok(v.includes('CANNOT TELL'), `expected CANNOT TELL: ${run(source, target, lang).join(' | ')}`);
  assert.ok(v.every((x) => x === 'AGREES' || x === 'CANNOT TELL'), run(source, target, lang).join(' | '));
}

test('R1: an ordinal against a word is never AGREES', () => {
  const cases: [string, string, Lang][] = [
    ['Payment is due on the 3rd.', 'Die Zahlung ist fällig. Daten gehen nicht an Dritte.', 'de'],
    ['| Due | 3rd |', '| Fällig | an Dritte |', 'de'],
    ['Payment is due on the 1st.', 'Primero, inicie sesión. El pago vence pronto.', 'es'],
    ['- Due on the 1st', "- Lire d'abord le premier guide", 'fr'],
    ['The 4th room is free.', 'El cuarto doble es gratis.', 'es'],
    ['Wait for the 2nd approval.', 'Espere un segundo más para la aprobación.', 'es'],
    ['The 10th payment is waived.', 'Un dixième du paiement est annulé.', 'fr'],
    ['Due on the 2nd.', 'Fällig. (Die Zweite Liga spielt.)', 'de'],
    ['Invoices go out on the 2nd. Pay within the first week.', 'Rechnungen gehen in der zweiten Woche raus. Zahlen Sie in der ersten Woche.', 'de'],
  ];
  for (const [s, t, l] of cases) assert.deepEqual(agreeing(s, 'en', t, l).filter((x) => /^\d/.test(x)), [], `${s} / ${t}`);
  // A real match is CANNOT TELL, not AGREES.
  assertOnlyCannotTell('Meet your mentor in your 2nd week.', 'In der zweiten Woche lernen Sie Ihren Mentor kennen.', 'de');
  assertOnlyCannotTell('A 13th month is paid in December.', 'Un treizième mois est versé en décembre.', 'fr');
  assertOnlyCannotTell('The office is on the 3rd floor.', 'La oficina está en la tercera planta.', 'es');
});

test('R1: a capitalised German ordinal without a noun is no ordinal', () => {
  assert.deepEqual(ordinalWords('Daten gehen nicht an Dritte.', 'de'), []);
  assert.deepEqual(ordinalWords('Fällig. Die Zweite', 'de'), []);
  assert.equal(ordinalWords('in der zweiten Woche', 'de').length, 1);
});

test('R2: a dollar is never equal to USD, and a code after the amount names the dollar', () => {
  const none = (s: string, sl: Lang, t: string, tl: Lang) => assert.deepEqual(agreeing(s, sl, t, tl).filter((x) => /\$/.test(x.replace(/US\$/g, ''))), [], `${s} / ${t}`);
  none('Fee of $40 (CAD). Late fee US$5.', 'en', 'Gebühr von 40 US-Dollar. Verzug 5 US-Dollar.', 'de');
  none('Prices in Canada: $40. Shipping to the US: US$5.', 'en', 'Preise in Kanada: 40 US-Dollar. Versand in die USA: 5 US-Dollar.', 'de');
  none('Fee of $40 in Australian dollars. Card fee USD 2.', 'en', 'Frais de 40 dollars américains. Carte : 2 USD.', 'fr');
  none('Fee of 40 $ CAD. Late US$5.', 'en', 'Gebühr von 40 US-Dollar. Verzug 5 US-Dollar.', 'de');
  none('Die Gebühr beträgt 40 $ (CAD). Verzug 5 USD.', 'de', 'The fee is 40 US dollars. Late 5 USD.', 'en');
  assert.deepEqual(ex('en', 'Fee of $40 (CAD).'), ['money:40/CAD=$40 (CAD)']);
  assert.deepEqual(ex('en', 'Fee of 40 $ CAD.'), ['money:40/CAD=40 $ CAD']);
  assert.deepEqual(ex('en', 'Fee of $40 CAD.'), ['money:40/CAD=$40 CAD']);
  assert.equal(agreeing('A fee of US$40 applies.', 'en', 'Es gilt eine Gebühr von 40 US-Dollar.', 'de').length, 1);
});

test('R3: around the clock is dropped only next to a 24/7 form or a closing bracket', () => {
  assertFlagged('Support around the clock, 24 hours response time.', 'Support rund um die Uhr, schnelle Antwortzeit.', 'de');
  assertFlagged('Support round-the-clock (24 hours to reply).', 'Support rund um die Uhr (schnelle Antwort).', 'de');
  assertFlagged('Support around the clock - 24-hour reply.', 'Support rund um die Uhr - Antwort am selben Tag.', 'de');
  assertAllAgree('Support around the clock (24 hours).', 'Support rund um die Uhr (24 Stunden).', 'de');
  assertAllAgree('Staffed around the clock (24/7).', 'Rund um die Uhr (24/7) besetzt.', 'de');
});

test('R4: an age or a unit word a few words away is at best CANNOT TELL', () => {
  const none = (s: string, t: string, l: Lang) => assert.deepEqual(agreeing(s, 'en', t, l).filter((x) => /^\d/.test(x)), [], `${s} / ${t}`);
  none('Students from 12 countries take part.', 'Studierende ab 12 Jahren nehmen teil.', 'de');
  none('Children from 3 schools join.', 'Les enfants de 3 ans participent.', 'fr');
  none('Guests over 21 nights get a discount.', 'Los huéspedes mayores de 21 años tienen descuento.', 'es');
  none('Visitors over 18 floors up get a pass.', 'Besucher über 18 Jahren erhalten einen Pass.', 'de');
  none('Drivers under 25 cars pay more.', 'Fahrer unter 25 Jahren zahlen mehr.', 'de');
  none('Players from 10 to 12 teams.', 'Spieler von 10 bis 12 Jahren.', 'de');
  none('You can alter 5 fields per month.', 'Sie können 5 Jahre lang Felder ändern.', 'de');
  assertOnlyCannotTell('Drivers under 25 pay a surcharge.', 'Fahrer unter 25 Jahren zahlen einen Zuschlag.', 'de');
  assertOnlyCannotTell('Up to 5 unused days may be carried over.', 'Se pueden trasladar hasta 5 días no disfrutados.', 'es');
});

test('R5: two plain numbers that count different units do not agree', () => {
  assertFlagged('Up to 5 unused days carry over.', 'Bis zu 5 ungenutzte Wochen werden übertragen.', 'de');
  assert.ok(verdictsOnly('Up to 5 unused days carry over.', 'Bis zu 5 ungenutzte Wochen werden übertragen.', 'de').includes('DIFFERS'));
  assertAllAgree('Up to 5 unused days carry over.', 'Bis zu 5 ungenutzte Tage werden übertragen.', 'de');
});

test('R6: dix-septième is an ordinal, not the number ten', () => {
  assert.deepEqual(ex('fr', 'Payez le dix-septième jour.'), []);
  assert.deepEqual(ex('fr', 'le dix-huitième et le dix-neuvième'), []);
  assertOnlyCannotTell('Pay on the 17th day.', 'Payez le dix-septième jour.', 'fr');
});

test('R2: two different currencies differ, a bare dollar against a named dollar is CANNOT TELL', () => {
  assert.deepEqual(verdictsOnly('A fee of $200 applies.', 'Es gilt eine Gebühr von 200 €.', 'de'), ['DIFFERS']);
  assert.deepEqual(verdictsOnly('Fee of $40 (CAD).', 'Gebühr von 40 US-Dollar.', 'de'), ['DIFFERS']);
  assert.deepEqual(verdictsOnly('Fee of 40 € applies.', 'Es gilt eine Gebühr von 40 £.', 'de'), ['DIFFERS']);
  assert.deepEqual(verdictsOnly('A fee of $200 applies.', 'Es gilt eine Gebühr von 200 US-Dollar.', 'de'), ['CANNOT']);
  assert.deepEqual(verdictsOnly('A fee of $200 applies.', 'Es gilt eine Gebühr von 200 kanadischen Dollar.', 'de'), ['CANNOT']);
  assert.deepEqual(verdictsOnly('Fee ¥500.', 'Gebühr 500 JPY.', 'de'), ['CANNOT']);
  assert.deepEqual(verdictsOnly('Fee ¥500.', 'Gebühr 500 USD.', 'de'), ['DIFFERS']);
  assert.deepEqual(verdictsOnly('Fee 500 kr.', 'Gebühr 500 SEK.', 'de'), ['CANNOT']);
  assert.deepEqual(verdictsOnly('Fee 500 kr.', 'Gebühr 500 EUR.', 'de'), ['DIFFERS']);
  assert.deepEqual(verdictsOnly('Fee 40 €.', 'Gebühr 40 EUR.', 'de'), ['AGREES']);
});
