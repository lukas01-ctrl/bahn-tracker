'use strict';
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const zahl = (n, k = 0) => n.toLocaleString('de-DE', { minimumFractionDigits: k, maximumFractionDigits: k });
const proz = (a, b) => b ? zahl(100 * a / b, 1) + ' %' : '–';
const tagText = d => d.slice(8) + '.' + d.slice(5, 7) + '.';
const uhr = t => t.slice(0, 2) + ':' + t.slice(2);
const vor = (d, n) => new Date(Date.parse(d + 'T12:00:00Z') - n * 864e5).toISOString().slice(0, 10);
// Felder einer Fahrt, siehe bauen.mjs
const D = 0, L = 1, ZUG = 2, VON = 3, NACH = 4, AB = 5, ART = 6, V = 7, G = 9;
const lade = p => window.VORSCHAU ? Promise.resolve(window.VORSCHAU[p]) : fetch(p, { cache: 'no-cache' }).then(r => { if (!r.ok) throw Error(p); return r.json(); });
let idx, heute, geladen = {}, sicht = [], anzahl = 50, lauf = 0;

async function start() {
  try { idx = await lade('d/index.json'); } catch { $('stand').textContent = 'Die Daten konnten nicht geladen werden. Bitte die Seite neu laden.'; return; }
  if (!idx.monate.length) { $('stand').textContent = 'Noch keine Daten. Nach dem ersten Abruf erscheinen hier die Fahrten.'; return; }
  const s = idx.stand; heute = `20${s.slice(0, 2)}-${s.slice(2, 4)}-${s.slice(4, 6)}`;
  const alt = (Date.now() - new Date(`${heute}T${uhr(s.slice(6))}:00`)) / 36e5;
  $('stand').innerHTML = `Stand ${tagText(heute)}${heute.slice(0, 4)}, ${uhr(s.slice(6))} Uhr` + (alt > (idx.quelle === 'datensatz' ? 14 : 4) && !window.VORSCHAU ? `. <span class="warn">Seit ${zahl(alt)} Stunden kam kein neuer Abruf.</span>` : '');
  $('csv').innerHTML = idx.monate.toReversed().map(m => `<li><a href="d/suedostbayernbahn-${m}.csv" download>${new Date(m + '-15').toLocaleDateString('de-DE', { month: 'long', year: 'numeric' })}</a></li>`).join('');
  document.querySelectorAll('[data-quelle]').forEach(e => { e.hidden = e.dataset.quelle !== (idx.quelle ?? 'datensatz'); });
  $('inhalt').hidden = false;
  document.querySelector('nav.filter').addEventListener('change', zeichne);
  $('art').addEventListener('change', () => { anzahl = 50; liste(); });
  $('suche').addEventListener('input', () => { anzahl = 50; liste(); });
  $('mehr').addEventListener('click', () => { anzahl += 100; liste(); });
  zeichne();
}
const grenze = () => +$('grenze').value;
// Jede Fahrt gehört in genau eine Klasse.
const klasse = f => f[ART] === 2 ? 'ausfall' : f[ART] === 1 ? 'teil' : f[V] === null ? 'ohne' : f[V] >= grenze() ? 'spaet' : 'puenktlich';
function zaehle(fs) { const z = { n: fs.length, ausfall: 0, teil: 0, ohne: 0, spaet: 0, puenktlich: 0 }; for (const f of fs) z[klasse(f)]++; z.weg = z.ausfall + z.teil; z.gemessen = z.spaet + z.puenktlich; return z; }
const gruppiere = (a, k) => { const m = new Map(); for (const x of a) { const s = k(x); m.has(s) ? m.get(s).push(x) : m.set(s, [x]); } return m; };

