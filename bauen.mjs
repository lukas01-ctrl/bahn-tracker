// Verdichtet daten/ zu kleinen Monatsdateien und legt die fertige Website nach site/.
import { cpSync, rmSync, mkdirSync } from 'node:fs';
import { bewerte, ohneDoppelte } from './lib/kern.mjs';
import { alleTage, ladeTag, json, schreibe, DATEN } from './lib/speicher.mjs';
const ZIEL = process.env.SITE_ORDNER ?? 'site';
const namen = json('lib/bahnhoefe.json'), gruende = { ...json('lib/gruende.json'), ...json(`${DATEN}/gruende.json`, {}) };
const quelle = process.env.QUELLE === 'openboards' ? 'openboards' : 'datensatz';
const { stand } = json(`${DATEN}/status${quelle === 'datensatz' ? '-datensatz' : ''}.json`, { stand: '0001010000' });
rmSync(ZIEL, { recursive: true, force: true }); mkdirSync(ZIEL); cpSync('web', ZIEL, { recursive: true });
const monate = new Map();
const feld = s => /[";\n]/.test(s) ? `"${String(s).replaceAll('"', '""')}"` : s;
for (const tag of alleTage()) {
  const m = `20${tag.slice(0, 2)}-${tag.slice(2, 4)}`, datum = `${m}-${tag.slice(4)}`;
  if (!monate.has(m)) monate.set(m, { fahrten: [], halte: [], csv: ['Datum;Linie;Zug;Von;Nach;Planabfahrt;Status;Verspätung (min);Höchste Verspätung (min);Gemeldeter Grund'] });
  const ziel = monate.get(m), summe = new Map();
  for (const roh of ohneDoppelte(ladeTag(tag))) {
    const f = bewerte(roh, namen, stand); if (!f || /SEV/.test(f.l)) continue;
    if (f.bisZiel) ziel.fahrten.push([datum, f.l, f.g + ' ' + f.nr, f.von, f.nach, f.ab, f.art, f.v, f.max, f.gr[0] ?? null]);
    const grund = f.gr.length ? gruende[f.gr[0]] ?? `Code ${f.gr[0]}` : '';
    if (f.bisZiel) ziel.csv.push([datum, f.l, f.g + ' ' + f.nr, f.von, f.nach, f.ab.slice(0, 2) + ':' + f.ab.slice(2), ['gefahren', 'Teilausfall', 'Ausfall'][f.art], f.v ?? '', f.max ?? '', grund].map(feld).join(';'));
    for (const h of f.halte) {
      const k = h.e + '|' + f.l, s = summe.get(k) ?? [datum, h.e, f.l, 0, 0, 0, 0, 0]; summe.set(k, s);
      s[3]++; if (h.x) s[4]++; if (h.v !== null) { s[5]++; s[6] += h.v; if (h.v >= 6) s[7]++; }
    }
  }
  ziel.halte.push(...summe.values());
}
const liste = [...monate.keys()].filter(m => monate.get(m).fahrten.length).sort();
for (const m of liste) {
  const d = monate.get(m);
  schreibe(`${ZIEL}/d/${m}.json`, JSON.stringify({ fahrten: d.fahrten, halte: d.halte }));
  schreibe(`${ZIEL}/d/suedostbayernbahn-${m}.csv`, '\ufeff' + d.csv.join('\r\n') + '\r\n');
}
schreibe(`${ZIEL}/d/index.json`, JSON.stringify({ stand, quelle, monate: liste, namen, gruende, abrufe: json(`${DATEN}/abrufe.json`, {}) }));
console.log(`Website gebaut: ${liste.map(m => `${m} (${monate.get(m).fahrten.length} Fahrten)`).join(', ') || 'noch keine Daten'}`);
