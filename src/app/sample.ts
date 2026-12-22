/**
 * Text of the sample handbook. It is plain page content: the findings on it come from the same
 * engine as for real pages. Planted problems, all on purpose:
 *  - English edit: 14 days became 30 days, German still says 14 Tage (cause: the English edit).
 *    French and Spanish are written after that edit, so they already say 30.
 *  - French hotel limit is 210 EUR, the other languages say 120 EUR.
 *  - Spanish says calendar days where English says working days (the engine cannot tell).
 *  - French leaves out the limit of 5 carry-over days.
 * Everything else agrees, including 1,250.50 against 1.250,50 and two weeks against 14 days.
 */
import type { AdfNode, Lang } from '../engine/types';

export const SAMPLE_SUFFIX = '(Unison sample)';

type Row = string[];

function text(value: string): AdfNode {
  return { type: 'text', text: value };
}
function p(value: string): AdfNode {
  return { type: 'paragraph', content: [text(value)] };
}
function h(level: number, value: string): AdfNode {
  return { type: 'heading', attrs: { level }, content: [text(value)] };
}
function table(rows: Row[]): AdfNode {
  return {
    type: 'table',
    attrs: { isNumberColumnEnabled: false, layout: 'default' },
    content: rows.map((cells, r) => ({
      type: 'tableRow',
      content: cells.map((cell) => ({ type: r === 0 ? 'tableHeader' : 'tableCell', attrs: {}, content: [p(cell)] })),
    })),
  };
}
function doc(...content: AdfNode[]): AdfNode {
  return { type: 'doc', version: 1, content };
}

export interface SamplePage {
  lang: Lang;
  title: string;
  adf: AdfNode;
  /** True when the page is written after the English edit, so it already has the new values. */
  afterEdit: boolean;
}

export interface SampleContent {
  parent: { title: string; adf: AdfNode };
  /** English as first written. */
  english: SamplePage;
  /** English after the edit that makes it disagree with the German page. */
  englishEdited: AdfNode;
  translations: SamplePage[];
}

function english(appealDays: number): AdfNode {
  return doc(
    h(1, 'Employee handbook'),
    p('This handbook applies from 1 January 2026. Policy reference: HR-204.'),
    h(2, 'Paid leave'),
    p('Full-time employees receive 25 days of paid leave per year.'),
    p('Please submit your leave request at least two weeks in advance.'),
    p('Your manager will reply within 10 working days.'),
    h(2, 'Carrying leave over'),
    p('Unused leave can be carried into the next year, up to 5 days. Carried-over leave expires on 31 March 2027.'),
    h(2, 'Travel expenses'),
    table([
      ['Item', 'Limit'],
      ['Hotel per night', '€120'],
      ['Meals per day', '€45'],
      ['Annual training budget', '€1,250.50'],
    ]),
    p('Claims submitted late are reduced by 2.5%.'),
    h(2, 'Appeals'),
    p(`You have ${appealDays} days to appeal a decision.`),
    p('Write to appeals@example.com. The office is open from 9:00 to 17:30.'),
    p('Appeals form: https://example.com/forms/appeal'),
  );
}

const german = doc(
  h(1, 'Mitarbeiterhandbuch'),
  p('Dieses Handbuch gilt ab dem 1. Januar 2026. Richtlinie: HR-204.'),
  h(2, 'Bezahlter Urlaub'),
  p('Vollzeitbeschäftigte erhalten 25 Tage bezahlten Urlaub pro Jahr.'),
  p('Bitte reichen Sie Ihren Urlaubsantrag mindestens zwei Wochen im Voraus ein.'),
  p('Ihre Führungskraft antwortet innerhalb von 10 Arbeitstagen.'),
  h(2, 'Urlaub übertragen'),
  p('Nicht genommener Urlaub kann bis zu 5 Tage ins nächste Jahr übertragen werden. Übertragener Urlaub verfällt am 31. März 2027.'),
  h(2, 'Reisekosten'),
  table([
    ['Posten', 'Obergrenze'],
    ['Hotel pro Nacht', '120 €'],
    ['Verpflegung pro Tag', '45 €'],
    ['Jährliches Weiterbildungsbudget', '1.250,50 €'],
  ]),
  p('Verspätet eingereichte Abrechnungen werden um 2,5 % gekürzt.'),
  h(2, 'Einsprüche'),
  p('Sie haben 14 Tage Zeit, um gegen eine Entscheidung Einspruch einzulegen.'),
  p('Schreiben Sie an appeals@example.com. Das Büro ist von 9:00 bis 17:30 Uhr geöffnet.'),
  p('Formular für Einsprüche: https://example.com/forms/appeal'),
);

