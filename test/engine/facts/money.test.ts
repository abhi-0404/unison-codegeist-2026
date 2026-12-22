import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Lang } from '../../../src/engine/types';
import { ex, type Row } from './helpers';

const NNBSP = '\u202f';
const NBSP = '\u00a0';

const CASES: Record<Lang, Row[]> = {
  en: [
    ['Budget $10k and €2m', ['money:10000/$=$10k', 'money:2000000/EUR=€2m']],
    ['a 10 k€ budget', ['money:10000/EUR=10 k€']],
    ['a 2m wall', ['number:2=2']],
    ['a 2 m wall', ['number:2=2']],
    ['a 5 MB file', ['number:5=5']],
    ['market $2T', ['money:2000000000000/$=$2T']],
    ['market $2 T', ['money:2000000000000/$=$2 T']],
    ['cost \u20ac2 m', ['money:2000000/EUR=\u20ac2 m']],
    ['cost US$ 10 k', ['money:10000/USD=US$ 10 k']],
    ['cost 10 k kr', ['money:10000/kr=10 k kr']],
    ['wait 15mn', ['duration:15/minute=15mn']],
    ['raised 2mn \u20ac', ['money:2000000/EUR=2mn \u20ac']],
    ['costs €1,250.50', ['money:1250.5/EUR=€1,250.50']],
    ['costs 1,250.50 EUR', ['money:1250.5/EUR=1,250.50 EUR']],
    ['costs EUR 1,250.50', ['money:1250.5/EUR=EUR 1,250.50']],
    ['costs 45 euros', ['money:45/EUR=45 euros']],
    ['costs £20', ['money:20/GBP=£20']],
    ['costs $50', ['money:50/$=$50']],
    ['costs 50 USD', ['money:50/USD=50 USD']],
    ['costs US$ 50', ['money:50/USD=US$ 50']],
    ['costs 5 dollars', ['money:5/$=5 dollars']],
    ['costs $2 million', ['money:2000000/$=$2 million']],
    ['costs $1.5M', ['money:1500000/$=$1.5M']],
    ['costs €5 to €10', ['money:5/EUR=€5', 'money:10/EUR=€10']],
    ['costs €5-10', ['money:5/EUR=€5', 'money:10/EUR=10']],
    ['costs 5-10 euros', ['money:5/EUR=5', 'money:10/EUR=10 euros']],
    ['a rate of 2.5%', ['percent:2.5/%=2.5%']],
    ['a rate of 2.5 %', ['percent:2.5/%=2.5 %']],
    ['a rate of 10 percent', ['percent:10/%=10 percent']],
    ['a rate of 10 per cent', ['percent:10/%=10 per cent']],
    ['a rate of 5-10%', ['percent:5/%=5', 'percent:10/%=10%']],
    ['a rate of -5%', ['percent:-5/%=-5%']],
    ['free of charge, €0', ['money:0/EUR=€0']],
  ],
  de: [
    ['Budget 10 T€', ['money:10000/EUR=10 T€']],
    ['kostet 1.250,50 €', ['money:1250.5/EUR=1.250,50 €']],
    [`kostet 1.250,50${NBSP}€`, [`money:1250.5/EUR=1.250,50${NBSP}€`]],
    ['kostet €1.250,50', ['money:1250.5/EUR=€1.250,50']],
    ['kostet 1.250,50 EUR', ['money:1250.5/EUR=1.250,50 EUR']],
    ['kostet 45 Euro', ['money:45/EUR=45 Euro']],
    ['kostet 45 Euros', ['money:45/EUR=45 Euros']],
    ['kostet 20 Franken', ['money:20/CHF=20 Franken']],
    ['kostet 20 CHF', ['money:20/CHF=20 CHF']],
    ['kostet 50 $', ['money:50/$=50 $']],
    ['kostet $50', ['money:50/$=$50']],
    ['kostet 2 Mio. Euro', ['money:2000000/EUR=2 Mio. Euro']],
    ['kostet 2 Millionen €', ['money:2000000/EUR=2 Millionen €']],
    ['kostet 5 bis 10 €', ['money:5/EUR=5', 'money:10/EUR=10 €']],
    ['ein Satz von 2,5 %', ['percent:2.5/%=2,5 %']],
    ['ein Satz von 2,5%', ['percent:2.5/%=2,5%']],
    ['ein Satz von 10 Prozent', ['percent:10/%=10 Prozent']],
    ['ein Satz von zehn Prozent', ['percent:10/%=zehn Prozent']],
    ['kostenlos, 0 €', ['money:0/EUR=0 €']],
  ],
  fr: [
    ['Budget : 10 k€, 5 M€, 2 Md€', ['money:10000/EUR=10 k€', 'money:5000000/EUR=5 M€', 'money:2000000000/EUR=2 Md€']],
    ['5 M de personnes', ['number:5=5']],
    ['2 M \u20ac et 10 K \u20ac', ['money:2000000/EUR=2 M \u20ac', 'money:10000/EUR=10 K \u20ac']],
    ['attendez 15mn', ['duration:15/minute=15mn']],
    ['attendez 15 mn', ['duration:15/minute=15 mn']],
    ['une salle de 2 m', ['number:2=2']],
    ['coûte 1 250,50 €', ['money:1250.5/EUR=1 250,50 €']],
    [`coûte 1${NNBSP}250,50${NBSP}€`, [`money:1250.5/EUR=1${NNBSP}250,50${NBSP}€`]],
    ['coûte 1250,50 €', ['money:1250.5/EUR=1250,50 €']],
    ['coûte 1 250,50 euros', ['money:1250.5/EUR=1 250,50 euros']],
    ['coûte 45 EUR', ['money:45/EUR=45 EUR']],
    ['coûte 45 \u20ac HT', ['money:45/EUR=45 \u20ac']],
    ['coûte €45', ['money:45/EUR=€45']],
    ['coûte 20 francs suisses', ['money:20/CHF=20 francs suisses']],
    ['coûte 50 $', ['money:50/$=50 $']],
    ['coûte 50 dollars', ['money:50/$=50 dollars']],
    ['coûte 2 millions d\u2019euros', ['money:2000000/EUR=2 millions d\u2019euros']],
    ['coûte de 5 à 10 €', ['money:5/EUR=5', 'money:10/EUR=10 €']],
    ['un taux de 2,5 %', ['percent:2.5/%=2,5 %']],
    [`un taux de 2,5${NBSP}%`, [`percent:2.5/%=2,5${NBSP}%`]],
    ['un taux de 2,5%', ['percent:2.5/%=2,5%']],
    ['un taux de 10 pour cent', ['percent:10/%=10 pour cent']],
    ['un taux de dix pour cent', ['percent:10/%=dix pour cent']],
    ['gratuit, 0 €', ['money:0/EUR=0 €']],
  ],
  es: [
    ['cuesta 1.250,50 €', ['money:1250.5/EUR=1.250,50 €']],
    ['cuesta 1000 €', ['money:1000/EUR=1000 €']],
    ['cuesta 1000 euros', ['money:1000/EUR=1000 euros']],
    ['cuesta 1.000 euros', ['money:1000/EUR=1.000 euros']],
    ['cuesta 12 000 euros', ['money:12000/EUR=12 000 euros']],
    ['cuesta 45 EUR', ['money:45/EUR=45 EUR']],
    ['cuesta €45', ['money:45/EUR=€45']],
    ['cuesta 50 $', ['money:50/$=50 $']],
    ['cuesta 50 dólares', ['money:50/$=50 dólares']],
    ['cuesta dos mil euros', ['money:2000/EUR=dos mil euros']],
    ['cuesta 2 millones de euros', ['money:2000000/EUR=2 millones de euros']],
    ['cuesta de 5 a 10 €', ['money:5/EUR=5', 'money:10/EUR=10 €']],
    ['una tasa del 2,5 %', ['percent:2.5/%=2,5 %']],
    ['una tasa del 2,5%', ['percent:2.5/%=2,5%']],
    ['una tasa del 10 por ciento', ['percent:10/%=10 por ciento']],
    ['una tasa del diez por ciento', ['percent:10/%=diez por ciento']],
    ['gratis, 0 €', ['money:0/EUR=0 €']],
  ],
};

for (const lang of ['en', 'de', 'fr', 'es'] as const) {
  test(`money and percent ${lang}`, () => {
    const bad: string[] = [];
    for (const [text, expected] of CASES[lang]) {
      const got = ex(lang, text);
      if (JSON.stringify(got) !== JSON.stringify(expected)) {
        bad.push(`${JSON.stringify(text)}\n   expected ${JSON.stringify(expected)}\n   got      ${JSON.stringify(got)}`);
      }
    }
    assert.deepEqual(bad, []);
  });
}