async function zeichne() {
  const nr = ++lauf, z = document.querySelector('[name=z]:checked').value;
  const [ab, bis] = z === 'alle' ? ['0', '9'] : z === '0' ? [heute, heute] : z === '1' ? [vor(heute, 1), vor(heute, 1)] : [vor(heute, z - 1), heute];
  const monate = idx.monate.filter(m => m >= ab.slice(0, 7) && m <= bis.slice(0, 7));
  try { await Promise.all(monate.map(async m => geladen[m] ??= await lade(`d/${m}.json`))); } catch { $('stand').textContent = 'Ein Teil der Daten konnte nicht geladen werden. Bitte neu laden.'; }
  if (nr !== lauf) return;
  const im = x => x[0] >= ab && x[0] <= bis;
  const alle = monate.flatMap(m => (geladen[m]?.fahrten ?? []).filter(im)), halte = monate.flatMap(m => (geladen[m]?.halte ?? []).filter(im));
  const wahl = $('linie').value, linien = [...new Set([...alle.map(f => f[L]), wahl].filter(Boolean))].sort((a, b) => a.localeCompare(b, 'de', { numeric: true }));
  $('linie').innerHTML = '<option value="">Alle Linien</option>' + linien.map(l => `<option${l === wahl ? ' selected' : ''}>${esc(l)}</option>`).join('');
  sicht = wahl ? alle.filter(f => f[L] === wahl) : alle; anzahl = 50;
  kennzahlen(); verlauf(ab === bis); gruende(); tabLinien(alle); tabBahnhoefe(wahl ? halte.filter(h => h[2] === wahl) : halte); liste();
}

function kennzahlen() {
  const z = zaehle(sicht), mess = sicht.filter(f => f[ART] !== 2 && f[V] !== null);
  const mittel = mess.length ? mess.reduce((s, f) => s + Math.max(0, f[V]), 0) / mess.length : null;
  const k = (w, t, s) => `<div><b>${w}</b><span>${t}</span><small>${s}</small></div>`;
  $('zahlen').innerHTML = k(proz(z.puenktlich, z.gemessen), 'pünktlich', `unter ${grenze()} Min., ${zahl(z.gemessen)} gemessene Fahrten`)
    + k(zahl(z.spaet), 'verspätet', `von ${zahl(z.n)} beendeten Fahrten`)
    + k(zahl(z.weg), 'ausgefallen', `${zahl(z.ausfall)} ganz, ${zahl(z.teil)} teilweise`)
    + k(mittel === null ? '–' : zahl(mittel, 1) + ' Min.', 'mittlere Verspätung', z.ohne ? `${zahl(z.ohne)} Fahrten ohne Echtzeitdaten` : 'alle Fahrten mit Echtzeitdaten');
}

