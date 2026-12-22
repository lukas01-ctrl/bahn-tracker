// Holt Ankunfts- und Abfahrtstafeln aller SOB-Bahnhöfe und schreibt sie nach daten/.
import { einspielen, ortszeit } from './lib/kern.mjs';
import { json, ladeTag, sichereTag, schreibe, DATEN } from './lib/speicher.mjs';

const BASIS = process.env.DB_API_URL ?? 'https://apis.deutschebahn.com/db-api-marketplace/apis/open-boards/v1';
const { DB_CLIENT_ID, DB_API_KEY } = process.env;
if (!DB_CLIENT_ID || !DB_API_KEY) { console.error('Es fehlen DB_CLIENT_ID und DB_API_KEY (siehe README).'); process.exit(1); }
const PAUSE = +(process.env.PAUSE_MS ?? 200);  // 5 Abrufe pro Sekunde, erlaubt sind 10
const TEMPO = PAUSE ? 1 : 0;
const STD = 36e5, TAG = 24 * STD;
const NACHLAUF = 4 * STD, VORSCHAU = 3 * STD;  // überlappend abrufen, damit späte Änderungen ankommen
const HISTORIE = 29 * TAG, SCHRITT = 3 * TAG;  // die Quelle reicht 30 Tage zurück; je Lauf 3 Tage nachladen

const schlaf = ms => new Promise(r => setTimeout(r, ms));
let letzter = 0, abrufe = 0, fehler = 0, ok = 0;
async function hole(art, eva, von, bis) {
  const body = JSON.stringify({
    stopPlaceOrStation: { evaNumbers: [eva], boardConfigurations: ['NONE'] },
    timeWindow: { timeStart: new Date(von).toISOString().slice(0, 19) + 'Z', timeEnd: new Date(bis).toISOString().slice(0, 19) + 'Z' },
    transportTypes: ['REGIONAL_TRAIN', 'INTER_REGIONAL_TRAIN'], maxEntriesPerTransportType: 50, maxViaStops: 1, sortBy: 'TIME_SCHEDULE', languages: ['deu'],
  });
  for (let versuch = 1; ; versuch++) {
    const warte = letzter + PAUSE - Date.now(); if (warte > 0) await schlaf(warte);
    letzter = Date.now(); abrufe++;
    let status = 0, text = '';
    try {
      const r = await fetch(`${BASIS}/${art}`, { method: 'POST', body, signal: AbortSignal.timeout(30000), headers: { 'DB-Client-Id': DB_CLIENT_ID, 'DB-Api-Key': DB_API_KEY, 'content-type': 'application/json', accept: 'application/vnd.de.db.ris+json' } });
      status = r.status; text = await r.text();
      if (r.ok) { const t = JSON.parse(text); ok++; return t; }
    } catch { status ||= 0; }
    if (status === 404) return {}; // keine Züge in diesem Zeitfenster
    if (status === 401 || status === 403) { console.error(`Zugang abgelehnt (${status}). Client ID, API Key und das OpenBoards-Abo prüfen.`); process.exit(1); }
    if ((status >= 400 && status < 500 && status !== 429) || versuch === 4) {
      if (fehler++ < 5) console.error(`Fehler ${status || 'Netz'} bei ${art} ${eva}: ${text.slice(0, 300)}`);
      return null;
    }
    await schlaf(TEMPO * (status === 429 ? 15000 : 2000 * versuch));
  }
}
// Lädt ein Zeitfenster; ist die Tafel am Limit abgeschnitten, wird das Fenster halbiert.
async function fenster(eva, von, bis) {
  for (const art of ['arrivals', 'departures']) {
    const offen = [];
    for (let a = von; a < bis; a += 8 * STD) offen.push([a, Math.min(a + 8 * STD, bis)]);
    while (offen.length) {
      const [a, b] = offen.shift(), t = await hole(art, eva, a, b);
      if (!t) return false;
      if (t.meta?.truncatedTransportTypes?.length && b - a > 10 * 6e4) { const m = a + Math.floor((b - a) / 12e4) * 6e4; offen.unshift([a, m], [m, b]); continue; }
      einspielen(fahrten, t, art, stand, texte);
    }
  }
  return true;
}

const bahnhoefe = json('lib/bahnhoefe.json'), texte = json(`${DATEN}/gruende.json`, {});
const status = json(`${DATEN}/status.json`, { bis: {}, zurueck: null, stand: null });
const jetzt = Math.floor(Date.now() / 6e4) * 6e4, stand = ortszeit(new Date(jetzt));
const fahrten = new Map(), geladen = new Set();
// Bestehende Tage laden, bevor neue Meldungen eingespielt werden
const lade = (von, bis) => { for (let t = von - TAG; t <= bis + TAG; t += TAG) { const tag = ortszeit(new Date(t)).slice(0, 6); if (!geladen.has(tag)) { geladen.add(tag); for (const f of ladeTag(tag)) fahrten.set(f.id, f); } } };

const start = eva => Math.max((status.bis[eva] ?? jetzt - TAG) - NACHLAUF, jetzt - HISTORIE);
lade(Math.min(...Object.keys(bahnhoefe).map(start)), jetzt + VORSCHAU);
let gelungen = 0;
for (const eva in bahnhoefe) if (await fenster(eva, start(eva), jetzt + VORSCHAU)) { status.bis[eva] = jetzt; gelungen++; }
if (!ok || !gelungen) { console.error('Kein Bahnhof konnte abgerufen werden, es wird nichts gespeichert.'); process.exit(1); }

// Vergangenheit schrittweise auffüllen, bis die Grenze der Quelle erreicht ist
status.zurueck ??= jetzt - TAG;
if (status.ziel === undefined) status.ziel = jetzt - HISTORIE;
const ziel = Math.max(status.ziel, jetzt - HISTORIE);
if (status.zurueck > ziel) {
  const von = Math.max(status.zurueck - SCHRITT, ziel), vorher = fehler;
  lade(von, status.zurueck);
  for (const eva in bahnhoefe) { await fenster(eva, von, status.zurueck); if (fehler - vorher > 10) break; }
  if (fehler - vorher <= 10) status.zurueck = von; else console.error('Rückblick abgebrochen, der nächste Lauf versucht es erneut.');
}

for (const [tag, fs] of Map.groupBy(fahrten.values(), f => f.tag)) sichereTag(tag, fs);
const protokoll = json(`${DATEN}/abrufe.json`, {}), liste = protokoll[stand.slice(0, 6)] ??= [];
if (!liste.includes(stand.slice(6, 8))) liste.push(stand.slice(6, 8));
schreibe(`${DATEN}/abrufe.json`, JSON.stringify(protokoll).replaceAll('],', '],\n') + '\n');
schreibe(`${DATEN}/gruende.json`, JSON.stringify(texte, null, 1) + '\n');
status.stand = stand;
schreibe(`${DATEN}/status.json`, JSON.stringify(status) + '\n');
console.log(`Fertig: ${gelungen}/${Object.keys(bahnhoefe).length} Bahnhöfe, ${abrufe} Abrufe, ${fehler} Fehler, ${fahrten.size} Fahrten im Speicher, Rückblick bis ${ortszeit(new Date(status.zurueck)).slice(0, 6)}.`);