function french(days: number): AdfNode {
  return doc(
    h(1, 'Guide du collaborateur'),
    p("Ce guide s'applique à partir du 1er janvier 2026. Référence de la politique : HR-204."),
    h(2, 'Congés payés'),
    p('Les salariés à temps plein bénéficient de 25 jours de congés payés par an.'),
    p("Merci de déposer votre demande de congé au moins 14 jours à l'avance."),
    p('Votre responsable vous répondra sous 10 jours ouvrables.'),
    h(2, 'Report des congés'),
    p("Les congés non pris peuvent être reportés sur l'année suivante. Les congés reportés expirent le 31 mars 2027."),
    h(2, 'Frais de déplacement'),
    table([
      ['Poste', 'Plafond'],
      ['Hôtel par nuit', '210 €'],
      ['Repas par jour', '45 €'],
      ['Budget annuel de formation', '1 250,50 €'],
    ]),
    p('Les demandes transmises en retard sont réduites de 2,5 %.'),
    h(2, 'Recours'),
    p(`Vous disposez de ${days} jours pour contester une décision.`),
    p('Écrivez à appeals@example.com. Le bureau est ouvert de 9 h 00 à 17 h 30.'),
    p('Formulaire de recours : https://example.com/forms/appeal'),
  );
}

function spanish(days: number): AdfNode {
  return doc(
    h(1, 'Manual del empleado'),
    p('Este manual se aplica desde el 1 de enero de 2026. Referencia de la política: HR-204.'),
    h(2, 'Vacaciones retribuidas'),
    p('Los empleados a tiempo completo tienen 25 días de vacaciones retribuidas al año.'),
    p('Presente su solicitud de vacaciones con al menos dos semanas de antelación.'),
    p('Su responsable responderá en un plazo de 10 días naturales.'),
    h(2, 'Traspaso de vacaciones'),
    p('Las vacaciones no disfrutadas pueden trasladarse al año siguiente, hasta un máximo de 5 días. Las vacaciones trasladadas caducan el 31 de marzo de 2027.'),
    h(2, 'Gastos de viaje'),
    table([
      ['Concepto', 'Límite'],
      ['Hotel por noche', '120 €'],
      ['Comidas por día', '45 €'],
      ['Presupuesto anual de formación', '1.250,50 €'],
    ]),
    p('Las solicitudes enviadas con retraso se reducen un 2,5 %.'),
    h(2, 'Recursos'),
    p(`Dispone de ${days} días para recurrir una decisión.`),
    p('Escriba a appeals@example.com. La oficina está abierta de 9:00 a 17:30.'),
    p('Formulario de recurso: https://example.com/forms/appeal'),
  );
}

export function sampleContent(): SampleContent {
  return {
    parent: {
      title: `Unison sample pages ${SAMPLE_SUFFIX}`,
      adf: doc(
        p('These pages were created by Unison as sample data. They show how Unison finds facts that disagree between language versions.'),
        p('Use Remove sample in Unison to delete them.'),
      ),
    },
    english: { lang: 'en', title: `Employee handbook ${SAMPLE_SUFFIX}`, adf: english(14), afterEdit: false },
    englishEdited: english(30),
    translations: [
      { lang: 'de', title: `Mitarbeiterhandbuch ${SAMPLE_SUFFIX}`, adf: german, afterEdit: false },
      { lang: 'fr', title: `Guide du collaborateur ${SAMPLE_SUFFIX}`, adf: french(30), afterEdit: true },
      { lang: 'es', title: `Manual del empleado ${SAMPLE_SUFFIX}`, adf: spanish(30), afterEdit: true },
    ],
  };
}
