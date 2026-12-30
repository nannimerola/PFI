import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

// Run the actual catalog and note-selection functions from the published HTML.
const html=fs.readFileSync(new URL('./index.html',import.meta.url),'utf8');
const data=html.match(/<script id="pfi-catalog-data" type="application\/json">(.*?)<\/script>/s)[1];
const piece=(start,end)=>html.slice(html.indexOf(start),html.indexOf(end,html.indexOf(start)));
const context=vm.createContext({byId:()=>({textContent:data}),codingKinds:['lm','ls'],console,
  knownThresholds:new Map(),classes:{},pickerKinds:['lm','ls','vo','afam','diploma']});
vm.runInContext(piece('const catalog =','const normalize =')+piece('const vo =','const isClassCode')+
  piece('function rules(','function formatDegree')+piece('function exactVoInChunk(','const ownedCredits =')+
  piece('function creditChecks(','function creditResult(')+piece('function titleCheck(','function showAccessPreview(')+
  'globalThis.api={catalog,proseTitleEntries,studyNotes,titleOptions,rules,directA034Vo,creditChecks,titleCheck};',context);
const api=context.api;
const input=(degree,code='A034')=>({code,degree,studyTitle:'vo',title:'vo'});
for(const name of ['Chimica','chimica','Chimica industriale','Chimica e tecnologia farmaceutiche','Ingegneria chimica','Ingegneria delle tecnologie industriali - indirizzo chimico']){
  assert(api.directA034Vo('A034',name,'vo'));
  assert.equal(api.studyNotes('A034',name,'vo').length,0);
  assert.equal(api.creditChecks(input(name)).length,0);
  assert.equal(api.titleCheck(input(name)).state,'ok');
}
for(const name of ['Chimica e farmacia','Farmacia','Scienze della produzione animale']) {
  assert(!api.directA034Vo('A034',name,'vo'));
  assert.match(api.studyNotes('A034',name,'vo').join(' '),/1986\/1987/);
  assert.match(api.creditChecks(input(name)).map(r=>r.label).join(' '),/1986\/1987/);
}
for(const name of ['Scienze biologiche','Scienze naturali']) {
  assert.match(api.studyNotes('A034',name,'vo').join(' '),/1993\/1994/);
  assert.match(api.creditChecks(input(name)).map(r=>r.label).join(' '),/1993\/1994/);
}
assert.equal(api.studyNotes('A028','Chimica','vo').length,0);
assert.equal(api.studyNotes('A050','Chimica','vo').length,0);
assert(api.titleOptions('A034','LM54','lm'));
assert(api.titleOptions('A034','LS62','ls'));
assert(api.titleOptions('A018','LM78','lm'));
assert(api.titleOptions('A021','LM80','lm'));
let cases=0,ambiguous=0;
for(const item of api.catalog.titleIndex.filter(x=>x.type==='vo')) for(const {r:row} of item.entries){
  if(!row.corrente)continue;
  cases++;assert(api.titleOptions(row.codice,item.name,'vo'));
  if(!api.proseTitleEntries(row,item.name,'vo').length)ambiguous++;
}
console.log(`${cases} corrispondenze titolo VO/classe conservate; ${ambiguous} rimandano a verifica manuale. Test note A034 e regressioni superati.`);
