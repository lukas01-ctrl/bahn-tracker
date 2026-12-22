// Kernlogik ohne Abhängigkeiten: Tafeln einlesen, Fahrten bewerten.
export const SOB = ['8013D', '8013E']; // Betreiberkürzel der Südostbayernbahn laut OpenBoards-Spezifikation
const BAHN = /_TRAIN$/;

// Zeiten bleiben Ortszeit im Format JJMMTTHHMM.
export const minuten = t => Date.UTC(2000 + +t.slice(0, 2), t.slice(2, 4) - 1, +t.slice(4, 6), +t.slice(6, 8), +t.slice(8, 10)) / 6e4;
const diff = (ist, soll) => minuten(ist) - minuten(soll);
export function ortszeit(d = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('de-DE', { timeZone: 'Europe/Berlin', year: '2-digit', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(d).map(x => [x.type, x.value]));
  return p.year + p.month + p.day + p.hour + p.minute;
}

const ort = iso => ortszeit(new Date(iso));
const deutsch = l => l?.find(x => x.language === 'deu') ?? l?.[0];

export function istSOB(e) {
  const t = e.transport ?? {};
  // Ersatzbusse laufen als Zug mit replacementTransport; sie werden nicht als Zugfahrt gezählt.
  if (!BAHN.test(t.type ?? '') || (t.replacementTransport && !BAHN.test(t.replacementTransport.realType ?? ''))) return false;
  return [t.administrationId, e.journeyInfo?.headerAdministrationId].some(a => SOB.includes(a?.replace(/_+$/, '')));
}
export function linie(t) {
  const n = (t.line?.name ?? '').replace(/\s+/g, '');
  return !n ? t.category : /^\d+$/.test(n) ? t.category + n : n;
}

/* fahrten: Map<id, {id,tag,nr,g,l,von,nach,h:[Halt]}>
   Halt: {e, ap,ai,ax,ag, dp,di,dx,dg, u}  a=Ankunft d=Abfahrt p=Soll i=Ist x=1 Ausfall g=Grundcodes, u=zuletzt abgerufen */
export function einspielen(fahrten, tafel, art, stand, texte = {}) {
  const k = art === 'arrivals' ? 'a' : 'd', gegen = k === 'a' ? 'd' : 'a'; let n = 0;
  const name = new Map((tafel.stopPlaces ?? []).map(s => [s.evaNumber, deutsch(s.localizedNames)?.name]));
  const code = new Map();
  for (const c of tafel.messages?.risCauseCodes ?? []) {
    const nr = parseInt(c.code, 10); if (!(nr > 1)) continue; // 00 und 01 nennen keinen Grund
    code.set(c.messageID, nr); const t = deutsch(c.descriptions)?.text?.trim();
    if (t) texte[nr] = t[0].toUpperCase() + t.slice(1);
  }
  for (const e of tafel[art] ?? []) {
    if (!istSOB(e)) continue;
    const t = e.transport, j = e.journeyInfo, soll = ort(e.timeSchedule);
    let f = fahrten.get(e.journeyId);
    if (!f) fahrten.set(e.journeyId, f = { id: e.journeyId, tag: ort(j.scheduledStartTime).slice(0, 6), nr: String(t.journeyNumber), g: t.category, l: linie(t), von: '', nach: '', h: [] });
    f.von ||= name.get(j.origin.evaNumber) ?? ''; f.nach ||= name.get(j.destination.evaNumber) ?? '';
    // Ankunft und Abfahrt am selben Bahnhof gehören zusammen, wenn sie höchstens eine Stunde auseinanderliegen.
    let h = f.h.find(h => h.e === e.evaNumber && h[k + 'p'] === soll)
      ?? f.h.find(h => h.e === e.evaNumber && !h[k + 'p'] && Math.abs(diff(h[gegen + 'p'], soll)) <= 60);
    if (e.additional && e.cancelled) { if (h) { for (const x of 'pixg') delete h[k + x]; if (!h[gegen + 'p']) f.h.splice(f.h.indexOf(h), 1); } continue; }
    if (!h) f.h.push(h = { e: e.evaNumber });
    h[k + 'p'] = soll;
    if (e.timeType === 'SCHEDULE') delete h[k + 'i']; else h[k + 'i'] = ort(e.time);
    if (e.cancelled) h[k + 'x'] = 1; else delete h[k + 'x'];
    const g = (e.messages ?? []).map(m => code.get(m)).filter(Boolean);
    if (g.length) h[k + 'g'] = g; // ein einmal gemeldeter Grund bleibt erhalten
    h.u = stand; n++;
  }
  return n;
}

// ---- Quelle „Datensatz“: XML-Antworten der früheren Timetables-API ----
const entz = s => s.replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
  .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
export function xml(text) {
  const wurzel = { n: '', a: {}, k: [] }, stapel = [wurzel];
  for (const m of text.matchAll(/<(\/?)([a-zA-Z][\w-]*)((?:\s+[\w:-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/g)) {
    if (m[1]) { if (stapel.length > 1) stapel.pop(); continue; }
    const e = { n: m[2], a: {}, k: [] };
    for (const a of m[3].matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) e.a[a[1]] = entz(a[2] ?? a[3]);
    stapel.at(-1).k.push(e);
    if (!m[4]) stapel.push(e);
  }
  return wurzel.k.find(e => e.n === 'timetable') ?? null;
}
const kind = (e, n) => e.k.find(x => x.n === n);
function istSOBxml(s) {
  const tl = kind(s, 'tl'); if (!tl || /bus|sv/i.test(tl.a.c ?? '')) return false; // Ersatzbusse
  // Einzelne Sonderleistungen laufen unter fremdem Kürzel, aber mit SOB-Linie und SOB-Zugnummer (27xxx).
  return SOB.includes(tl.a.o) || (/^27\d{3}$/.test(tl.a.n ?? '') && /^(RE4|RB(32|4\d|52|59))$/.test((kind(s, 'ar') ?? kind(s, 'dp'))?.a.l ?? ''));
}
// stand = Abrufzeit bei Änderungen, null beim Soll-Fahrplan
export function einspielenXml(fahrten, text, eva, stand) {
  let n = 0;
  for (const s of xml(text)?.k ?? []) {
    if (s.n !== 's' || !s.a.id) continue;
    const i = s.a.id.lastIndexOf('-'), id = s.a.id.slice(0, i), nr = +s.a.id.slice(i + 1), tl = kind(s, 'tl');
    let f = fahrten.get(id);
    if (!f) { if (!istSOBxml(s)) continue; fahrten.set(id, f = { id, tag: id.slice(-10, -4), nr: tl.a.n, g: tl.a.c, l: '', von: '', nach: '', h: [] }); }
    let h = f.h.find(h => h.n === nr); if (!h) f.h.push(h = { n: nr, e: eva });
    const veraltet = stand && h.u > stand; // ältere Momentaufnahme überschreibt keine neuere
    for (const [tag, k] of [['ar', 'a'], ['dp', 'd']]) {
      const ev = kind(s, tag); if (!ev) continue; const a = ev.a;
      if (a.l) f.l ||= a.l.replace(/\s+/g, '');
      if (a.pt) h[k + 'p'] = a.pt;
      if (a.ppth) { const w = a.ppth.split('|'); if (k === 'a') f.von ||= w[0]; else { f.nach ||= w.at(-1); h.r = w.length; } } // r = Halte, die danach noch folgen
      const g = [...ev.k, ...s.k].filter(m => m.n === 'm' && m.a.t === 'd' && m.a.ts && parseInt(m.a.c, 10) > 1).sort((x, y) => y.a.ts.localeCompare(x.a.ts)).map(m => +m.a.c);
      if (g.length && (!veraltet || !h[k + 'g'])) h[k + 'g'] = [...new Set(g)];
      if (veraltet) continue;
      if (a.ct) h[k + 'i'] = a.ct;
      if (a.cs === 'c') h[k + 'x'] = 1; else if (a.cs === 'p') delete h[k + 'x'];
    }
    if (stand && !veraltet) h.u = stand;
    n++;
  }
  return n;
}

/* Beide Quellen vergeben eigene IDs. Dieselbe Fahrt erkennt man an Tag, Zugnummer und Planzeiten;
   die Zeiten sind nötig, weil eine Nummer kurz nach Mitternacht und spätabends am selben Tag vorkommen kann.
   Gelöscht wird nichts: Das Archiv behält beide Fassungen, nur die Auswertung nimmt eine. */
const ausDatensatz = f => f.h.some(h => h.n !== undefined);
const spanne = f => { const z = f.h.flatMap(h => [h.ap, h.dp]).filter(Boolean).map(minuten); return z.length ? [Math.min(...z), Math.max(...z)] : null; };
export function ohneDoppelte(fahrten) {
  const amtlich = new Map(), weg = new Set(), gruende = new Map();
  for (const f of fahrten) if (!ausDatensatz(f)) { const k = f.tag + '|' + f.nr; amtlich.has(k) ? amtlich.get(k).push(f) : amtlich.set(k, [f]); }
  if (!amtlich.size) return fahrten;
  for (const d of fahrten) {
    if (!ausDatensatz(d)) continue;
    const a = spanne(d); if (!a) continue;
    const o = amtlich.get(d.tag + '|' + d.nr)?.find(o => { const b = spanne(o); return b && a[0] <= b[1] + 60 && b[0] <= a[1] + 60; });
    if (!o) continue;
    // OpenBoards kennt mehr Bahnhöfe und gewinnt, außer sein Abruf endet vor dem letzten Halt des Datensatzes (Rand des Rückblicks).
    if (spanne(o)[1] < a[1]) { weg.add(o); continue; }
    weg.add(d);
    const hatGrund = f => f.h.some(h => h.ag?.length || h.dg?.length);
    if (!hatGrund(o) && hatGrund(d)) gruende.set(o, d); // Grund nicht verlieren, wenn nur der Datensatz ihn kennt
  }
  return fahrten.filter(f => !weg.has(f)).map(f => {
    const d = gruende.get(f); if (!d) return f;
    const g = [...new Set(d.h.toSorted((a, b) => (b.dp ?? b.ap ?? '').localeCompare(a.dp ?? a.ap ?? '')).flatMap(h => [...(h.ag ?? []), ...(h.dg ?? [])]))];
    const h = f.h.slice(); h[0] = { ...h[0], [h[0].ap ? 'ag' : 'dg']: g }; return { ...f, h };
  });
}

/* Bewertet eine Fahrt. null = noch nicht abgeschlossen.
   art: 0 gefahren, 1 Teilausfall, 2 Ausfall; v = Verspätung am letzten Halt mit Messwert (null = keine Echtzeit) */
export function bewerte(f, namen, stand) {
  const hs = f.h.filter(h => h.ap || h.dp).sort((a, b) => (a.dp ?? a.ap).localeCompare(b.dp ?? b.ap));
  if (!hs.length) return null;
  const weg = h => (!h.ap || h.ax) && (!h.dp || h.dx);
  const teil = h => (h.ap && h.ax) || (h.dp && h.dx);
  const bedient = hs.filter(h => !weg(h));
  const start = hs[0].dp ?? hs[0].ap, letzter = bedient.at(-1), jetzt = minuten(stand);
  if (letzter) {
    const ende = (letzter.ap && !letzter.ax) ? (letzter.ai ?? letzter.ap) : (letzter.di ?? letzter.dp);
    if (minuten(ende) > jetzt) return null;
  } else if (minuten(start) > jetzt) return null;
  const halte = hs.map(h => {
    if (weg(h)) return { e: h.e, x: 1, v: null };
    const an = h.ap && !h.ax && h.ai ? diff(h.ai, h.ap) : null, ab = h.dp && !h.dx && h.di ? diff(h.di, h.dp) : null;
    // Prognosen, die nie bestätigt wurden, zählen nicht als Messung.
    const wert = an ?? ab, zeit = an !== null ? h.ai : h.di;
    return { e: h.e, x: 0, v: wert !== null && h.u && minuten(zeit) <= minuten(h.u) + 15 && wert > -15 ? wert : null };
  });
  const gemessen = halte.filter(h => h.v !== null);
  const v = gemessen.length ? gemessen.at(-1).v : null; // letzter Halt mit Messwert, in der Regel das Ziel
  const max = gemessen.length ? Math.max(...gemessen.map(h => h.v)) : null;
  const art = !letzter ? 2 : hs.some(teil) ? 1 : 0;
  // Grund vom letzten Halt der Fahrt, an dem einer gemeldet war
  const gr = [...new Set(hs.toReversed().flatMap(h => [...(h.ag ?? []), ...(h.dg ?? [])]))];
  // Der Datensatz kennt nicht jeden Bahnhof. Gezählt wird nur, wer am Ziel oder am Halt davor erfasst ist.
  const ende = hs.at(-1), bisZiel = ende.n === undefined || !ende.dp || (ende.r ?? 99) <= 1;
  return { bisZiel, tag: f.tag, nr: f.nr, g: f.g, l: linie({ category: f.g, line: { name: f.l } }), von: f.von || namen[hs[0].e], nach: f.nach || namen[hs.at(-1).e], ab: start.slice(6), art, v, max, gr, halte };
}
