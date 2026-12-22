import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync, renameSync } from 'node:fs';
export const DATEN = process.env.DATEN_ORDNER ?? 'daten';
const pfad = tag => `${DATEN}/20${tag.slice(0, 2)}/20${tag.slice(0, 2)}-${tag.slice(2, 4)}-${tag.slice(4, 6)}.jsonl`;
export const json = (p, sonst) => existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : sonst;
export function schreibe(p, text) {
  mkdirSync(p.slice(0, p.lastIndexOf('/')), { recursive: true });
  writeFileSync(p + '.tmp', text); renameSync(p + '.tmp', p); // nie halbe Dateien hinterlassen
}
export function ladeTag(tag) {
  const p = pfad(tag); if (!existsSync(p)) return [];
  return readFileSync(p, 'utf8').split('\n').filter(Boolean).map(z => JSON.parse(z));
}
export function sichereTag(tag, fahrten) {
  fahrten.sort((a, b) => (+a.nr - +b.nr) || a.id.localeCompare(b.id));
  schreibe(pfad(tag), fahrten.map(f => JSON.stringify(f)).join('\n') + '\n');
}
export const alleTage = () => !existsSync(DATEN) ? [] : readdirSync(DATEN).filter(j => /^\d{4}$/.test(j)).sort()
  .flatMap(j => readdirSync(`${DATEN}/${j}`).filter(d => /^\d{4}-\d\d-\d\d\.jsonl$/.test(d)).sort().map(d => d.slice(2, 10).replaceAll('-', '')));
