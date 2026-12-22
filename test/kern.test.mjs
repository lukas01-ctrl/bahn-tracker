import test from 'node:test';
import assert from 'node:assert/strict';
import { einspielen, bewerte, ortszeit, linie, istSOB } from '../lib/kern.mjs';
const N = { 1: 'A', 2: 'B', 3: 'C' }, z = t => `2026-12-22T${t}:00+01:00`;
const e = (eva, soll, x = {}) => ({ evaNumber: eva, journeyId: 'j', timeSchedule: z(soll), time: z(x.ist ?? soll), timeType: x.ist ? 'REAL' : 'SCHEDULE', cancelled: x.aus, additional: x.zusatz, messages: x.m,
  journeyInfo: { origin: { evaNumber: '1' }, destination: { evaNumber: '3' }, scheduledStartTime: z('10:00'), headerAdministrationId: '8013D' },
  transport: { type: 'REGIONAL_TRAIN', category: 'RB', journeyNumber: 27100, line: { name: '44' }, administrationId: '8013D_', ...x.t } });
const tafel = (art, ...es) => ({ [art]: es, stopPlaces: Object.entries(N).map(([evaNumber, name]) => ({ evaNumber, localizedNames: [{ language: 'deu', name }] })),
  messages: { risCauseCodes: [{ messageID: 7, code: '36', descriptions: [{ language: 'deu', text: 'Reparatur am Zug' }] }, { messageID: 8, code: '00', descriptions: [] }, { messageID: 9, code: '43', descriptions: [{ language: 'deu', text: 'x' }] }] } });
const S = '2612221100', D = 'departures', A = 'arrivals';
const basis = (f = new Map()) => { einspielen(f, tafel(D, e('1', '10:00', { ist: '10:02' }), e('2', '10:11', { ist: '10:15', m: [7] })), D, S); einspielen(f, tafel(A, e('2', '10:10', { ist: '10:14' }), e('3', '10:20', { ist: '10:31', m: [8, 9] })), A, S); return f; };
const w = (f, s = S) => bewerte([...f.values()][0], N, s);

test('Ankunft und Abfahrt werden zu einem Laufweg, Grund vom letzten Halt', () => {
  const f = basis(), r = w(f); assert.equal(f.size, 1); assert.equal([...f.values()][0].h.length, 3);
  assert.deepEqual([r.v, r.max, r.art, r.l, r.von, r.nach, r.ab], [11, 11, 0, 'RB44', 'A', 'C', '1000']); assert.deepEqual(r.gr, [43, 36]);
});
test('erneuter Abruf verdoppelt nichts', () => { const f = basis(basis()); assert.equal([...f.values()][0].h.length, 3); });
test('Teilausfall, Ausfall und Rücknahme', () => {
  const f = basis(); einspielen(f, tafel(A, e('3', '10:20', { aus: true })), A, S); assert.equal(w(f).art, 1);
  einspielen(f, tafel(A, e('2', '10:10', { aus: true })), A, S); einspielen(f, tafel(D, e('1', '10:00', { aus: true }), e('2', '10:11', { aus: true })), D, S); assert.equal(w(f).art, 2); assert.equal(w(f).v, null);
  assert.equal(w(basis(f)).art, 0);
});
test('laufende Fahrten und fehlende Echtzeit', () => {
  assert.equal(w(basis(), '2612221025'), null);
  const f = new Map(); einspielen(f, tafel(D, e('1', '10:00')), D, S); assert.equal(w(f).v, null);
});
test('Zurückgenommener Zusatzhalt ist kein Ausfall', () => { const f = basis(); einspielen(f, tafel(A, e('4', '10:15', { aus: true, zusatz: true })), A, S); assert.equal(w(f).art, 0); });
test('nur Züge der SOB, keine Ersatzbusse', () => {
  assert.ok(istSOB(e('1', '10:00'))); assert.ok(!istSOB(e('1', '10:00', { t: { replacementTransport: { realType: 'BUS' } } })));
  const fremd = e('1', '10:00', { t: { administrationId: '800725' } }); fremd.journeyInfo.headerAdministrationId = '800725'; assert.ok(!istSOB(fremd));
  assert.deepEqual(['RB 40', 'RB40', '40'].map(n => linie({ category: 'RB', line: { name: n } })), ['RB40', 'RB40', 'RB40']);
});
test('Ortszeit über Sommerzeit und Mitternacht', () => { assert.equal(ortszeit(new Date('2026-07-01T22:05:00Z')), '2607020005'); assert.equal(ortszeit(new Date('2026-12-22T12:05:00Z')), '2612221305'); });

