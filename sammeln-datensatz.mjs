// Übernimmt die von datensatz.py gefilterten Antworten in das Archiv unter daten/.
import { readFileSync, readdirSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { einspielenXml, ortszeit } from './lib/kern.mjs';
import { json, ladeTag, sichereTag, schreibe, DATEN } from './lib/speicher.mjs';
const ROH = process.env.ROH_ORDNER ?? 'roh';
const auftrag = json(`${ROH}/auftrag.json`), status = json(`${DATEN}/status-datensatz.json`, { dateien: {}, stand: '' });
const protokoll = json(`${DATEN}/abrufe.json`, {});
const nachbar = (tag, n) => new Date(Date.UTC(2000 + +tag.slice(0, 2), tag.slice(2, 4) - 1, +tag.slice(4) + n)).toISOString().slice(2, 10).replaceAll('-', '');
let stand = status.stand, antworten = 0;
for (const datei of readdirSync(ROH).filter(d => d.endsWith('.jsonl.gz')).sort()) {
  const zeilen = gunzipSync(readFileSync(`${ROH}/${datei}`)).toString('utf8').split('\n').filter(Boolean).map(z => JSON.parse(z));
  const eintraege = zeilen.map(z => { const [, art, eva, tag, std] = z.url.match(/\/(plan|fchg)\/0*(\d+)(?:\/(\d{6})\/(\d\d))?/); return { art, eva, tag, std, zeit: ortszeit(new Date(z.timestamp)), text: z.response_data }; });
  // Tage laden, die diese Datei berühren kann (Fahrten laufen über Mitternacht)
  const tage = new Set(eintraege.map(e => e.tag ?? e.zeit.slice(0, 6)).flatMap(t => [nachbar(t, -1), t, nachbar(t, 1)]));
  const fahrten = new Map(); for (const t of tage) for (const f of ladeTag(t)) fahrten.set(f.id, f);
  eintraege.sort((a, b) => (a.art === 'fchg') - (b.art === 'fchg') || a.zeit.localeCompare(b.zeit)); // erst Soll, dann Änderungen
  for (const e of eintraege) {
    einspielenXml(fahrten, e.text, e.eva, e.art === 'fchg' ? e.zeit : null); antworten++;
    if (e.art === 'plan') { const l = protokoll[e.tag] ??= []; if (!l.includes(e.std)) { l.push(e.std); l.sort(); } }
    else if (e.zeit > stand) stand = e.zeit;
  }
  for (const [tag, fs] of Map.groupBy(fahrten.values(), f => f.tag)) if (tage.has(tag)) sichereTag(tag, fs);
}
// Dateinamen nur so lange merken, wie sie noch abgefragt werden
const bekannt = Object.entries({ ...status.dateien, ...auftrag.neu }).filter(([p]) => { const [, j, m, t] = p.match(/year=(\d+)\/month=(\d+)\/day=(\d+)/); return Date.now() - Date.UTC(j, m - 1, t) < 6 * 864e5; });
schreibe(`${DATEN}/abrufe.json`, JSON.stringify(Object.fromEntries(Object.entries(protokoll).sort())).replaceAll('],', '],\n') + '\n');
schreibe(`${DATEN}/status-datensatz.json`, JSON.stringify({ fassung: auftrag.fassung, stand, zurueck: auftrag.zurueck, dateien: Object.fromEntries(bekannt) }, null, 1) + '\n');
console.log(`Fertig: ${antworten} Antworten übernommen, Stand ${stand}, Rückblick bis ${auftrag.zurueck}.`);