function verlauf(einTag) {
  const g = gruppiere(sicht, einTag ? f => f[AB].slice(0, 2) : f => f[D]);
  $('verlauf-titel').textContent = einTag ? 'Verspätungen und Ausfälle nach Abfahrtsstunde' : 'Verspätungen und Ausfälle pro Tag';
  let keys = [...g.keys()].sort();
  if (!keys.length) { $('verlauf').innerHTML = '<p class="leise">Für diese Auswahl gibt es keine Fahrten.</p>'; $('verlauf-tab').innerHTML = ''; return; }
  if (einTag) { const a = +keys[0], b = +keys.at(-1); keys = Array.from({ length: b - a + 1 }, (_, i) => String(a + i).padStart(2, '0')); }
  else { const a = keys[0], b = keys.at(-1); keys = []; for (let d = a; d <= b; d = vor(d, -1)) keys.push(d); }
  const w = keys.map(k => ({ k, ...zaehle(g.get(k) ?? []) })), name = k => einTag ? `${+k}–${+k + 1} Uhr` : tagText(k);
  const B = Math.max(300, $('verlauf').clientWidth || 1000), H = 210, li = 34, un = 24, ob = 8, hoch = H - un - ob;
  const roh = Math.max(4, ...w.map(x => x.spaet + x.weg)), st = [1, 2, 5, 10, 20, 25, 50, 100, 200, 500].find(s => roh / s <= 4) ?? 1000, max = Math.ceil(roh / st) * st;
  const sp = (B - li) / w.length, bb = Math.min(24, Math.max(1, sp - 2)), y = v => ob + hoch * (1 - v / max), jede = Math.ceil(w.length * 46 / (B - li));
  const saeule = (x, y0, h, kl, rund) => { if (h <= 0) return ''; const r = rund ? Math.min(4, h, bb / 2) : 0; return `<path class="${kl}" d="M${x},${y0 + h}V${y0 + r}q0,${-r} ${r},${-r}H${x + bb - r}q${r},0 ${r},${r}V${y0 + h}Z"/>`; };
  let s = '';
  for (let v = 0; v <= max; v += st) s += `<line class="${v ? 'gitter' : 'basis'}" x1="${li}" x2="${B}" y1="${y(v)}" y2="${y(v)}"/><text x="${li - 8}" y="${y(v) + 4}" text-anchor="end">${v}</text>`;
  w.forEach((x, i) => {
    const px = li + i * sp + (sp - bb) / 2, h1 = y(0) - y(x.spaet), h2 = y(0) - y(x.weg), luft = h1 && h2 ? 2 : 0;
    s += saeule(px, y(0) - h1, h1, 'r1', !h2) + saeule(px, y(0) - h1 - h2, h2 - luft, 'r2', true);
    if (i % jede === 0) s += `<text x="${li + i * sp + sp / 2}" y="${H - 6}" text-anchor="middle">${einTag ? +x.k + ' Uhr' : tagText(x.k)}</text>`;
    s += `<rect class="treffer" tabindex="0" x="${li + i * sp}" y="${ob}" width="${sp}" height="${hoch}" data-tip="${name(x.k)}\n${x.n} Fahrten\n${x.spaet} verspätet\n${x.ausfall} ausgefallen, ${x.teil} teilweise" aria-label="${name(x.k)}: ${x.n} Fahrten, ${x.spaet} verspätet, ${x.weg} ganz oder teilweise ausgefallen"/>`;
  });
  $('verlauf').innerHTML = `<svg viewBox="0 0 ${B} ${H}" height="${H}" role="group" aria-label="Säulendiagramm">${s}</svg>`;
  const abrufe = k => idx.abrufe[k.slice(2).replaceAll('-', '')]?.length ?? 0;
  $('verlauf-tab').innerHTML = tabelle([einTag ? 'Abfahrt' : 'Tag', '#Fahrten', '#pünktlich', '#verspätet', '#ausgefallen', '#teilweise', '#ohne Echtzeit', ...(einTag ? [] : ['#Stunden erfasst'])],
    w.toReversed().map(x => [name(x.k), x.n, x.puenktlich, x.spaet, x.ausfall, x.teil, x.ohne, ...(einTag ? [] : [abrufe(x.k)])]));
}
const tabelle = (kopf, zeilen) => `<table><thead><tr>${kopf.map(k => `<th scope="col"${k[0] === '#' ? ' class="zahl"' : ''}>${k.replace(/^#/, '')}</th>`).join('')}</tr></thead><tbody>${zeilen.map(z => `<tr>${z.map((x, i) => `<td class="${kopf[i][0] === '#' ? 'zahl eng' : kopf[i][0] === '!' ? 'eng' : ''}">${esc(x)}</td>`).join('')}</tr>`).join('')}</tbody></table>`.replaceAll('col">!', 'col">');
const grundText = c => c === null ? 'Kein Grund gemeldet' : idx.gruende[c] ?? `Unbekannter Grund (Code ${c})`;

function gruende() {
  const g = [...gruppiere(sicht.filter(f => ['spaet', 'ausfall', 'teil'].includes(klasse(f))), f => grundText(f[G]))]
    .map(([t, fs]) => { const z = zaehle(fs); return { t, a: z.spaet, b: z.weg, n: fs.length }; })
    .sort((a, b) => (a.t === grundText(null)) - (b.t === grundText(null)) || b.n - a.n);
  const max = Math.max(1, ...g.map(x => x.n));
  const zeile = x => `<div class="grund" data-tip="${esc(x.t)}\n${x.a} verspätet\n${x.b} ausgefallen"><span>${esc(x.t)}</span><div class="balken">${x.a ? `<i class="q1" style="width:${98 * x.a / max}%"></i>` : ''}${x.b ? `<i class="q2" style="width:${98 * x.b / max}%"></i>` : ''}</div><span>${x.n}</span></div>`;
  $('gruende').innerHTML = !g.length ? '<p class="leise">Keine Verspätungen oder Ausfälle in dieser Auswahl.</p>'
    : g.slice(0, 12).map(zeile).join('') + (g.length > 12 ? `<details><summary>${g.length - 12} weitere Gründe</summary>${g.slice(12).map(zeile).join('')}</details>` : '');
}
function tabLinien(alle) {
  const g = [...gruppiere(alle, f => f[L])].sort((a, b) => a[0].localeCompare(b[0], 'de', { numeric: true }));
  $('linien').innerHTML = tabelle(['!Linie', '#Fahrten', '#pünktlich', '#verspätet', '#ausgefallen'], g.map(([l, fs]) => { const z = zaehle(fs); return [l, z.n, proz(z.puenktlich, z.gemessen), z.spaet, z.weg]; }));
}
function tabBahnhoefe(halte) {
  const m = new Map();
  for (const [, e, , n, x, g, s, sp] of halte) { const o = m.get(e) ?? { n: 0, x: 0, g: 0, s: 0, sp: 0 }; o.n += n; o.x += x; o.g += g; o.s += s; o.sp += sp; m.set(e, o); }
  const r = [...m].filter(([, o]) => o.g >= 5).sort((a, b) => b[1].sp / b[1].g - a[1].sp / a[1].g || b[1].s / b[1].g - a[1].s / a[1].g).slice(0, 12);
  $('bahnhoefe').innerHTML = r.length ? tabelle(['Bahnhof', '#Halte', '#verspätet', '#im Mittel'], r.map(([e, o]) => [idx.namen[e], o.n, proz(o.sp, o.g), zahl(o.s / o.g, 1) + ' Min.'])) : '<p class="leise">Noch zu wenige Messwerte.</p>';
}
function liste() {
  const a = $('art').value, q = $('suche').value.trim().toLowerCase();
  const ok = f => { const k = klasse(f); return (!a || (a === 'v' ? k === 'spaet' : a === 'a' ? k === 'ausfall' || k === 'teil' : k === 'spaet' || k === 'ausfall' || k === 'teil')) && (!q || `${f[ZUG]} ${f[L]} ${f[VON]} ${f[NACH]} ${grundText(f[G])}`.toLowerCase().includes(q)); };
  const r = sicht.filter(ok).sort((x, y) => (y[D] + y[AB]).localeCompare(x[D] + x[AB]));
  const lage = f => f[ART] === 2 ? 'ausgefallen' : (f[ART] === 1 ? 'Teilausfall' + (f[V] ? ', ' : '') : '') + (f[V] === null ? (f[ART] ? '' : 'ohne Echtzeit') : f[V] === 0 && f[ART] ? '' : (f[V] > 0 ? '+' : '') + f[V] + ' Min.');
  $('fahrten').innerHTML = r.length ? tabelle(['!Tag', '!Ab', '!Linie', '!Zug', 'Strecke', '!Ergebnis', 'Gemeldeter Grund'], r.slice(0, anzahl).map(f => [tagText(f[D]), uhr(f[AB]), f[L], f[ZUG], `${f[VON]} – ${f[NACH]}`, lage(f), f[G] === null ? '' : grundText(f[G])])) : '<p class="leise">Keine passenden Fahrten.</p>';
  $('mehr').hidden = r.length <= anzahl;
}
function tip(e) {
  const z = e.target.closest?.('[data-tip]'), t = $('tip'); if (!z) { t.hidden = true; return; }
  t.textContent = z.dataset.tip; t.hidden = false;
  const b = z.getBoundingClientRect(), x = e.clientX ?? b.left + b.width / 2, y = e.clientY ?? b.top;
  t.style.left = Math.max(8, Math.min(x + 14, innerWidth - t.offsetWidth - 8)) + 'px'; t.style.top = Math.max(8, y - t.offsetHeight - 10) + 'px';
}
document.addEventListener('pointermove', tip); document.addEventListener('focusin', tip);
document.addEventListener('focusout', () => { $('tip').hidden = true; });
let warte; addEventListener('resize', () => { clearTimeout(warte); warte = setTimeout(() => idx?.monate.length && zeichne(), 200); });
start();
