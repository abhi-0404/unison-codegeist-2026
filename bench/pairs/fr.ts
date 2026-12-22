import type { BenchPair } from '../types.ts';

// \u202f is the narrow no-break space and \u00a0 the no-break space, both used as French thousand separators.

export const FR_PAIRS: BenchPair[] = [
  // ---------- clean ----------
  {
    id: 'fr-01',
    lang: 'fr',
    domain: 'hotel',
    tags: ['clean', 'prose', 'list', 'clock', 'money', 'email'],
    source: `
# Hotel Belvédère: booking conditions
Check-in is from 3:00 pm; check-out is before 11:00 am.
Free cancellation until 7 days before arrival. After that, the first night is charged.
A tourist tax of €1.65 per person per night is added.
## Breakfast
- Served daily from 7:00 am to 10:30 am.
- Price: €14 per adult, free for children under 6.
Reservations: reservations@example.com or +33 1 55 50 01 23.
`,
    target: `
# Hôtel Belvédère : conditions de réservation
L'arrivée est possible à partir de 15 h 00 et le départ doit avoir lieu avant 11 h 00.
L'annulation est gratuite jusqu'à 7 jours avant l'arrivée ; ensuite, la première nuit est facturée.
Une taxe de séjour de 1,65 € par personne et par nuit s'ajoute au prix.
## Petit-déjeuner
- Servi tous les jours de 7 h 00 à 10 h 30.
- Tarif : 14 € par adulte, gratuit pour les enfants de moins de 6 ans.
Réservations : reservations@example.com ou +33 1 55 50 01 23.
`,
    expected: [],
    expectedAgrees: 10,
    note: 'French clock "15 h 00", currency after the amount, space before colon.',
  },
  {
    id: 'fr-02',
    lang: 'fr',
    domain: 'it',
    tags: ['clean', 'prose', 'list', 'number-words', 'url', 'clock'],
    source: `
# Backup policy
Full backups run every Sunday at 2:00 am and are kept for thirty days.
Daily incremental backups are kept for seven days.
Restoring a file normally takes under 15 minutes. For a full server, allow up to 4 hours.
## Responsibilities
- The IT team checks the backup logs each morning.
- Request a restore at https://example.com/it/restore.
- Escalations: it-ops@example.com
`,
    target: `
# Politique de sauvegarde
Les sauvegardes complètes ont lieu chaque dimanche à 2 h 00 et sont conservées trente jours.
Les sauvegardes incrémentielles quotidiennes sont conservées sept jours.
La restauration d'un fichier prend normalement moins de 15 minutes ; pour un serveur complet, prévoyez jusqu'à 4 heures.
## Responsabilités
- L'équipe informatique vérifie les journaux de sauvegarde chaque matin.
- Demandez une restauration sur https://example.com/it/restore.
- Escalades : it-ops@example.com
`,
    expected: [],
    expectedAgrees: 7,
    note: 'Number words trente and sept against thirty and seven.',
  },
  {
    id: 'fr-03',
    lang: 'fr',
    domain: 'real-estate',
    tags: ['clean', 'prose', 'locale-number', 'currency', 'nbsp', 'number-words'],
    source: `
# Rental agreement: apartment 4B
The monthly rent is €1,050.00, plus €120.00 in service charges.
The security deposit equals two months' rent (€2,100.00).
The lease starts on 1 September 2026 and runs for 36 months.
Rent is due by the 5th of each month.
## Notice
Tenants give three months' notice; landlords give six months'.
Agency: contact@example.com
`,
    target: `
# Contrat de location : appartement 4B
Le loyer mensuel s'élève à 1\u202f050,00 €, auquel s'ajoutent 120,00 € de charges.
Le dépôt de garantie correspond à deux mois de loyer (2\u202f100,00 €).
Le bail débute le 1er septembre 2026 et court pendant 36 mois.
Le loyer est payable avant le 5 de chaque mois.
## Préavis
Le locataire respecte un préavis de trois mois, le bailleur de six mois.
Agence : contact@example.com
`,
    expected: [],
    expectedAgrees: 10,
    note: 'Narrow no-break space as thousand separator, 1er for 1.',
  },
  {
    id: 'fr-04',
    lang: 'fr',
    domain: 'museum',
    tags: ['clean', 'prose', 'hard', 'duration', 'weeks-days', 'clock', 'range'],
    source: `
# Visiting the Marais Museum
Open Tuesday to Sunday, 10:00 am to 6:00 pm. Late opening on Thursdays until 9:00 pm.
Adult ticket: €12. Reduced rate: €8. Under-18s enter free.
Guided tours last 75 minutes and start at 11:00 am and 3:00 pm.
Groups of more than 15 people must book at least 2 weeks ahead.
Book online: https://example.com/musee/billets
`,
    target: `
# Visiter le musée du Marais
Ouvert du mardi au dimanche, de 10 h à 18 h, avec une nocturne le jeudi jusqu'à 21 h.
Billet plein tarif : 12 €. Tarif réduit : 8 €. Gratuit pour les moins de 18 ans.
Les visites guidées durent 1 h 15 et ont lieu à 11 h et à 15 h.
Les groupes de plus de 15 personnes doivent réserver au moins 14 jours à l'avance.
Réservation en ligne : https://example.com/musee/billets
`,
    expected: [],
    expectedAgrees: 12,
    note: 'Hard: 75 minutes is written "1 h 15", which looks like a clock time. 2 weeks against 14 days.',
  },
  {
    id: 'fr-05',
    lang: 'fr',
    domain: 'clinic',
    tags: ['clean', 'prose', 'hard', 'number-words', 'money', 'clock'],
    source: `
# Vaccination clinic
Appointments last 15 minutes. Arrive 10 minutes early.
Bring your health card and the vaccination booklet.
The flu vaccine costs €0 for people over 65 and €18.50 for everyone else.
A second dose is given after 4 weeks.
Clinic hours: Monday, Wednesday and Friday from 9:00 am to 12:30 pm.
Phone: 04 55 50 12 34
`,
    target: `
# Centre de vaccination
Les rendez-vous durent 15 minutes. Présentez-vous 10 minutes à l'avance.
Munissez-vous de votre carte Vitale et du carnet de vaccination.
Le vaccin contre la grippe est gratuit pour les plus de 65 ans ; les autres personnes paient 18,50 €.
Une seconde dose est administrée après quatre semaines.
Horaires : lundi, mercredi et vendredi, de 9 h à 12 h 30.
Téléphone : 04 55 50 12 34
`,
    expected: [],
    expectedAgrees: 9,
    note: 'Hard: "€0" against the word "gratuit". "Une" is an article. Phone number split into pairs of digits.',
  },
  {
    id: 'fr-06',
    lang: 'fr',
    domain: 'banking',
    tags: ['clean', 'prose', 'percent', 'currency', 'nbsp', 'code', 'ordinal'],
    source: `
# Savings account Livret Plus
The interest rate is 3.0% a year, paid on 31 December.
Minimum deposit: €10. Maximum balance: €22,950.
Withdrawals are free of charge, with a notice of 2 working days for amounts above €5,000.
The rate is reviewed every 6 months, on 1 February and 1 August.
Account code: LP-2026-A.
`,
    target: `
# Livret Plus
Le taux d'intérêt est de 3,0 % par an, versé le 31 décembre.
Dépôt minimum : 10 €. Plafond : 22\u202f950 €.
Les retraits sont gratuits ; pour un montant supérieur à 5\u202f000 €, un préavis de 2 jours ouvrés est demandé.
Le taux est révisé tous les 6 mois, le 1er février et le 1er août.
Code du produit : LP-2026-A.
`,
    expected: [],
    expectedAgrees: 10,
    note: 'Dates without year, "jours ouvrés" matches "working days".',
  },
  {
    id: 'fr-07',
    lang: 'fr',
    domain: 'travel',
    tags: ['clean', 'prose', 'list', 'money', 'article', 'duration'],
    source: `
# Baggage allowance
One cabin bag up to 10 kg and one personal item are included.
Checked bags up to 23 kg cost €30 online or €45 at the airport.
Check-in closes 45 minutes before departure; the gate closes 20 minutes before.
## Sports equipment
- Bicycles: €60 per flight
- Skis: €35 per flight
Lost luggage: baggage@example.com
`,
    target: `
# Franchise de bagages
Un bagage cabine jusqu'à 10 kg et un article personnel sont inclus.
Les bagages en soute jusqu'à 23 kg coûtent 30 € en ligne ou 45 € à l'aéroport.
L'enregistrement ferme 45 minutes avant le départ et l'embarquement 20 minutes avant.
## Équipement sportif
- Vélos : 60 € par vol
- Skis : 35 € par vol
Bagages perdus : baggage@example.com
`,
    expected: [],
    expectedAgrees: 10,
    note: '"Un" is both the article and the number one.',
  },
  {
    id: 'fr-08',
    lang: 'fr',
    domain: 'school',
    tags: ['clean', 'prose', 'clock', 'noon', 'url', 'money'],
    source: `
# Canteen information
Lunch is served from 11:45 am to 1:30 pm. The price is €3.60 per meal.
Parents can top up their account by bank card or at the office, open from 8:00 am to noon.
A meal must be cancelled 48 hours in advance.
Menus are published every Friday at https://example.com/cantine.
Allergies must be reported to the school nurse.
`,
    target: `
# Informations sur la cantine
Le déjeuner est servi de 11 h 45 à 13 h 30 au prix de 3,60 € le repas.
Les parents peuvent alimenter leur compte par carte bancaire ou au secrétariat, ouvert de 8 h à midi.
Tout repas doit être annulé 48 heures à l'avance.
Les menus sont publiés chaque vendredi sur https://example.com/cantine.
Les allergies doivent être signalées à l'infirmière scolaire.
`,
    expected: [],
    expectedAgrees: 7,
    note: '"noon" against "midi".',
  },

  // ---------- planted errors ----------
  {
    id: 'fr-09',
    lang: 'fr',
    domain: 'health',
    tags: ['error', 'prose', 'duration', 'month-year'],
    source: `
# Dental care leaflet
Brush your teeth twice a day for 2 minutes.
Our toothpaste contains 1,450 ppm fluoride. Do not swallow.
Children under 6 should use no more than a pea-sized amount.
Check-ups are recommended every 6 months.
Free first visit for children: call 04 55 50 98 76.
`,
    target: `
# Dépliant de soins dentaires
Brossez-vous les dents deux fois par jour pendant 3 minutes.
Notre dentifrice contient 1 450 ppm de fluor. Ne pas avaler.
Les enfants de moins de 6 ans utiliseront une quantité équivalente à un petit pois.
Un contrôle est recommandé tous les 12 mois.
Première visite gratuite pour les enfants : appelez le 04 55 50 98 76.
`,
    expected: [
      { verdict: 'DIFFERS', type: 'duration', source: '2 minutes', target: '3 minutes' },
      { verdict: 'DIFFERS', type: 'duration', source: '6 months', target: '12 mois' },
    ],
    note: 'Brushing time and check-up interval changed. 1,450 against 1 450 agrees.',
  },
  {
    id: 'fr-10',
    lang: 'fr',
    domain: 'retail',
    tags: ['error', 'table', 'prose', 'code', 'percent'],
    source: `
# Price list: printer cartridges
| Model | Code | Price |
| PrintPro 100 | CT-1001 | €24.90 |
| PrintPro 200 | CT-1002 | €39.90 |
| PrintPro 300 | CT-1003 | €54.90 |
All prices include VAT of 20%. Delivery is free above €60.
`,
    target: `
# Tarifs : cartouches d'imprimante
| Modèle | Référence | Prix |
| PrintPro 100 | CT-1001 | 24,90 € |
| PrintPro 200 | CT-1002 | 39,90 € |
| PrintPro 300 | CT-1006 | 54,90 € |
Tous les prix incluent la TVA à 10 %. Livraison offerte à partir de 60 €.
`,
    expected: [
      { verdict: 'DIFFERS', type: 'code', source: 'CT-1003', target: 'CT-1006' },
      { verdict: 'DIFFERS', type: 'percent', source: '20%', target: '10 %' },
    ],
    note: 'Wrong product code in the third table row, wrong VAT rate.',
  },
  {
    id: 'fr-11',
    lang: 'fr',
    domain: 'library',
    tags: ['error', 'prose', 'number', 'url'],
    source: `
# Library services
The library opens at 9:00 am on weekdays and 10:00 am on Saturdays.
You can borrow up to 8 books for 3 weeks. Renew online at https://example.com/library/renew.
Overdue items cost €0.20 per day.
Study rooms: book at least 1 day ahead.
Silence is required in the reading room.
`,
    target: `
# Services de la bibliothèque
La bibliothèque ouvre à 9 h en semaine et à 10 h le samedi.
Vous pouvez emprunter jusqu'à 6 livres pour 3 semaines. Renouvelez en ligne sur https://example.org/library/renew.
Les retards sont facturés 0,20 € par jour.
Salles de travail : réservez au moins 1 jour à l'avance.
Le silence est de rigueur dans la salle de lecture.
`,
    expected: [
      { verdict: 'DIFFERS', type: 'number', source: '8 books', target: '6 livres' },
      { verdict: 'DIFFERS', type: 'url', source: 'https://example.com/library/renew', target: 'https://example.org/library/renew' },
    ],
    note: 'Book limit 8 became 6; the link points to example.org instead of example.com.',
  },
  {
    id: 'fr-12',
    lang: 'fr',
    domain: 'training',
    tags: ['error', 'list', 'missing', 'date'],
    source: `
# Training schedule
- Session 1: 12 October 2026, 9:00 am to 12:00 pm
- Session 2: 19 October 2026, 9:00 am to 12:00 pm
- Session 3: 26 October 2026, 9:00 am to 12:00 pm
Participants must attend at least two sessions. Certificates are sent by 30 November 2026.
Lunch is not provided.
`,
    target: `
# Calendrier de formation
- Séance 1 : 12 octobre 2026, de 9 h à 12 h
- Séance 2 : 19 octobre 2026, de 9 h à 12 h
- Séance 3 : de 9 h à 12 h
Les participants doivent suivre au moins deux séances. Les certificats sont envoyés avant le 30 novembre 2026.
Le déjeuner n'est pas fourni.
`,
    expected: [{ verdict: 'MISSING', type: 'date', source: '26 October 2026' }],
    note: 'The date of the third session is gone from the list.',
  },
  {
    id: 'fr-13',
    lang: 'fr',
    domain: 'marketing',
    tags: ['error', 'prose', 'extra', 'email'],
    source: `
# Newsletter preferences
You can unsubscribe at any time using the link in each email.
We send at most 4 emails a month.
Questions about your data: dpo@example.com.
Each message includes our postal address.
Your preferences are saved immediately.
`,
    target: `
# Préférences de la lettre d'information
Vous pouvez vous désabonner à tout moment grâce au lien présent dans chaque e-mail.
Nous envoyons au maximum 4 e-mails par mois. Pour toute question, écrivez à support@example.com.
Questions sur vos données : dpo@example.com.
Chaque message comporte notre adresse postale.
Vos préférences sont enregistrées immédiatement.
`,
    expected: [{ verdict: 'EXTRA', type: 'email', target: 'support@example.com' }],
    note: 'An extra contact address in the translation.',
  },
  {
    id: 'fr-14',
    lang: 'fr',
    domain: 'construction-safety',
    tags: ['error', 'prose', 'number'],
    source: `
# Site safety: working at height
Fall protection is required above 2 m.
Guardrails must be at least 1.0 m high, with a toe board of 15 cm.
Scaffolds must be inspected every 7 days and after storms.
Maximum load: 200 kg per square metre.
Inspector hotline: 0800 5550177.
`,
    target: `
# Sécurité sur chantier : travail en hauteur
Une protection antichute est obligatoire au-dessus de 3 m.
Les garde-corps doivent mesurer au moins 1,0 m de haut, avec une plinthe de 15 cm.
Les échafaudages sont contrôlés tous les 7 jours et après chaque tempête.
Charge maximale : 200 kg par mètre carré.
Ligne de l'inspection : 0800 5550177.
`,
    expected: [{ verdict: 'DIFFERS', type: 'number', source: '2 m', target: '3 m' }],
    note: 'Safety-critical height threshold 2 m became 3 m. Quote keeps the unit because it is not a fact type.',
  },
  {
    id: 'fr-15',
    lang: 'fr',
    domain: 'retail',
    tags: ['error', 'prose', 'duration', 'date', 'ordinal'],
    source: `
# Warranty registration
Register your product within 30 days of purchase to extend the warranty from 1 to 3 years.
This offer applies to products bought between 1 March 2026 and 28 February 2027.
Register at https://example.com/garantie/register.
Customer service: 9:00 am to 5:00 pm, Monday to Friday.
Keep your proof of purchase.
`,
    target: `
# Enregistrement de la garantie
Enregistrez votre produit dans les 30 jours suivant l'achat pour faire passer la garantie de 1 à 2 ans.
Cette offre s'applique aux produits achetés entre le 1er mars 2026 et le 28 février 2028.
Enregistrement : https://example.com/garantie/register.
Service client : de 9 h à 17 h, du lundi au vendredi.
Conservez votre preuve d'achat.
`,
    expected: [
      { verdict: 'DIFFERS', type: 'duration', source: '3 years', target: '2 ans' },
      { verdict: 'DIFFERS', type: 'date', source: '28 February 2027', target: '28 février 2028' },
    ],
    note: 'Extended warranty 3 years became 2; the end date year moved by one.',
  },
  {
    id: 'fr-16',
    lang: 'fr',
    domain: 'facility',
    tags: ['error', 'table', 'time', 'clock'],
    source: `
# Opening hours by site
| Site | Weekdays | Saturday |
| Lyon | 8:00 am to 6:00 pm | 9:00 am to 1:00 pm |
| Nantes | 9:00 am to 7:00 pm | 10:00 am to 2:00 pm |
Closed on public holidays.
Visitors must report to reception.
`,
    target: `
# Horaires par site
| Site | Semaine | Samedi |
| Lyon | 8 h à 18 h | 9 h à 13 h |
| Nantes | 9 h à 19 h | 10 h à 16 h |
Fermé les jours fériés.
Les visiteurs doivent se présenter à l'accueil.
`,
    expected: [{ verdict: 'DIFFERS', type: 'time', source: '2:00 pm', target: '16 h' }],
    note: 'One cell of a table: Saturday closing time in Nantes. Every other time agrees across 12 and 24 hour clocks.',
  },
  {
    id: 'fr-17',
    lang: 'fr',
    domain: 'retail',
    tags: ['error', 'prose', 'money', 'duration', 'url'],
    source: `
# Loyalty programme
Earn 1 point for every €2 spent.
Every 100 points are worth a €5 voucher.
Members get 15% off on their birthday month.
Points expire after 24 months. The programme started on 1 January 2025.
Join: https://example.com/fidelite
`,
    target: `
# Programme de fidélité
Gagnez 1 point pour chaque tranche de 2 € dépensés.
Chaque tranche de 100 points équivaut à un bon d'achat de 10 €.
Les membres bénéficient de 15 % de réduction le mois de leur anniversaire.
Les points expirent au bout de 18 mois. Le programme a débuté le 1er janvier 2025.
Adhésion : https://example.com/fidelite
`,
    expected: [
      { verdict: 'DIFFERS', type: 'money', source: '€5', target: '10 €' },
      { verdict: 'DIFFERS', type: 'duration', source: '24 months', target: '18 mois' },
    ],
    note: 'Voucher value and expiry changed. The unchanged 2 euro line is next to a changed 10 euro one.',
  },

  // ---------- traps ----------
  {
    id: 'fr-18',
    lang: 'fr',
    domain: 'culture',
    tags: ['trap', 'prose', 'locale-number', 'nbsp', 'currency', 'range'],
    source: `
# Concert hall
The main hall seats 1,250 people.
Tickets cost from €18.00 to €1,200.00 for the boxes.
The stage measures 12.5 m by 8 m.
Doors open 1 hour before the show.
Ticket office: tickets@example.com
`,
    target: `
# Salle de concert
La grande salle compte 1\u202f250 places assises.
Les billets coûtent de 18,00 € à 1\u202f200,00 € pour les loges.
La scène mesure 12,5 m sur 8 m.
Les portes ouvrent 1 heure avant le spectacle.
Billetterie : tickets@example.com
`,
    expected: [],
    note: '1,250 against 1 250 with a narrow no-break space, in the correct locale.',
  },
  {
    id: 'fr-19',
    lang: 'fr',
    domain: 'events',
    tags: ['trap', 'prose', 'locale-number', 'wrong-locale', 'currency'],
    source: `
# Festival figures
Last year the festival welcomed 3,000 visitors over 2 days.
Stalls: 120. Budget: €45,500.
Parking is free after 6:00 pm.
Bring comfortable shoes.
Dogs are not allowed on site.
`,
    target: `
# Chiffres du festival
L'an dernier, le festival a accueilli 3,000 visiteurs en 2 jours.
Stands : 120. Budget : 45,500 €.
Le stationnement est gratuit après 18 h.
Prévoyez des chaussures confortables.
Les chiens ne sont pas admis sur le site.
`,
    expected: [
      { verdict: 'DIFFERS', type: 'number', source: '3,000', target: '3,000' },
      { verdict: 'DIFFERS', type: 'money', source: '€45,500', target: '45,500 €' },
    ],
    note: 'English thousand commas on a French page read as decimals (3.0 and 45.5). Labelled DIFFERS; CANNOT TELL is defensible.',
  },
  {
    id: 'fr-20',
    lang: 'fr',
    domain: 'service',
    tags: ['trap', 'prose', 'idiom', 'weeks-days', 'duration'],
    source: `
# Repair service
We repair your device in two weeks. Repairs under warranty are free.
You will receive an estimate within 3 working days. Pick-up within 30 days or storage fees apply.
Status line: 0800 5550133. Open 9:00 am to 5:00 pm.
Please bring the original packaging if you still have it.
We do not back up the data on your device.
`,
    target: `
# Service de réparation
Nous réparons votre appareil sous quinze jours. Les réparations sous garantie sont gratuites.
Vous recevez un devis sous 3 jours ouvrés. Récupérez l'appareil dans un délai de 30 jours, faute de quoi des frais de garde s'appliquent.
Ligne de suivi : 0800 5550133. Ouvert de 9 h à 17 h.
Apportez l'emballage d'origine si vous l'avez encore.
Nous ne sauvegardons pas les données de l'appareil.
`,
    expected: [],
    note: '"quinze jours" is the idiom for two weeks, not 15 days. Label is a judgment call.',
  },
  {
    id: 'fr-21',
    lang: 'fr',
    domain: 'insurance',
    tags: ['trap', 'prose', 'idiom', 'month-days', 'code'],
    source: `
# Reimbursement
Your claim is processed within one week.
Payment follows within 1 month. Appeals must be filed within 30 days of our decision.
Send documents to claims@example.com, quoting reference CL-7731.
Incomplete files are returned to you.
Please keep copies of all documents.
`,
    target: `
# Remboursement
Votre demande est traitée sous huit jours.
Le paiement intervient dans un délai de 30 jours. Les recours doivent être déposés dans les 30 jours suivant notre décision.
Envoyez les documents à claims@example.com en indiquant la référence CL-7731.
Les dossiers incomplets vous sont renvoyés.
Conservez des copies de tous les documents.
`,
    expected: [{ verdict: 'CANNOT TELL', type: 'duration', source: '1 month', target: '30 jours' }],
    note: '"huit jours" is the idiom for one week and agrees. 1 month against 30 days cannot be told.',
  },
  {
    id: 'fr-22',
    lang: 'fr',
    domain: 'restaurant',
    tags: ['trap', 'prose', 'list', 'moved-section', 'article', 'currency'],
    source: `
# Restaurant booking terms
A table is held for 15 minutes after the booking time.
A deposit of €10 per person is requested for groups of 8 or more.
## Menu
- Set lunch: €16.50 (Monday to Friday)
- Tasting menu: €58 (wine pairing +€25)
## Allergies
Tell us about any allergy when you book: one dish can contain traces of nuts.
`,
    target: `
# Conditions de réservation
## Allergies
Signalez toute allergie lors de la réservation : un plat peut contenir des traces de fruits à coque.
## Menu
- Menu du midi : 16,50 € (du lundi au vendredi)
- Menu dégustation : 58 € (accord mets et vins : + 25 €)
## Réservation
Une table est conservée 15 minutes après l'heure réservée.
Un acompte de 10 € par personne est demandé pour les groupes de 8 personnes ou plus.
`,
    expected: [],
    note: 'Booking paragraph moved under a new heading at the end; "un" and "une" are articles; "one dish" against "un plat" is not a fact.',
  },
  {
    id: 'fr-23',
    lang: 'fr',
    domain: 'support',
    tags: ['trap', 'prose', 'localised-url', 'url', 'hard'],
    source: `
# Help centre
Find answers in our [help centre](https://example.com/en/help).
Read the [returns policy](https://example.com/en/returns) before sending items back.
Contact us at https://example.com/en/contact or by email at help@example.com.
Chat is available from 8:00 am to 10:00 pm.
Our team answers in English and French.
`,
    target: `
# Centre d'aide
Retrouvez les réponses dans notre [centre d'aide](https://example.com/fr/aide).
Lisez la [politique de retour](https://example.com/fr/retours) avant de renvoyer des articles.
Contactez-nous sur https://example.com/fr/contact ou par e-mail à help@example.com.
Le chat est disponible de 8 h à 22 h.
Notre équipe répond en anglais et en français.
`,
    expected: [],
    note: 'Localised URLs: /en/ against /fr/ with translated slugs. Intended, so no finding. Label is a judgment call; a CANNOT TELL would also be defensible.',
  },
  {
    id: 'fr-24',
    lang: 'fr',
    domain: 'logistics',
    tags: ['trap', 'prose', 'business-days', 'range', 'clock', 'money'],
    source: `
# Delivery times
Orders placed before 2:00 pm ship the same day.
Delivery takes 3 to 5 business days within France, 7 to 10 business days abroad.
Weekend delivery is available for €6.90 in major cities.
Tracking: https://example.com/suivi
Parcels are left with a neighbour if you are out.
`,
    target: `
# Délais de livraison
Les commandes passées avant 14 h sont expédiées le jour même.
La livraison prend de 3 à 5 jours calendaires en France et de 7 à 10 jours ouvrés à l'étranger.
La livraison le week-end est proposée pour 6,90 € dans les grandes villes.
Suivi : https://example.com/suivi
Si vous êtes absent, le colis est confié à un voisin.
`,
    expected: [
      { verdict: 'CANNOT TELL', type: 'duration', source: '3 to 5 business days', target: '3 à 5 jours calendaires' },
    ],
    note: 'Business days against calendar days for the first range; the second range agrees (ouvrés).',
  },
];
