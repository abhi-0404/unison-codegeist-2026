import type { BenchPair } from '../types.ts';

export const DE_PAIRS: BenchPair[] = [
  // ---------- clean ----------
  {
    id: 'de-01',
    lang: 'de',
    domain: 'safety',
    tags: ['clean', 'prose', 'list', 'number-words', 'idiom'],
    source: `
# Fire safety in the warehouse
All staff must complete the fire drill once a year. The next drill is on 14 May 2027.
Assembly point B is behind Hall 3. Call the internal emergency number 4411 or the fire brigade on 112.
## Extinguishers
- Inspect each extinguisher every 6 months.
- Replace any extinguisher older than ten years.
- Report faults to safety@example.com.
## Evacuation
Leave the building within 4 minutes. Do not use lifts.
`,
    target: `
# Brandschutz im Lager
Alle Mitarbeitenden müssen einmal jährlich an der Räumungsübung teilnehmen. Die nächste Übung findet am 14. Mai 2027 statt.
Sammelplatz B liegt hinter Halle 3. Wählen Sie die interne Notrufnummer 4411 oder die Feuerwehr unter 112.
## Feuerlöscher
- Jeder Feuerlöscher wird alle 6 Monate geprüft.
- Geräte, die älter als zehn Jahre sind, werden ausgetauscht.
- Mängel melden Sie an safety@example.com.
## Räumung
Verlassen Sie das Gebäude innerhalb von 4 Minuten. Benutzen Sie keine Aufzüge.
`,
    expected: [],
    expectedAgrees: 7,
    note: 'Free translation, "once a year" against "einmal jährlich", number word against digits.',
  },
  {
    id: 'de-02',
    lang: 'de',
    domain: 'it',
    tags: ['clean', 'prose', 'list', 'number-words', 'clock', 'range'],
    source: `
# Password policy
Passwords must have at least twelve characters and be changed every 90 days.
After five failed attempts the account is locked for 15 minutes.
Support is available Monday to Friday, 8:00 am to 6:00 pm, at helpdesk@example.com.
## Multi-factor authentication
- Mandatory for all remote access from 1 March 2027.
- Backup codes (10 per user) are valid for 1 year.
- Hardware tokens cost €25 each.
`,
    target: `
# Passwortrichtlinie
Passwörter müssen mindestens zwölf Zeichen lang sein und alle 90 Tage geändert werden.
Nach fünf fehlgeschlagenen Versuchen wird das Konto für 15 Minuten gesperrt.
Der Support ist von Montag bis Freitag zwischen 8 und 18 Uhr unter helpdesk@example.com erreichbar.
## Mehrfaktor-Authentifizierung
- Für jeden Fernzugriff ab dem 1. März 2027 verpflichtend.
- Pro Person gibt es 10 Backup-Codes, die ein Jahr lang gültig sind.
- Hardware-Token kosten jeweils 25 €.
`,
    expected: [],
    expectedAgrees: 11,
    note: '12 hour clock against bare "8 und 18 Uhr". "1 year" against "ein Jahr" (number word ein).',
  },
  {
    id: 'de-03',
    lang: 'de',
    domain: 'finance',
    tags: ['clean', 'prose', 'table', 'locale-number', 'currency'],
    source: `
# Payment terms
Invoices are payable within 30 days of the invoice date.
A discount of 2% applies if payment is received within 10 days.
Late payments incur interest of 1.5% per month on the outstanding amount.
| Plan | Monthly fee |
| Basic | $1,200.00 |
| Plus | $2,450.75 |
| Enterprise | on request |
Bank details: IBAN DE89 3704 0044 0532 0130 00.
`,
    target: `
# Zahlungsbedingungen
Rechnungen sind innerhalb von 30 Tagen ab Rechnungsdatum zu begleichen.
Bei Zahlung innerhalb von 10 Tagen gewähren wir 2 % Skonto.
Bei Zahlungsverzug fallen Zinsen von 1,5 % pro Monat auf den offenen Betrag an.
| Tarif | Monatsgebühr |
| Basic | 1.200,00 $ |
| Plus | 2.450,75 $ |
| Enterprise | auf Anfrage |
Bankverbindung: IBAN DE89 3704 0044 0532 0130 00.
`,
    expected: [],
    expectedAgrees: 7,
    note: 'Dollar sign before the amount against after it, 1,200.00 against 1.200,00.',
  },
  {
    id: 'de-04',
    lang: 'de',
    domain: 'product-manual',
    tags: ['clean', 'prose', 'duration', 'url', 'weeks-days'],
    source: `
# Coffee machine Aroma 300
Fill the tank with at most 1.8 litres of water.
Descale every 3 months. Heating up takes about 40 seconds.
The machine switches itself off after 20 minutes.
## Warranty
The warranty lasts 2 years from the date of purchase. Claims must be filed within 14 days of discovering the defect.
Service line: +49 30 5550123, or visit https://example.com/service.
`,
    target: `
# Kaffeemaschine Aroma 300
Füllen Sie den Tank mit höchstens 1,8 Litern Wasser.
Entkalken Sie das Gerät alle 3 Monate. Das Aufheizen dauert etwa 40 Sekunden.
Nach 20 Minuten schaltet sich die Maschine automatisch ab.
## Garantie
Die Garantie gilt 2 Jahre ab Kaufdatum. Mängel sind innerhalb von zwei Wochen nach Entdeckung zu melden.
Service-Hotline: +49 30 5550123, oder besuchen Sie https://example.com/service.
`,
    expected: [],
    expectedAgrees: 8,
    note: '14 days against zwei Wochen agrees. Decimal 1.8 against 1,8.',
  },
  {
    id: 'de-05',
    lang: 'de',
    domain: 'travel',
    tags: ['clean', 'prose', 'list', 'clock', 'duration', 'code'],
    source: `
# Itinerary: Hamburg trip
Departure: 12 June 2027 at 6:45 am from Berlin Central Station.
Arrival in Hamburg at 9:10 am. Check-in at the hotel opens at 3:00 pm.
## Day 2
- Harbour tour at 10:30 am (duration 1 hour 30 minutes).
- Lunch at 1:00 pm, budget €18 per person.
- Return train at 7:20 pm.
Booking reference: TRV-88213.
`,
    target: `
# Reiseplan: Hamburg
Abfahrt am 12. Juni 2027 um 6:45 Uhr vom Berliner Hauptbahnhof.
Ankunft in Hamburg um 9:10 Uhr. Der Check-in im Hotel ist ab 15:00 Uhr möglich.
## Tag 2
- Hafenrundfahrt um 10:30 Uhr (Dauer: 1 Stunde 30 Minuten).
- Mittagessen um 13:00 Uhr, Budget 18 € pro Person.
- Rückfahrt mit dem Zug um 19:20 Uhr.
Buchungsnummer: TRV-88213.
`,
    expected: [],
    expectedAgrees: 10,
    note: '12 hour clock against 24 hour clock; compound duration.',
  },
  {
    id: 'de-06',
    lang: 'de',
    domain: 'legal',
    tags: ['clean', 'prose', 'reordered-clauses', 'number-words', 'code'],
    source: `
# Terms of service
These terms take effect on 1 July 2026 and replace all earlier versions.
You may cancel at any time with a notice period of thirty days to the end of the month.
Our liability is limited to €5,000 per claim. This does not apply in cases of intent or gross negligence.
## Data protection
We store your data for no longer than 24 months after the end of the contract.
Questions: privacy@example.com. Our register number is HRB 48213.
`,
    target: `
# Allgemeine Geschäftsbedingungen
Diese Bedingungen gelten ab dem 1. Juli 2026 und ersetzen alle früheren Fassungen.
Die Haftung ist auf 5.000 € je Schadensfall begrenzt; bei Vorsatz oder grober Fahrlässigkeit gilt diese Grenze nicht.
Sie können jederzeit kündigen. Die Kündigungsfrist beträgt dreißig Tage zum Monatsende.
## Datenschutz
Ihre Daten speichern wir höchstens 24 Monate nach Vertragsende.
Fragen richten Sie an privacy@example.com. Unsere Registernummer lautet HRB 48213.
`,
    expected: [],
    expectedAgrees: 6,
    note: 'Cancellation and liability sentences swapped inside one section.',
  },
  {
    id: 'de-07',
    lang: 'de',
    domain: 'school',
    tags: ['clean', 'prose', 'list', 'percent', 'date-no-year'],
    source: `
# Class 7b: term information
The school year ends on 24 June 2027. Reports are handed out at 11:00 am.
Homework should take no more than 45 minutes a day.
## Exams
- Maths test on 9 March, worth 30% of the grade.
- Two oral presentations count for 20% each.
- Pupils need at least 50% to pass.
Contact the class teacher at klasse7b@example.com.
`,
    target: `
# Klasse 7b: Informationen zum Halbjahr
Das Schuljahr endet am 24. Juni 2027. Die Zeugnisse werden um 11 Uhr ausgegeben.
Die Hausaufgaben sollten pro Tag höchstens 45 Minuten dauern.
## Prüfungen
- Die Mathematikarbeit am 9. März macht 30 % der Note aus.
- Zwei mündliche Referate zählen mit je 20 %.
- Zum Bestehen sind mindestens 50 % nötig.
Die Klassenlehrerin erreichen Sie unter klasse7b@example.com.
`,
    expected: [],
    expectedAgrees: 9,
    note: 'Date without year, "11:00 am" against "11 Uhr", class label 7b is a name, not a fact.',
  },
  {
    id: 'de-08',
    lang: 'de',
    domain: 'clinic',
    tags: ['clean', 'prose', 'hard', 'clock', 'locale-number', 'number-words'],
    source: `
# Patient information: Ibuprofen 400
Take one tablet up to three times a day, at least 6 hours apart. Do not exceed 1,200 mg per day.
Do not use for longer than 5 days without medical advice.
Store below 25 °C.
## Opening hours
The clinic is open Monday to Friday from 7:30 am to 4:00 pm. Appointments: 030 5550199.
`,
    target: `
# Patienteninformation: Ibuprofen 400
Nehmen Sie bis zu dreimal täglich eine Tablette ein, mit einem Abstand von mindestens 6 Stunden. Überschreiten Sie nicht 1.200 mg pro Tag.
Wenden Sie das Mittel ohne ärztlichen Rat nicht länger als 5 Tage an.
Bei Temperaturen unter 25 °C lagern.
## Sprechzeiten
Die Praxis ist montags bis freitags von halb acht bis 16:00 Uhr geöffnet. Terminvergabe: 030 5550199.
`,
    expected: [],
    expectedAgrees: 8,
    note: 'Hard: "halb acht" means 7:30. "dreimal" is a compound number word. A rule engine will likely miss both, which is a missed AGREES, not an error.',
  },

  // ---------- planted errors ----------
  {
    id: 'de-09',
    lang: 'de',
    domain: 'warehouse',
    tags: ['error', 'prose', 'list', 'time', 'number'],
    source: `
# Goods receipt
Deliveries are accepted Monday to Friday from 6:00 am to 2:00 pm.
Each pallet must not weigh more than 800 kg.
Check the delivery note against the order and report damage within 48 hours.
## Dock allocation
- Dock 1: chilled goods
- Dock 2: dry goods
- Dock 3: returns
Hazardous goods need a permit from safety@example.com.
`,
    target: `
# Wareneingang
Anlieferungen werden montags bis freitags von 6:00 bis 16:00 Uhr angenommen.
Eine Palette darf höchstens 600 kg wiegen.
Prüfen Sie den Lieferschein anhand der Bestellung und melden Sie Schäden innerhalb von 48 Stunden.
## Rampenzuteilung
- Rampe 1: Kühlware
- Rampe 2: Trockenware
- Rampe 3: Retouren
Gefahrgut benötigt eine Genehmigung von safety@example.com.
`,
    expected: [
      { verdict: 'DIFFERS', type: 'time', source: '2:00 pm', target: '16:00' },
      { verdict: 'DIFFERS', type: 'number', source: '800 kg', target: '600 kg' },
    ],
    note: 'Closing time 14:00 became 16:00, weight limit 800 became 600 kg.',
  },
  {
    id: 'de-10',
    lang: 'de',
    domain: 'finance',
    tags: ['error', 'table', 'prose', 'money', 'percent', 'transposed'],
    source: `
# Fee schedule
| Service | Fee |
| Account opening | €0 |
| Card replacement | €15.00 |
| Wire transfer abroad | €12.50 |
| Cash withdrawal at other banks | 1.9% |
Fees are charged on the last working day of each month.
Changes take effect after 60 days' notice.
`,
    target: `
# Gebührenübersicht
| Leistung | Entgelt |
| Kontoeröffnung | 0 € |
| Kartenersatz | 15,00 € |
| Auslandsüberweisung | 21,50 € |
| Bargeldabhebung bei Fremdbanken | 1,5 % |
Die Entgelte werden am letzten Arbeitstag eines jeden Monats berechnet.
Änderungen gelten nach 60 Tagen Vorankündigung.
`,
    expected: [
      { verdict: 'DIFFERS', type: 'money', source: '€12.50', target: '21,50 €' },
      { verdict: 'DIFFERS', type: 'percent', source: '1.9%', target: '1,5 %' },
    ],
    note: 'Digits 12.50 transposed to 21,50; percent changed in a table row.',
  },
  {
    id: 'de-11',
    lang: 'de',
    domain: 'events',
    tags: ['error', 'list', 'date', 'email'],
    source: `
# Conference "Open Data Day"
- Date: 18 September 2027, Leipzig
- Registration closes on 3 September 2027
- Early-bird ticket: €89 until 1 August 2027
- Questions: events@example.com
Doors open at 8:30 am. Talks start at 9:15 am.
Please register at https://example.com/odd/register.
`,
    target: `
# Konferenz „Open Data Day“
- Termin: 18. September 2027, Leipzig
- Anmeldeschluss ist der 13. September 2027
- Frühbucherticket: 89 € bis zum 1. August 2027
- Rückfragen: event@example.com
Einlass ab 8:30 Uhr. Die Vorträge beginnen um 9:15 Uhr.
Bitte melden Sie sich unter https://example.com/odd/register an.
`,
    expected: [
      { verdict: 'DIFFERS', type: 'date', source: '3 September 2027', target: '13. September 2027' },
      { verdict: 'DIFFERS', type: 'email', source: 'events@example.com', target: 'event@example.com' },
    ],
    note: 'Deadline 3 became 13 September; one letter missing from the address.',
  },
  {
    id: 'de-12',
    lang: 'de',
    domain: 'retail',
    tags: ['error', 'prose', 'missing', 'percent'],
    source: `
# Returns
You can return items within 30 days of delivery. Items must be unused and in the original packaging.
We refund the purchase price in full, but a restocking fee of 10% applies to opened electronics.
Refunds reach your account within 5 to 7 working days.
Return label: https://example.com/returns
Items bought as gifts can also be returned without the invoice.
`,
    target: `
# Rücksendungen
Sie können Artikel innerhalb von 30 Tagen nach Lieferung zurücksenden. Die Artikel müssen unbenutzt und originalverpackt sein.
Wir erstatten den Kaufpreis vollständig, bei geöffneten Elektronikartikeln wird jedoch eine Bearbeitungsgebühr fällig.
Die Erstattung erfolgt innerhalb von 5 bis 7 Arbeitstagen auf Ihr Konto.
Rücksendeetikett: https://example.com/returns
Als Geschenk gekaufte Artikel können auch ohne Rechnung zurückgegeben werden.
`,
    expected: [{ verdict: 'MISSING', type: 'percent', source: '10%' }],
    note: 'The translation says a fee applies but leaves out the 10%.',
  },
  {
    id: 'de-13',
    lang: 'de',
    domain: 'facility',
    tags: ['error', 'prose', 'extra', 'money'],
    source: `
# Visitor rules
Visitors must sign in at reception and wear a badge at all times.
Parking is free for the first 2 hours.
Photography is not permitted in the laboratory.
Visiting hours: 10:00 am to 4:00 pm.
Please keep the corridors clear at all times.
`,
    target: `
# Besucherregeln
Besucher melden sich am Empfang an und tragen jederzeit einen Ausweis.
Das Parken ist in den ersten 2 Stunden kostenlos, danach kostet jede weitere Stunde 3 €.
Fotografieren ist im Labor nicht gestattet.
Besuchszeiten: 10:00 bis 16:00 Uhr.
Bitte halten Sie die Flure stets frei.
`,
    expected: [{ verdict: 'EXTRA', type: 'money', target: '3 €' }],
    note: 'The translation adds a parking fee that the source does not have.',
  },
  {
    id: 'de-14',
    lang: 'de',
    domain: 'product-manual',
    tags: ['error', 'table', 'prose', 'duration', 'code'],
    source: `
# Bike light X20: specifications
| Property | Value |
| Brightness | 800 lumens |
| Battery life | 6 hours |
| Charging time | 3 hours |
| Weight | 120 g |
| Model code | BL-X20-N |
Charge with the supplied USB cable. Rated IP65 against dust and splashes.
`,
    target: `
# Fahrradlicht X20: Technische Daten
| Eigenschaft | Wert |
| Helligkeit | 800 Lumen |
| Akkulaufzeit | 6 Stunden |
| Ladezeit | 2 Stunden |
| Gewicht | 120 g |
| Modellnummer | BL-X20-M |
Laden Sie das Gerät mit dem mitgelieferten USB-Kabel auf. Schutzart IP65 gegen Staub und Spritzwasser.
`,
    expected: [
      { verdict: 'DIFFERS', type: 'duration', source: '3 hours', target: '2 Stunden' },
      { verdict: 'DIFFERS', type: 'code', source: 'BL-X20-N', target: 'BL-X20-M' },
    ],
    note: 'Charging time and the last letter of the model code differ.',
  },
  {
    id: 'de-15',
    lang: 'de',
    domain: 'hr',
    tags: ['error', 'prose', 'number-words', 'duration', 'date'],
    source: `
# Unpaid leave
Employees can take up to three months of unpaid leave after the first year of employment.
The request must be submitted at least eight weeks before the start.
The leave must begin by 31 December 2027.
Contact HR at hr@example.com.
Part-time staff are covered by the same rules.
`,
    target: `
# Unbezahlter Urlaub
Mitarbeitende können nach dem ersten Beschäftigungsjahr bis zu zwei Monate unbezahlten Urlaub nehmen.
Der Antrag muss mindestens acht Wochen vor Beginn gestellt werden.
Der Urlaub muss bis zum 31. Dezember 2028 angetreten werden.
Kontakt: hr@example.com.
Für Teilzeitkräfte gelten dieselben Regeln.
`,
    expected: [
      { verdict: 'DIFFERS', type: 'duration', source: 'three months', target: 'zwei Monate' },
      { verdict: 'DIFFERS', type: 'date', source: '31 December 2027', target: '31. Dezember 2028' },
    ],
    note: 'Errors written as number words and as a changed year.',
  },
  {
    id: 'de-16',
    lang: 'de',
    domain: 'retail',
    tags: ['error', 'list', 'hard', 'swapped', 'money'],
    source: `
# Shipping rates
- Standard (3 to 5 days): €4.90
- Express (1 to 2 days): €9.90
- Pickup point: free of charge
Orders over €50 ship free of charge.
Prices include VAT.
`,
    target: `
# Versandkosten
- Standard (3 bis 5 Tage): 9,90 €
- Express (1 bis 2 Tage): 4,90 €
- Abholstation: kostenlos
Ab einem Bestellwert von 50 € versenden wir versandkostenfrei.
Alle Preise verstehen sich inklusive Mehrwertsteuer.
`,
    expected: [
      { verdict: 'DIFFERS', type: 'money', source: '€4.90', target: '9,90 €' },
      { verdict: 'DIFFERS', type: 'money', source: '€9.90', target: '4,90 €' },
    ],
    note: 'Hard: the same two prices appear on both pages but on swapped list items. Plain digit matching sees no error.',
  },
  {
    id: 'de-17',
    lang: 'de',
    domain: 'events',
    tags: ['error', 'prose', 'hard', 'date', 'date-order'],
    source: `
# Summer party
The party takes place on 5 July 2027 from 6:00 pm until midnight in the garden of the main office.
Tickets are free for staff; guests pay €20.
Bring a salad or dessert. Register by 20 June 2027 at party@example.com.
Dress code: casual.
Parking is available behind the building.
`,
    target: `
# Sommerfest
Das Fest findet am 07.05.2027 ab 18:00 Uhr bis Mitternacht im Garten der Zentrale statt.
Mitarbeitende zahlen nichts, Gäste zahlen 20 €.
Bitte bringen Sie einen Salat oder Nachtisch mit. Anmeldung bis zum 20.06.2027 unter party@example.com.
Dresscode: leger.
Parkplätze befinden sich hinter dem Gebäude.
`,
    expected: [{ verdict: 'DIFFERS', type: 'date', source: '5 July 2027', target: '07.05.2027' }],
    note: 'Hard: day and month swapped, 7 May instead of 5 July. The digits 5, 7 and 2027 are all present.',
  },

  // ---------- traps ----------
  {
    id: 'de-18',
    lang: 'de',
    domain: 'sport',
    tags: ['trap', 'prose', 'locale-number', 'currency', 'duration'],
    source: `
# Stadium information
The stadium holds 42,500 spectators.
Parking: 1,200 spaces.
Gates open 90 minutes before kick-off.
Season ticket: €249.00 per year.
Of these, 1,000 seats are reserved for away fans.
`,
    target: `
# Stadioninformationen
Das Stadion fasst 42.500 Zuschauer.
Es stehen 1.200 Parkplätze zur Verfügung.
Die Tore öffnen 90 Minuten vor Spielbeginn.
Dauerkarte: 249,00 € pro Jahr.
Davon sind 1.000 Plätze für Gästefans reserviert.
`,
    expected: [],
    note: '1,000 against 1.000 in the correct locale. All agree.',
  },
  {
    id: 'de-19',
    lang: 'de',
    domain: 'events',
    tags: ['trap', 'prose', 'locale-number', 'wrong-locale', 'currency'],
    source: `
# Venue capacity
The hall seats 1,000 people in rows and 1,500 standing.
The hire fee is €1,250 per day for the whole hall.
Setup starts at 7:00 am.
Tables and chairs are provided by the venue.
Catering must be arranged separately.
`,
    target: `
# Raumkapazität
Die Halle bietet bei Reihenbestuhlung Platz für 1,000 Personen und im Stehen für 1.500.
Die Miete beträgt 1,250 € pro Tag für die gesamte Halle.
Der Aufbau beginnt um 7:00 Uhr.
Tische und Stühle werden vom Veranstaltungsort gestellt.
Das Catering ist separat zu organisieren.
`,
    expected: [
      { verdict: 'DIFFERS', type: 'number', source: '1,000', target: '1,000' },
      { verdict: 'DIFFERS', type: 'money', source: '€1,250', target: '1,250 €' },
    ],
    note: 'English separators in a German page: read as German they are 1.0 and 1.25. Labelled DIFFERS; CANNOT TELL is defensible.',
  },
  {
    id: 'de-20',
    lang: 'de',
    domain: 'saas',
    tags: ['trap', 'prose', 'duration', 'weeks-days', 'month-days', 'business-days'],
    source: `
# Subscription
The trial lasts 2 weeks. After that, the subscription renews every month.
Cancellation is possible up to 30 days before renewal.
Refunds are available within 1 month of purchase.
Support replies within 2 business days.
You can change your plan at any time in your account settings.
`,
    target: `
# Abonnement
Die Testphase dauert 14 Tage. Danach verlängert sich das Abo jeden Monat.
Eine Kündigung ist bis 30 Tage vor der Verlängerung möglich.
Rückerstattungen sind innerhalb von 30 Tagen nach dem Kauf möglich.
Der Support antwortet innerhalb von 2 Kalendertagen.
Sie können Ihren Tarif jederzeit in den Kontoeinstellungen ändern.
`,
    expected: [
      { verdict: 'CANNOT TELL', type: 'duration', source: '1 month', target: '30 Tagen' },
      { verdict: 'CANNOT TELL', type: 'duration', source: '2 business days', target: '2 Kalendertagen' },
    ],
    note: '2 weeks and 14 days agree. 1 month against 30 days and business against calendar days do not convert exactly.',
  },
  {
    id: 'de-21',
    lang: 'de',
    domain: 'product-recall',
    tags: ['trap', 'prose', 'list', 'date-order', 'code'],
    source: `
# Product recall
Affected devices were sold before 03/04/2026.
Please return them by 30 June 2026.
Replacement is free. Hotline 0800 5550100.
## Which devices
- Serial numbers starting with SN-4.
- Manufactured in batch 17.
`,
    target: `
# Produktrückruf
Betroffene Geräte wurden vor dem 03.04.2026 verkauft.
Bitte senden Sie sie bis zum 30. Juni 2026 zurück.
Der Ersatz ist kostenlos. Hotline 0800 5550100.
## Welche Geräte betroffen sind
- Seriennummern, die mit SN-4 beginnen.
- Hergestellt in Charge 17.
`,
    expected: [{ verdict: 'CANNOT TELL', type: 'date', source: '03/04/2026', target: '03.04.2026' }],
    note: 'The English slash date can be 3 April or 4 March. The German date is 3 April, so only the source is unclear.',
  },
  {
    id: 'de-22',
    lang: 'de',
    domain: 'hr',
    tags: ['trap', 'list', 'moved-section', 'reordered-list', 'date', 'clock'],
    source: `
# Onboarding checklist
## Week 1
- Collect your laptop from IT (room 2.14).
- Complete the safety briefing within 3 days.
- Meet your buddy on Monday at 10:00 am.
## Week 2
- Set up your benefits by 15 October 2026.
- Book your 30-minute check-in with your manager.
## Contact
Questions: onboarding@example.com
`,
    target: `
# Onboarding-Checkliste
## Kontakt
Fragen: onboarding@example.com
## Woche 2
- Buchen Sie Ihr 30-minütiges Gespräch mit Ihrer Führungskraft.
- Richten Sie Ihre Zusatzleistungen bis zum 15. Oktober 2026 ein.
## Woche 1
- Treffen Sie Ihre Patin oder Ihren Paten am Montag um 10:00 Uhr.
- Schließen Sie die Sicherheitsunterweisung innerhalb von 3 Tagen ab.
- Holen Sie Ihren Laptop bei der IT ab (Raum 2.14).
`,
    expected: [],
    note: 'Sections in reverse order and every list reordered. Room 2.14 is a label, not a decimal.',
  },
  {
    id: 'de-23',
    lang: 'de',
    domain: 'retail',
    tags: ['trap', 'prose', 'idiom', 'article', 'hard', 'weeks-days'],
    source: `
# Order status
Your order ships within a week. Delivery takes another 3 to 4 days.
If you want to change your order, call us on 0800 5550123 as soon as possible.
One of our advisers will help you. We are available from 8:00 am to 8:00 pm.
Customer number format: KD-123456.
Thank you for your patience.
`,
    target: `
# Bestellstatus
Ihre Bestellung wird innerhalb von acht Tagen versandt. Die Lieferung dauert weitere 3 bis 4 Tage.
Wenn Sie Ihre Bestellung ändern möchten, rufen Sie uns bitte schnellstmöglich unter 0800 5550123 an.
Einer unserer Berater hilft Ihnen gern. Wir sind von 8 bis 20 Uhr erreichbar.
Format der Kundennummer: KD-123456.
Vielen Dank für Ihre Geduld.
`,
    expected: [],
    note: '"acht Tage" is the idiom for one week, so it agrees with "a week". "Einer" is a pronoun here. Label is a judgment call.',
  },
  {
    id: 'de-24',
    lang: 'de',
    domain: 'leisure',
    tags: ['trap', 'prose', 'merged-paragraph', 'extra-section', 'money'],
    source: `
# Gym membership
Membership costs €29 per month. The sign-up fee is €19.
Members may bring a guest twice per month.
Opening hours: 6:00 am to 11:00 pm daily.
Towels are free of charge.
Please wipe down the equipment after use.
`,
    target: `
# Fitnessstudio-Mitgliedschaft
Die Mitgliedschaft kostet 29 € pro Monat. Die Anmeldegebühr beträgt 19 €. Mitglieder dürfen zweimal im Monat einen Gast mitbringen.
Öffnungszeiten: täglich von 6:00 bis 23:00 Uhr.
## Saunabereich
Der Zugang zum Saunabereich kostet 8 € pro Besuch.
Handtücher sind kostenlos.
Bitte wischen Sie die Geräte nach der Benutzung ab.
`,
    expected: [{ verdict: 'EXTRA', type: 'money', target: '8 €' }],
    note: 'Two source paragraphs merged into one; the translation also has an extra section with a new price.',
  },
];
