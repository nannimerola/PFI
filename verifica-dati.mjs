import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const data = read('./dati/posti.json');
const profiles = read('./dati/istituzioni.json');
const sourceRows = data.righe.filter(row => row[4] !== 2);

assert.equal(data.versione, 1);
assert.equal(sourceRows.length, 3956);
for (const [course, institution, region, seats, role, page] of data.righe) {
  const [code, title] = data.corsi[course];
  const [name, key] = data.istituzioni[institution];
  assert.match(code, /^[A-Z]{1,2}\d{2,3}$/);
  assert(title && name && profiles[key]?.tipologia);
  assert.equal(profiles[key].region, data.regioni[region]);
  assert([0, 1, 2].includes(role));
  assert(role === 2 ? seats === null : Number.isInteger(seats) && seats >= 0);
  assert(Number.isInteger(page) && page >= 3 && page <= 579);
}
for (const profile of Object.values(profiles)) {
  const urls = [profile.sitoUfficiale, profile.paginaPFI, profile.fonteTipologia, profile.fonteSedeLegale,
    ...[...profile.sediCorsi, ...profile.orariCalendari].map(item => item.fonte)];
  for (const url of urls.filter(Boolean)) assert.equal(new URL(url).protocol, 'https:');
  for (const item of [...profile.sediCorsi, ...profile.orariCalendari]) {
    assert(item.fonte);
    if (item.anno) assert.match(item.anno, /^20\d{2}\/\d{2}$/);
  }
}
console.log(`${sourceRows.length} righe ministeriali e ${Object.keys(profiles).length} schede verificate.`);
