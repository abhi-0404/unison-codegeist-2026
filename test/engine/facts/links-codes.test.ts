import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Lang, TextSpan } from '../../../src/engine/types';
import { extractFacts } from '../../../src/engine/facts/index';
import { block, ex, loc, show, type Row } from './helpers';

const CODES: Record<Lang, Row[]> = {
  en: [
    ['Reference HR-204 applies', ['code:HR-204=HR-204']],
    ['See ISO 27001 for details', ['code:ISO 27001=ISO 27001']],
    ['Use Form 12B today', ['code:FORM 12B=Form 12B']],
    ['Release v2.3.1 is out', ['code:v2.3.1=v2.3.1']],
    ['See section 4.2 first', ['number:4.2=4.2']],
    ['See \u00a7 5 first', ['code:\u00a75=\u00a7 5']],
    ['COVID-19 rules apply', ['code:COVID-19=COVID-19']],
    ['Call +1 555 010 9999 now', ['code:+15550109999=+1 555 010 9999']],
    ['A 30-day trial', ['duration:30/day=30-day']],
    ['Mail help@example.com now', ['email:help@example.com=help@example.com']],
    ['Mail Help@Example.COM now', ['email:help@example.com=Help@Example.COM']],
    ['Visit https://Example.com/Guide/ now', ['url:https://example.com/Guide=https://Example.com/Guide/']],
    ['Visit https://example.com/a?b=1#top now', ['url:https://example.com/a?b=1#top=https://example.com/a?b=1#top']],
    ['Visit www.example.com now', ['url:www.example.com=www.example.com']],
  ],
  de: [
    ['Referenz HR-204 gilt', ['code:HR-204=HR-204']],
    ['Siehe ISO 27001 hier', ['code:ISO 27001=ISO 27001']],
    ['Formular 12B nutzen', ['code:FORM 12B=Formular 12B']],
    ['Version v2.3.1 ist da', ['code:v2.3.1=v2.3.1']],
    ['Siehe \u00a7 5 hier', ['code:\u00a75=\u00a7 5']],
    ['Siehe Abschnitt 4.2 zuerst', ['number:4.2=4.2']],
    ['Rufen Sie +49 30 123456 an', ['code:+4930123456=+49 30 123456']],
    ['Schreiben Sie an hilfe@example.de', ['email:hilfe@example.de=hilfe@example.de']],
  ],
  fr: [
    ['Référence HR-204 applicable', ['code:HR-204=HR-204']],
    ['Voir ISO 27001 ici', ['code:ISO 27001=ISO 27001']],
    ['Formulaire 12B requis', ['code:FORM 12B=Formulaire 12B']],
    ['Version v2.3.1 disponible', ['code:v2.3.1=v2.3.1']],
    ['Voir l\u2019article 5 ici', ['number:5=5']],
    ['Appelez le +33 1 23 45 67 89', ['code:+33123456789=+33 1 23 45 67 89']],
    ['Écrivez à aide@example.fr', ['email:aide@example.fr=aide@example.fr']],
  ],
  es: [
    ['Referencia HR-204 aplicable', ['code:HR-204=HR-204']],
    ['Ver ISO 27001 aquí', ['code:ISO 27001=ISO 27001']],
    ['Formulario 12B requerido', ['code:FORM 12B=Formulario 12B']],
    ['Versión v2.3.1 disponible', ['code:v2.3.1=v2.3.1']],
    ['Llame al +34 912 345 678', ['code:+34912345678=+34 912 345 678']],
    ['Escriba a ayuda@example.es', ['email:ayuda@example.es=ayuda@example.es']],
  ],
};

for (const lang of ['en', 'de', 'fr', 'es'] as const) {
  test(`codes, emails and plain links ${lang}`, () => {
    const bad: string[] = [];
    for (const [text, expected] of CODES[lang]) {
      const got = ex(lang, text);
      if (JSON.stringify(got) !== JSON.stringify(expected)) {
        bad.push(`${JSON.stringify(text)}\n   expected ${JSON.stringify(expected)}\n   got      ${JSON.stringify(got)}`);
      }
    }
    assert.deepEqual(bad, []);
  });
}

function linked(text: string, linkText: string, href: string) {
  const start = text.indexOf(linkText);
  const span: TextSpan = { start, end: start + linkText.length, path: [0, 0], kind: 'text', href };
  return block(text, 'paragraph', [span]);
}

test('a link mark gives a url fact with the linked text as quote', () => {
  const b = linked('Siehe das Formular hier.', 'Formular', 'HTTPS://Example.com:443/forms/Appeal/');
  const out = extractFacts(b, loc('de')).map(show);
  assert.deepEqual(out, ['url:https://example.com/forms/Appeal=Formular']);
});

test('a link text with a fact inside keeps both, sharing the range', () => {
  const b = linked('Read the 30 days policy now', '30 days policy', 'https://example.com/p');
  const out = extractFacts(b, loc('en'));
  assert.deepEqual(out.map(show), ['url:https://example.com/p=30 days policy', 'duration:30/day=30 days']);
  assert.ok(out.some((f) => f.type === 'url') && out.some((f) => f.type === 'duration'));
});

test('mailto links are email facts', () => {
  const b = linked('Mail us', 'Mail us', 'mailto:Help@Example.com?subject=x');
  assert.deepEqual(extractFacts(b, loc('en')).map(show), ['email:help@example.com=Mail us']);
});

test('language segments are kept in urls', () => {
  const en = extractFacts(linked('the guide', 'the guide', 'https://example.com/en/guide'), loc('en'));
  const de = extractFacts(linked('die Anleitung', 'die Anleitung', 'https://example.com/de/guide'), loc('de'));
  assert.equal(en[0]?.value, 'https://example.com/en/guide');
  assert.equal(de[0]?.value, 'https://example.com/de/guide');
});

test('date spans are ISO dates', () => {
  const text = '2026-04-03';
  const span: TextSpan = { start: 0, end: text.length, path: [0], kind: 'date' };
  const out = extractFacts(block(text, 'paragraph', [span]), loc('de'));
  assert.deepEqual(out.map(show), ['date:2026-04-03=2026-04-03']);
});

test('code blocks only give urls, emails and codes', () => {
  const text = 'retry 30 days; see https://example.com/x and HR-204 or a@b.co on 3 April 2026';
  const out = extractFacts(block(text, 'code'), loc('en')).map((f) => f.type).sort();
  assert.deepEqual(out, ['code', 'email', 'url']);
});

test('list numbers and section numbers are not facts', () => {
  assert.deepEqual(ex('en', '1. Do this within 5 days'), ['duration:5/day=5 days']);
  const h = extractFacts(block('3.2 Leave policy', 'heading'), loc('en'));
  assert.deepEqual(h, []);
  const h2 = extractFacts(block('3.2 Urlaub: 30 Tage', 'heading'), loc('de')).map(show);
  assert.deepEqual(h2, ['duration:30/day=30 Tage']);
});
