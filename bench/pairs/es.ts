import type { BenchPair } from '../types.ts';

export const ES_PAIRS: BenchPair[] = [
  // ---------- clean ----------
  {
    id: 'es-01',
    lang: 'es',
    domain: 'safety',
    tags: ['clean', 'prose', 'list', 'duration', 'email', 'clock'],
    source: `
# Laboratory safety
Wear safety glasses and gloves at all times.
Never work alone after 6:00 pm.
The eyewash station must be tested every week; the fire blanket every 12 months.
## Emergencies
- Call 112 or the lab supervisor on extension 3320.
- Assembly point: car park C.
Spills over 500 ml must be reported to lab@example.com within 24 hours.
`,
    target: `
# Seguridad en el laboratorio
Use siempre gafas de seguridad y guantes.
No trabaje nunca solo después de las 18:00.
El lavaojos debe comprobarse cada semana y la manta ignífuga cada 12 meses.
## Emergencias
- Llame al 112 o al responsable del laboratorio en la extensión 3320.
- Punto de reunión: aparcamiento C.
Los derrames de más de 500 ml deben comunicarse a lab@example.com en un plazo de 24 horas.
`,
    expected: [],
    expectedAgrees: 7,
    note: 'Imperative forms, word order changed, 12 hour clock against 24 hour clock.',
  },
  {
    id: 'es-02',
    lang: 'es',
    domain: 'ecommerce',
    tags: ['clean', 'prose', 'idiom', 'range', 'currency', 'url'],
    source: `
# Online shop: delivery and payment
Orders over €50 ship free; otherwise shipping costs €4.95.
Delivery takes 2 to 4 working days. Once your order has shipped, you receive a tracking number.
Pay by card, bank transfer, or invoice (due within 14 days).
Gift cards are valid for 3 years.
Customer service: 9:00 am to 6:00 pm at https://example.com/ayuda.
`,
    target: `
# Tienda en línea: envío y pago
Los pedidos superiores a 50 € se envían gratis; en caso contrario, el envío cuesta 4,95 €.
La entrega tarda entre 2 y 4 días laborables. Una vez enviado su pedido, recibirá un número de seguimiento.
Puede pagar con tarjeta, por transferencia o con factura (vencimiento a los 14 días).
Las tarjetas regalo son válidas durante 3 años.
Atención al cliente: de 9:00 a 18:00 en https://example.com/ayuda.
`,
    expected: [],
    expectedAgrees: 8,
    note: '"Once" in English is a conjunction. "Una vez" is not a number.',
  },
  {
    id: 'es-03',
    lang: 'es',
    domain: 'banking',
    tags: ['clean', 'prose', 'percent', 'locale-number', 'currency', 'code'],
    source: `
# Fixed-rate loan offer
Loan amount: €18,000 over 60 months.
The interest rate is 6.9% per year (APR 7.4%). The monthly instalment is €356.40.
Early repayment costs 1% of the amount repaid.
Offer valid until 15 January 2027.
Reference: LN-2026-0457. Questions: prestamos@example.com
`,
    target: `
# Oferta de préstamo a tipo fijo
Importe del préstamo: 18.000 € a 60 meses.
El tipo de interés es del 6,9 % anual (TAE del 7,4 %) y la cuota mensual asciende a 356,40 €.
La amortización anticipada tiene una comisión del 1 % del importe amortizado.
Oferta válida hasta el 15 de enero de 2027.
Referencia: LN-2026-0457. Consultas: prestamos@example.com
`,
    expected: [],
    expectedAgrees: 9,
    note: 'Decimal and thousand separators swapped; clauses merged into one sentence.',
  },
  {
    id: 'es-04',
    lang: 'es',
    domain: 'events',
    tags: ['clean', 'list', 'clock', 'range', 'duration', 'email'],
    source: `
# Festival programme: Saturday
- 11:00 am to 1:00 pm: workshops for children aged 6 to 12
- 4:30 pm: opening concert (90 minutes)
- 8:00 pm: dinner, €22 per person
- 11:30 pm: fireworks
Entry is free before 2:00 pm. Information: festival@example.com
`,
    target: `
# Programa del festival: sábado
- De 11:00 a 13:00: talleres para niños de 6 a 12 años
- 16:30: concierto inaugural (90 minutos)
- 20:00: cena, 22 € por persona
- 23:30: fuegos artificiales
La entrada es gratuita antes de las 14:00. Información: festival@example.com
`,
    expected: [],
    expectedAgrees: 10,
    note: 'Ranges and 12 hour against 24 hour times.',
  },
  {
    id: 'es-05',
    lang: 'es',
    domain: 'hospital',
    tags: ['clean', 'prose', 'number-words', 'clock', 'currency'],
    source: `
# Visiting hours: Ward 5
Visitors are welcome from 2:00 pm to 8:00 pm. At most two visitors per patient at a time.
Children under twelve must be accompanied by an adult.
Parking costs €1.20 per hour, with a daily maximum of €9.
Ask the nurse's station on extension 5120 for special arrangements.
Please disinfect your hands when entering the ward.
`,
    target: `
# Horario de visitas: planta 5
Las visitas se admiten de 14:00 a 20:00 h. Se permiten como máximo dos visitantes a la vez por paciente.
Los menores de doce años deben ir acompañados de un adulto.
El aparcamiento cuesta 1,20 € por hora, con un máximo diario de 9 €.
Para acuerdos especiales, consulte en el control de enfermería, extensión 5120.
Desinfecte sus manos al entrar en la planta.
`,
    expected: [],
    expectedAgrees: 7,
    note: 'Number words dos and doce against two and twelve; the unit "h" after the time.',
  },
  {
    id: 'es-06',
    lang: 'es',
    domain: 'university',
    tags: ['clean', 'prose', 'date', 'currency', 'percent', 'url'],
    source: `
# Enrolment 2026/27
Enrolment opens on 1 July 2026 and closes on 30 September 2026.
Tuition is €1,080 per year, payable in 3 instalments of €360.
A 10% discount applies to students under 28.
Submit your documents at https://example.com/matricula before the deadline.
Office hours: 10:00 am to 1:00 pm, Tuesday and Thursday.
`,
    target: `
# Matrícula 2026/27
El plazo de matrícula se abre el 1 de julio de 2026 y termina el 30 de septiembre de 2026.
La matrícula cuesta 1.080 € al año y puede pagarse en 3 plazos de 360 €.
Los estudiantes menores de 28 años tienen un descuento del 10 %.
Entregue la documentación en https://example.com/matricula antes de que termine el plazo.
Atención presencial: martes y jueves de 10:00 a 13:00.
`,
    expected: [],
    expectedAgrees: 10,
    note: 'Spanish long dates with "de", percent with a space.',
  },
  {
    id: 'es-07',
    lang: 'es',
    domain: 'travel',
    tags: ['clean', 'prose', 'list', 'range', 'clock', 'duration'],
    source: `
# Boat trip to Isla Verde
The boat leaves at 9:30 am and returns at 5:00 pm. The crossing takes 45 minutes.
Tickets: €35 adults, €20 children (4 to 11 years). Infants travel free.
Book at least 24 hours in advance; there are 40 seats per trip.
Bring sun cream and 2 litres of water per person.
Info: +34 912 555 010
`,
    target: `
# Excursión en barco a Isla Verde
El barco sale a las 9:30 y regresa a las 17:00. La travesía dura 45 minutos.
Entradas: 35 € adultos y 20 € niños (de 4 a 11 años). Los bebés viajan gratis.
Reserve con un mínimo de 24 horas de antelación; hay 40 plazas por salida.
Lleve crema solar y 2 litros de agua por persona.
Información: +34 912 555 010
`,
    expected: [],
    expectedAgrees: 10,
    note: 'Natural rewording; amounts after the label.',
  },
  {
    id: 'es-08',
    lang: 'es',
    domain: 'legal',
    tags: ['clean', 'prose', 'hard', 'number-words', 'money', 'code'],
    source: `
# Service contract
The contract runs for 24 months from 1 February 2027 and renews automatically for periods of 12 months.
The monthly fee is €2,400, plus VAT at 21%.
Either party may terminate it with 60 days' written notice.
Contractual penalty: up to €10,000.
Contract number: SC-5521/27.
`,
    target: `
# Contrato de servicios
El contrato tiene una duración de 24 meses desde el 1 de febrero de 2027 y se renueva automáticamente por periodos de 12 meses.
La cuota mensual es de 2.400 €, más IVA del 21 %.
Cualquiera de las partes puede resolverlo con un preaviso escrito de 60 días.
Cláusula penal: hasta diez mil euros.
Número de contrato: SC-5521/27.
`,
    expected: [],
    expectedAgrees: 7,
    note: 'Hard: "diez mil euros" is 10,000 written in words, beyond number words up to one hundred. A rule engine will likely report a false MISSING or EXTRA.',
  },

  // ---------- planted errors ----------
  {
    id: 'es-09',
    lang: 'es',
    domain: 'municipal',
    tags: ['error', 'prose', 'money', 'percent'],
    source: `
# Parking permit
Residents can apply for an annual permit for €60.
Visitor vouchers cost €1 per day, in books of 10.
Enforcement hours: Monday to Saturday, 8:00 am to 8:00 pm.
Fines start at €90. Pay within 20 days for a 50% reduction.
Apply at permisos@example.com.
`,
    target: `
# Permiso de aparcamiento
Los residentes pueden solicitar un permiso anual por 60 €.
Los vales de visitante cuestan 1 € por día y se venden en talonarios de 10.
Horario de control: de lunes a sábado, de 8:00 a 20:00.
Las multas parten de 60 €. Si paga en un plazo de 20 días, obtiene una reducción del 30 %.
Solicite el permiso en permisos@example.com.
`,
    expected: [
      { verdict: 'DIFFERS', type: 'money', source: '€90', target: '60 €' },
      { verdict: 'DIFFERS', type: 'percent', source: '50%', target: '30 %' },
    ],
    note: 'The wrong amount 60 € also occurs correctly earlier in the same page, so a page-wide set check passes it.',
  },
  {
    id: 'es-10',
    lang: 'es',
    domain: 'product-manual',
    tags: ['error', 'table', 'prose', 'duration'],
    source: `
# Robot vacuum R5: quick guide
| Item | Value |
| Battery | 3,200 mAh |
| Runtime | up to 120 minutes |
| Dust bin | 0.5 litres |
Charge for 4 hours before first use. Empty the bin after every run.
Replace the filter every 3 months and the side brush every 6 months.
`,
    target: `
# Aspiradora robot R5: guía rápida
| Elemento | Valor |
| Batería | 3.200 mAh |
| Autonomía | hasta 90 minutos |
| Depósito de polvo | 0,5 litros |
Cargue el aparato durante 4 horas antes del primer uso. Vacíe el depósito después de cada ciclo.
Cambie el filtro cada 3 meses y el cepillo lateral cada 12 meses.
`,
    expected: [
      { verdict: 'DIFFERS', type: 'duration', source: '120 minutes', target: '90 minutos' },
      { verdict: 'DIFFERS', type: 'duration', source: '6 months', target: '12 meses' },
    ],
    note: 'Runtime in a table cell and brush interval in prose.',
  },
  {
    id: 'es-11',
    lang: 'es',
    domain: 'customer-service',
    tags: ['error', 'prose', 'missing', 'url', 'link'],
    source: `
# Complaints
If you are not satisfied, write to quejas@example.com within 30 days.
You can also use our [online form](https://example.com/quejas/form).
We reply within 10 working days.
Please include your order number.
Complaints are handled confidentially.
`,
    target: `
# Reclamaciones
Si no está satisfecho, escriba a quejas@example.com en un plazo de 30 días.
También puede utilizar nuestro formulario en línea.
Respondemos en un plazo de 10 días hábiles.
Indique el número de pedido.
Las reclamaciones se tratan de forma confidencial.
`,
    expected: [{ verdict: 'MISSING', type: 'url', source: 'https://example.com/quejas/form' }],
    note: 'The link was lost in the translation. The URL exists only as a link target in the source.',
  },
  {
    id: 'es-12',
    lang: 'es',
    domain: 'tourism',
    tags: ['error', 'prose', 'extra', 'duration'],
    source: `
# Bike rental
Rent a bike for €8 per hour or €30 per day. A helmet is included.
Bring a valid ID. Open daily from 9:00 am to 7:00 pm.
## Tours
Guided tours leave at 10:00 am.
Locks are available at the desk.
`,
    target: `
# Alquiler de bicicletas
Alquile una bicicleta por 8 € la hora o 30 € el día. El casco está incluido.
Traiga un documento de identidad válido. Abierto todos los días de 9:00 a 19:00.
## Rutas guiadas
Las rutas guiadas salen a las 10:00 y duran unas 3 horas.
En el mostrador hay candados disponibles.
`,
    expected: [{ verdict: 'EXTRA', type: 'duration', target: '3 horas' }],
    note: 'The translation states a tour length the source does not give.',
  },
  {
    id: 'es-13',
    lang: 'es',
    domain: 'school',
    tags: ['error', 'list', 'prose', 'date'],
    source: `
# Exam calendar
- Written exam: 12 January 2027
- Oral exam: 19 January 2027
- Re-sit: 2 March 2027
Results are published 10 days after each exam. Appeals: until 16 March 2027.
Bring a pen and your student card.
`,
    target: `
# Calendario de exámenes
- Examen escrito: 12 de enero de 2027
- Examen oral: 29 de enero de 2027
- Recuperación: 2 de marzo de 2027
Los resultados se publican 10 días después de cada examen. Reclamaciones: hasta el 16 de marzo de 2026.
Traiga bolígrafo y su carné de estudiante.
`,
    expected: [
      { verdict: 'DIFFERS', type: 'date', source: '19 January 2027', target: '29 de enero de 2027' },
      { verdict: 'DIFFERS', type: 'date', source: '16 March 2027', target: '16 de marzo de 2026' },
    ],
    note: 'Day of the oral exam and the year of the appeal deadline.',
  },
  {
    id: 'es-14',
    lang: 'es',
    domain: 'insurance',
    tags: ['error', 'prose', 'percent', 'money', 'minimum'],
    source: `
# Insurance excess
The excess is 2.5% of the claim, with a minimum of €150.
Claims must be reported within 7 days of the incident.
Roadside assistance is available 24 hours a day on 900 555 012.
Cover for glass breakage up to €400 per year.
Keep your policy number at hand.
`,
    target: `
# Franquicia del seguro
La franquicia es del 25 % del siniestro, con un mínimo de 150 €.
Los siniestros deben comunicarse en un plazo de 7 días desde el incidente.
La asistencia en carretera está disponible las 24 horas del día en el 900 555 012.
Cobertura de lunas rotas de hasta 300 € al año.
Tenga a mano su número de póliza.
`,
    expected: [
      { verdict: 'DIFFERS', type: 'percent', source: '2.5%', target: '25 %' },
      { verdict: 'DIFFERS', type: 'money', source: '€400', target: '300 €' },
    ],
    note: 'A lost decimal separator (2.5 became 25) and a changed cover limit.',
  },
  {
    id: 'es-15',
    lang: 'es',
    domain: 'company',
    tags: ['error', 'list', 'prose', 'email', 'number', 'code', 'transposed'],
    source: `
# Contact points by department
- Billing: facturas@example.com, ext. 2101
- Support: soporte@example.com, ext. 2102
- Legal: legal@example.com, ext. 2103
Tax ID: ESB12345678. Office open Monday to Friday, 8:00 am to 3:00 pm.
Please write to the right department.
`,
    target: `
# Puntos de contacto por departamento
- Facturación: facturas@example.com, ext. 2101
- Soporte: soporte@example.es, ext. 2102
- Jurídico: legal@example.com, ext. 2130
Identificación fiscal: ESB12345687. Oficina abierta de lunes a viernes, de 8:00 a 15:00.
Escriba al departamento que corresponda.
`,
    expected: [
      { verdict: 'DIFFERS', type: 'email', source: 'soporte@example.com', target: 'soporte@example.es' },
      { verdict: 'DIFFERS', type: 'number', source: '2103', target: '2130' },
      { verdict: 'DIFFERS', type: 'code', source: 'ESB12345678', target: 'ESB12345687' },
    ],
    note: 'Hard: top level domain changed, two transposed digit pairs. Three small errors in a short contact list.',
  },
  {
    id: 'es-16',
    lang: 'es',
    domain: 'telecom',
    tags: ['error', 'table', 'hard', 'swapped', 'money'],
    source: `
# Mobile plans
| Plan | Data | Price per month |
| Mini | 5 GB | €9.99 |
| Medio | 20 GB | €14.99 |
| Max | 100 GB | €24.99 |
Calls to EU countries are included. Contract: no minimum term.
`,
    target: `
# Tarifas móviles
| Tarifa | Datos | Precio al mes |
| Mini | 5 GB | 9,99 € |
| Medio | 20 GB | 24,99 € |
| Max | 100 GB | 14,99 € |
Las llamadas a países de la UE están incluidas. Contrato: sin permanencia.
`,
    expected: [
      { verdict: 'DIFFERS', type: 'money', source: '€14.99', target: '24,99 €' },
      { verdict: 'DIFFERS', type: 'money', source: '€24.99', target: '14,99 €' },
    ],
    note: 'Hard: prices of two table rows swapped, every value still appears on both pages.',
  },
  {
    id: 'es-17',
    lang: 'es',
    domain: 'school',
    tags: ['error', 'prose', 'clock', 'time'],
    source: `
# Vaccination day at the school
Vaccinations start at 8:30 am in the gym. Parents may attend until 10:00 am.
Bring the signed form (consent by 5 May 2027).
Each child waits at least 15 minutes afterwards.
Children with a fever cannot be vaccinated.
Please tell the teacher about any allergy.
`,
    target: `
# Jornada de vacunación en el colegio
La vacunación empieza a las 20:30 en el gimnasio. Los padres pueden asistir hasta las 10:00.
Traiga el formulario firmado (consentimiento antes del 5 de mayo de 2027).
Después, cada niño espera al menos 15 minutos.
Los niños con fiebre no pueden vacunarse.
Avise al profesorado de cualquier alergia.
`,
    expected: [{ verdict: 'DIFFERS', type: 'time', source: '8:30 am', target: '20:30' }],
    note: 'am and pm confusion: 8:30 became 20:30.',
  },

  // ---------- traps ----------
  {
    id: 'es-18',
    lang: 'es',
    domain: 'sport',
    tags: ['trap', 'prose', 'locale-number', 'four-digit', 'currency'],
    source: `
# Stadium tour
The tour covers 1,000 m of corridors and takes 90 minutes.
The museum holds 2,500 objects, including 1,200 shirts.
Group price: €1,500 for up to 25 people.
The tour is not suitable for wheelchairs.
Photography is allowed.
`,
    target: `
# Visita al estadio
El recorrido abarca 1000 m de pasillos y dura 90 minutos.
El museo conserva 2500 objetos, de ellos 1.200 camisetas.
Precio de grupo: 1.500 € para un máximo de 25 personas.
La visita no es adecuada para sillas de ruedas.
Se permite hacer fotografías.
`,
    expected: [],
    note: 'Spanish style writes four digit numbers without a separator: 1,000 against 1000. All agree.',
  },
  {
    id: 'es-19',
    lang: 'es',
    domain: 'wholesale',
    tags: ['trap', 'prose', 'locale-number', 'ambiguous', 'currency'],
    source: `
# Wholesale conditions
Minimum order: 1.000 units per item.
Delivery within 10 working days after payment.
Wholesale price: €2.40 per unit; payment by transfer within 30 days.
Samples are free, up to 5 pieces.
We ship worldwide.
`,
    target: `
# Condiciones de venta al por mayor
Pedido mínimo: 1.000 unidades por artículo.
Entrega en un plazo de 10 días laborables tras el pago.
Precio mayorista: 2,40 € por unidad; pago por transferencia en 30 días.
Las muestras son gratuitas, hasta 5 unidades.
Enviamos a todo el mundo.
`,
    expected: [{ verdict: 'CANNOT TELL', type: 'number', source: '1.000', target: '1.000' }],
    note: 'A bare 1.000 on an English page can be one or one thousand. Same text on both sides, so a person decides. Judgment call: it very likely means 1000.',
  },
  {
    id: 'es-20',
    lang: 'es',
    domain: 'community',
    tags: ['trap', 'prose', 'idiom', 'number-words', 'once'],
    source: `
# Community centre
We run 11 workshops each season. Once a month, a workshop is free of charge.
Once you have registered, you will get a confirmation within 2 days.
The centre is open from 10:00 am to 8:00 pm, and the courses cost €15 per session.
Register at info@example.com.
Children are welcome.
`,
    target: `
# Centro comunitario
Organizamos once talleres por temporada. Una vez al mes, un taller es gratuito.
Una vez realizada la inscripción, recibirá una confirmación en un plazo de 2 días.
El centro abre de 10:00 a 20:00 y los cursos cuestan 15 € por sesión.
Inscríbase en info@example.com.
Los niños son bienvenidos.
`,
    expected: [],
    note: 'Spanish "once" is eleven, English "Once" is a conjunction or a frequency. 11 agrees with once talleres.',
  },
  {
    id: 'es-21',
    lang: 'es',
    domain: 'retail',
    tags: ['trap', 'prose', 'idiom', 'weeks-days', 'percent'],
    source: `
# Product returns
Return the product within a week. We will collect it free of charge within two weeks.
Refund within 14 days after collection. Return fee for opened products: 5%.
Hotline 900 555 021.
Please keep the original packaging.
Gifts can be returned too.
`,
    target: `
# Devoluciones
Devuelva el producto en el plazo de ocho días. Lo recogeremos gratuitamente en quince días.
El reembolso se realiza en 14 días tras la recogida. Gastos de devolución para productos abiertos: 5 %.
Línea de atención: 900 555 021.
Conserve el embalaje original.
Los regalos también pueden devolverse.
`,
    expected: [],
    note: '"ocho días" means a week and "quince días" two weeks in everyday Spanish. Label is a judgment call.',
  },
  {
    id: 'es-22',
    lang: 'es',
    domain: 'municipal',
    tags: ['trap', 'prose', 'date-order', 'date', 'clock'],
    source: `
# Passport renewal appointment
Your appointment is on April 3, 2026 at 10:15 am.
Bring your old passport, a photo (35 x 45 mm) and proof of payment of €30.
If you cannot attend, cancel at least 2 days before, until April 1, 2026.
Office: citas@example.com
Please arrive early.
`,
    target: `
# Cita para renovar el pasaporte
Su cita es el 03/04/2026 a las 10:15.
Lleve su pasaporte anterior, una fotografía (35 x 45 mm) y el justificante de pago de 30 €.
Si no puede acudir, cancele con al menos 2 días de antelación, hasta el 01/04/2026.
Oficina: citas@example.com
Llegue con antelación.
`,
    expected: [],
    note: 'A Spanish page reads 03/04/2026 as 3 April. The English page writes it out, so they agree.',
  },
  {
    id: 'es-23',
    lang: 'es',
    domain: 'hotel',
    tags: ['trap', 'prose', 'merged-paragraph', 'missing-section', 'money', 'number'],
    source: `
# Cancellation policy
Cancel up to 48 hours before check-in for a full refund.
Cancel up to 24 hours before for a 50% refund.
No refunds are given later than that.
## Group bookings
Groups of 10 or more people pay a deposit of €100.
## Contact
cancelaciones@example.com
Date changes are treated as new bookings.
Refunds go to the original payment method.
We confirm every cancellation by email.
`,
    target: `
# Política de cancelación
Puede cancelar hasta 48 horas antes de la llegada con reembolso total; hasta 24 horas antes, con reembolso del 50 %. Después, no se realizan reembolsos.
Para contactar con nosotros: cancelaciones@example.com
Los cambios de fecha se tratan como reservas nuevas.
Los reembolsos se abonan por el mismo medio de pago.
Confirmamos cada cancelación por correo electrónico.
`,
    expected: [
      { verdict: 'MISSING', type: 'money', source: '€100' },
      { verdict: 'MISSING', type: 'number', source: '10 or more people' },
    ],
    note: 'Three source lines merged into one paragraph and the Group bookings section is gone, with its fee and threshold.',
  },
  {
    id: 'es-24',
    lang: 'es',
    domain: 'customs',
    tags: ['trap', 'prose', 'business-days', 'month-days', 'currency'],
    source: `
# Customs and import duties
Parcels worth less than €150 are cleared within 3 business days.
Duties are 10% of the declared value; the handling fee is US$15 per parcel.
Parcels held for more than 30 days are returned.
Office hours: 8:00 am to 2:00 pm.
Prohibited items are confiscated.
`,
    target: `
# Aduanas y derechos de importación
Los paquetes de valor inferior a 150 € se despachan en un plazo de 3 días naturales.
Los derechos son del 10 % del valor declarado; la tasa de gestión es de 15 USD por paquete.
Los paquetes retenidos más de un mes se devuelven.
Horario: de 8:00 a 14:00.
Los artículos prohibidos se confiscan.
`,
    expected: [
      { verdict: 'CANNOT TELL', type: 'duration', source: '3 business days', target: '3 días naturales' },
      { verdict: 'CANNOT TELL', type: 'duration', source: '30 days', target: 'un mes' },
    ],
    note: 'Business against calendar days, and 30 days against a month. US$15 against 15 USD agrees.',
  },
];