import { einspielenXml } from '../lib/kern.mjs';
const p1 = (i, x, o = '8013D') => `<timetable station='X'><s id="-77-2612221000-${i}"><tl o="${o}" c="RB" n="27100"/>${x}</s></timetable>`, c1 = (i, x) => `<timetable><s id="-77-2612221000-${i}">${x}</s></timetable>`;
test('Datensatz: Soll, Änderung, Grund, alte Momentaufnahme', () => {
  const f = new Map(); einspielenXml(f, p1(1, '<dp pt="2612221000" l="RB44" ppth="B|C"/>'), '1', null); einspielenXml(f, p1(2, '<ar pt="2612221020" l="RB44" ppth="A|B"/>'), '3', null);
  einspielenXml(f, c1(2, '<ar ct="2612221031"><m t="d" c="36" ts="2612221005"/><m t="d" c="43" ts="2612221009"/><m t="f" c="1000" ts="2612221010"/></ar>'), '3', '2612221040');
  einspielenXml(f, c1(2, '<ar ct="2612221025"/>'), '3', '2612221015');
  const r = w(f); assert.deepEqual([r.v, r.gr[0], r.von, r.nach, r.l], [11, 43, 'A', 'C', 'RB44']);
  einspielenXml(f, c1(2, '<ar cs="c"/>'), '3', '2612221050'); assert.equal(w(f).art, 1);
  const g = new Map(); einspielenXml(g, p1(1, '<dp pt="2612221000" l="S2"/>', '800725'), '1', null); assert.equal(g.size, 0);
});
test('Datensatz: nur am Start erfasste Fahrten zählen nicht', () => {
  const f = new Map(); einspielenXml(f, p1(1, '<dp pt="2612221000" l="RB44" ppth="B|C|D"/>'), '1', null); assert.equal(w(f).bisZiel, false);
  einspielenXml(f, p1(3, '<ar pt="2612221020" l="RB44" ppth="A|B"/><dp pt="2612221021" l="RB44" ppth="D"/>'), '3', null); assert.equal(w(f).bisZiel, true);
  assert.equal(w(basis()).bisZiel, true);
});

import { ohneDoppelte } from '../lib/kern.mjs';
test('Beide Quellen: dieselbe Fahrt zählt einmal', () => {
  const ds = (start, h) => ({ id: '-9-' + start, tag: '261222', nr: '27100', g: 'RB', l: 'RB44', von: '', nach: '', h });
  const ob = [...basis().values()][0], alt = ds('2612221000', [{ n: 2, e: '2', ap: '2612221010', dp: '2612221011', r: 1 }]);
  assert.deepEqual(ohneDoppelte([ob, alt]), [ob]); // OpenBoards gewinnt
  assert.deepEqual(ohneDoppelte([alt]), [alt]);    // nur im Datensatz vorhanden: bleibt
  const nacht = ds('2612222330', [{ n: 1, e: '1', dp: '2612222330', r: 1 }]);
  assert.equal(ohneDoppelte([ob, alt, nacht]).length, 2); // gleiche Nummer, andere Tageszeit: eigene Fahrt
  assert.equal(ohneDoppelte([ob, { ...alt, nr: '27101' }]).length, 2);
  const laenger = ds('2612221000', [{ n: 5, e: '3', ap: '2612221045' }]);
  assert.deepEqual(ohneDoppelte([ob, laenger]), [laenger]); // OpenBoards-Fassung am Rand abgeschnitten
});
test('Beide Quellen: Grund aus dem Datensatz bleibt erhalten', () => {
  const f = new Map(); einspielen(f, tafel(D, e('1', '10:00', { ist: '10:02' })), D, S); einspielen(f, tafel(A, e('3', '10:20', { ist: '10:31' })), A, S);
  const ob = [...f.values()][0], alt = { id: '-9-2612221000', tag: '261222', nr: '27100', g: 'RB', l: 'RB44', h: [{ n: 2, e: '2', ap: '2612221010', ag: [48] }] };
  const r = ohneDoppelte([ob, alt]); assert.equal(r.length, 1); assert.deepEqual(bewerte(r[0], N, S).gr, [48]);
  assert.ok(!ob.h.some(h => h.ag || h.dg)); // Archivdaten bleiben unverändert
});
test('Linienname ist in beiden Quellen gleich', () => {
  const f = new Map(); einspielenXml(f, p1(1, '<dp pt="2612221000" l="40" ppth="C"/>'), '1', null); assert.equal(w(f).l, 'RB40');
});
