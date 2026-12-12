"use strict";

let PFI_DETAILS = {};
let PFI_ADDRESSES = {};
let PFI_BANDO_SITES = { fonti: [] };
const searchButton = document.querySelector("#searchBtn");
const dataStatus = document.querySelector("#dataStatus");
searchButton.disabled = true;
dataStatus.textContent = "Caricamento dei dati…";

async function readJson(path) {
  const response = await fetch(path, { cache: "no-cache" });
  if (!response.ok) throw new Error("Dati indisponibili");
  return response.json();
}

async function loadSearch() {
  const details = readJson("../dati/istituzioni.json").catch(() => null);
  const addresses = readJson("../dati/indirizzi.json").catch(() => ({}));
  const bandoSites = readJson("dati/sedi-bando.json").catch(() => null);
  try {
    const data = await readJson("../dati/posti.json");
    if (data.versione !== 1 || !Array.isArray(data.righe) || !data.righe.length) {
      throw new Error("Formato dati non valido");
    }
    let center = null;
    const rows = data.righe.map(([courseId, institutionId, regionId, seats, role, page]) => {
      const [code, title] = data.corsi[courseId];
      const [name, profile] = data.istituzioni[institutionId];
      if (role !== 2) {
        center = { courseId, regionId, page, name, seats, isLead: role === 1, aggregates: 0 };
      }
      // The export keeps each aggregate immediately after its authorizing row.
      const matches = center && center.courseId === courseId && center.regionId === regionId && center.page === page;
      if (role === 2 && matches) center.aggregates++;
      return [code, title, name, data.regioni[regionId], seats, role, page, profile, matches ? center : null];
    });
    PFI_DETAILS = await details || {};
    PFI_ADDRESSES = await addresses;
    const officialSites = await bandoSites;
    if (Array.isArray(officialSites?.fonti)) PFI_BANDO_SITES = officialSites;
    avviaRicerca(rows);
    searchButton.disabled = false;
    if (!officialSites) dataStatus.append(" Sedi da bando temporaneamente indisponibili.");
    if (!Object.keys(PFI_DETAILS).length) dataStatus.append(" Schede delle istituzioni temporaneamente indisponibili.");
  } catch {
    dataStatus.textContent = "Impossibile caricare i dati. Ricarica la pagina per riprovare.";
    document.querySelector("#results").textContent = "Dati temporaneamente indisponibili.";
  }
}

loadSearch();

function avviaRicerca(DATA) {

(()=>{const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
let rows=DATA.map(a=>({cdc:a[0],descrizione:a[1],universita:a[2],regione:a[3],posti:a[4],tipo:a[5],pagina:a[6],detailId:a[7],center:a[8]})),mode="cdc";
const regions=[...new Set(rows.map(x=>x.regione).filter(Boolean))].sort((a,b)=>a.localeCompare(b,"it"));
function norm(s){return (s||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]/g,"")}
function incomplete(s){return /(?:\bdi|\bdel|\bdella|\bdegli|\bof|^universita degli studi$|^universita degli studi di$|^universita per stranieri di$|^conservatorio di musica di$|^accademia di belle arti di)$/i.test((s||"").toLowerCase().trim())}
function quality(row){return incomplete(row.universita)}
const repeatGroups=[
{cdc:"B015",institution:"Università Telematica E-CAMPUS",region:"Campania",pages:[134],seats:[5,10]},
{cdc:"B015",institution:"Università Telematica E-CAMPUS",region:"Lazio",pages:[247,248],seats:[10,2]},
{cdc:"AI55",institution:"Conservatorio di Musica D’Alessandria",region:"Piemonte",pages:[355],seats:[10,10]},
{cdc:"A009",institution:"Università Telematica E-CAMPUS",region:"Piemonte",pages:[374,375],seats:[7,5]},
{cdc:"B015",institution:"Università Telematica E-CAMPUS",region:"Piemonte",pages:[386],seats:[10,20]},
{cdc:"A054",institution:"Università Telematica E-CAMPUS",region:"Sicilia",pages:[488],seats:[8,6]},
...["A001","A011","A012","A013","A023"].map(cdc=>({cdc,institution:"Università degli Studi di Roma UnitelmaSapienza",region:"Lazio",pages:[226,227],seats:[10,10]}))
];
for(const group of repeatGroups){group.id=group.cdc+"|"+norm(group.institution)+"|"+norm(group.region);for(const row of rows){if(row.cdc===group.cdc&&norm(row.universita)===norm(group.institution)&&row.regione===group.region&&group.pages.includes(row.pagina)&&row.tipo!==2&&group.seats.includes(row.posti))row.repeatInfo=group}}
 function isInstitutionName(name){const s=(name||"").trim();if(!s||/^(?:[A-Z]{1,3}\d{2,3})(?:-FI)?\b/.test(s)||/^\([^)]*\)$/.test(s))return false;return /^(?:universit[aà]|politecnico|conservatorio|accademia|istituto\b|scuola superiore|libera universit[aà]|link campus|e-campus|ecampus)/i.test(s)}
 const searchRows = attachAggregates(rows);
 const institutionRows=rows.filter(x=>isInstitutionName(x.universita));
 const cdcByLabel = new Map();
 let searchRevision = 0;
 let lastRows = null;
let searchCriteria = [];
 let includeAggregates = false;
const institutionFilterGroups = [
  {master:"natureAll", fields:["naturePublic","naturePrivate","natureTelematic"], values:["pubbliche","private","telematiche"], labels:["Pubbliche (statali e regionali)","Private non telematiche","Università telematiche"]},
  {master:"typeAll", fields:["typeUniversity","typeAfam"], values:["universita","afam"], labels:["Università e politecnici","Istituzioni AFAM"]}
];
function readInstitutionFilters() {
  return institutionFilterGroups.map(g => g.fields.map((id,i)=>$("#"+id).checked ? g.values[i] : null).filter(Boolean));
}
let appliedInstitutionFilters = institutionFilterGroups.map(g=>g.values.slice());
function matchesInstitution(id, filters = appliedInstitutionFilters) {
  const classification = PFI_DETAILS[id]?.tipologia;
  const classes = {
    "Università statale":["pubbliche","universita"],
    "Università non statale riconosciuta":["private","universita"],
    "Università telematica non statale":["telematiche","universita"],
    "AFAM statale":["pubbliche","afam"],
    "AFAM pubblico regionale":["pubbliche","afam"],
    "AFAM non statale riconosciuto":["private","afam"]
  };
  const entry = classes[classification];
  if (!entry) return filters.every((f,i)=>f.length===institutionFilterGroups[i].values.length);
  return filters[0].includes(entry[0]) && filters[1].includes(entry[1]);
}
function syncInstitutionMasters() {
  for (const g of institutionFilterGroups) {
    const count = g.fields.filter(id=>$("#"+id).checked).length;
    const master = $("#"+g.master);
    master.checked = count===g.fields.length;
    master.indeterminate = count>0 && count<g.fields.length;
  }
}
function setInstitutionFilters(filters) {
  institutionFilterGroups.forEach((g,i)=>g.fields.forEach((id,j)=>{$("#"+id).checked=filters[i].includes(g.values[j]);}));
  syncInstitutionMasters();
}
function resetInstitutionFilters() {
  const all = institutionFilterGroups.map(g=>g.values.slice());
  setInstitutionFilters(all);
  appliedInstitutionFilters = all;
}
function bindInstitutionFilters() {
  for (const g of institutionFilterGroups) {
    $("#"+g.master).onchange=()=>{g.fields.forEach(id=>{$("#"+id).checked=$("#"+g.master).checked;});syncInstitutionMasters();updateInstitutionOptions();};
    for (const id of g.fields) $("#"+id).onchange=()=>{syncInstitutionMasters();updateInstitutionOptions();};
  }
  syncInstitutionMasters();
}
function describeInstitutionFilters(i) {
  const group=institutionFilterGroups[i], selected=appliedInstitutionFilters[i];
  return selected.length===group.values.length ? "Tutte" : group.values.filter(v=>selected.includes(v)).map(v=>group.labels[group.values.indexOf(v)]).join(", ") || "Nessuna";
}
function encodeInstitutionFilters(i) {
  const selected=appliedInstitutionFilters[i];
  return selected.length===institutionFilterGroups[i].values.length ? "" : selected.join(",") || "nessuna";
}
function decodeInstitutionFilters(i, value) {
  const all=institutionFilterGroups[i].values;
  return value===null ? all.slice() : all.filter(v=>value.split(",").includes(v));
}
function visiblePartners(row, filters=appliedInstitutionFilters) {
  return row.partners.filter(name=>matchesInstitution(row.partnerProfiles.get(name),filters));
}

function showCriteria(selectedInstitution = "") {
  const area = $("#resultCriteria");
  if (!area) return;
  const criteria = selectedInstitution ? [...searchCriteria, ["Istituzione aperta", selectedInstitution]] : searchCriteria;
  area.dataset.criteria = JSON.stringify(criteria);
  area.textContent = criteria.map(([label, value]) => label + ": " + value).join(" · ");
  area.hidden = !criteria.length;
}


function populateCdcOptions() {
  const titlesByCode = new Map();
  for (const { cdc, descrizione } of rows) {
    if (!titlesByCode.has(cdc)) titlesByCode.set(cdc, new Map());
    const titles = titlesByCode.get(cdc);
    const title = descrizione.trim().replace(/^\.\s*/, "").replace(/\s+/g, " ");
    if (title) titles.set(title, (titles.get(title) || 0) + 1);
  }
  for (const cdc of [...titlesByCode.keys()].sort()) {
    const titles = [...titlesByCode.get(cdc)].sort((a, b) => b[1] - a[1]);
    const title = titles[0]?.[0];
    const label = title ? cdc + " — " + title : cdc;
    const option = document.createElement("option");
    option.value = label;
    $("#cdcList").appendChild(option);
    cdcByLabel.set(label.toUpperCase(), cdc);
  }
}

function selectedCdc() {
  const input = $("#cdc").value.trim().toUpperCase();
  return cdcByLabel.get(input) || input.replace(/-FI$/, "");
}

function syncInstitutionFilter() {
  const institution = $("#university");
  institution.disabled = Boolean($("#uniRegion").value);
  if (institution.disabled) institution.value = "";
}

function updateInstitutionOptions() {
  const select = $("#university");
  const previous = select.value;
  const term = norm($("#institutionText").value);
  const filters=readInstitutionFilters();
  const candidates = ($("#onlyHolders").checked ? searchRows : institutionRows)
    .filter(row => matchesInstitution(row.detailId,filters));
  const groups = new Map();
  for (const region of regions) groups.set(region, new Map());
  for (const row of candidates) {
    if (isInstitutionName(row.universita) && (!term || norm(row.universita).includes(term))) groups.get(row.regione)?.set(norm(row.universita), row.universita);
  }
  select.innerHTML = '<option value="">Tutte le istituzioni</option>';
  for (const [region, institutions] of groups) {
    if (!institutions.size) continue;
    const group = document.createElement("optgroup");
    group.label = region;
    for (const name of [...institutions.values()].sort((a, b) => a.localeCompare(b, "it"))) {
      const option = document.createElement("option");
      option.value = JSON.stringify([name, region]);
      option.textContent = name + " — " + region;
      group.appendChild(option);
    }
    select.appendChild(group);
  }
  if ([...select.options].some(option => option.value === previous)) select.value = previous;
}

 function options(){populateCdcOptions();updateInstitutionOptions();for(const id of ["region","uniRegion"]){const old=$("#"+id).value;$("#"+id).innerHTML='<option value="">Tutte le regioni</option>'+regions.map(r=>'<option>'+r+'</option>').join("");$("#"+id).value=old}}
 const insts=new Set(institutionRows.map(x=>norm(x.universita)+"|"+norm(x.regione))),cdcs=new Set(rows.map(x=>x.cdc));
 $("#dataStatus").textContent=rows.length.toLocaleString("it-IT")+" righe del database · "+cdcs.size+" CDC · "+insts.size+" coppie istituzione-regione. Gli asterischi rimandano alle note sulle righe da verificare.";
const capitalsByRegion={
"Abruzzo":["Chieti","L'Aquila","Pescara","Teramo"],
"Basilicata":["Matera","Potenza"],
"Calabria":["Catanzaro","Cosenza","Crotone","Reggio Calabria","Vibo Valentia"],
"Campania":["Avellino","Benevento","Caserta","Napoli","Salerno"],
"Emilia-Romagna":["Bologna","Cesena","Ferrara","Forlì","Modena","Parma","Piacenza","Ravenna","Reggio Emilia","Rimini"],
"Friuli-Venezia Giulia":["Gorizia","Pordenone","Trieste","Udine"],
"Lazio":["Frosinone","Latina","Rieti","Roma","Viterbo"],
"Liguria":["Genova","Imperia","La Spezia","Savona"],
"Lombardia":["Bergamo","Brescia","Como","Cremona","Lecco","Lodi","Mantova","Milano","Monza","Pavia","Sondrio","Varese"],
"Marche":["Ancona","Ascoli Piceno","Fermo","Macerata","Pesaro","Urbino"],
"Molise":["Campobasso","Isernia"],
"Piemonte":["Alessandria","Asti","Biella","Cuneo","Novara","Torino","Verbania","Vercelli"],
"Puglia":["Andria","Bari","Barletta","Brindisi","Foggia","Lecce","Taranto","Trani"],
"Sardegna":["Cagliari","Carbonia","Iglesias","Lanusei","Nuoro","Olbia","Oristano","Sanluri","Sassari","Tempio Pausania","Tortolì","Villacidro"],
"Sicilia":["Agrigento","Caltanissetta","Catania","Enna","Messina","Palermo","Ragusa","Siracusa","Trapani"],
"Trentino-Alto Adige":["Bolzano","Trento"],
"Toscana":["Arezzo","Carrara","Firenze","Grosseto","Livorno","Lucca","Massa","Pisa","Pistoia","Prato","Siena"],
"Umbria":["Perugia","Terni"],
"Valle d'Aosta":["Aosta"],
"Veneto":["Belluno","Padova","Rovigo","Treviso","Venezia","Verona","Vicenza"]
};
function populateOrigins(){const select=document.querySelector("#origin");for(const [region,cities] of Object.entries(capitalsByRegion)){const group=document.createElement("optgroup");group.label=region;for(const city of cities){const option=document.createElement("option");option.value=city+"|"+region;option.textContent=city;group.appendChild(option)}select.appendChild(group)}}
const city={"colleferro":[41.728,13.004],"roma":[41.9028,12.4964],"l'aquila":[42.3498,13.3995],"aquila":[42.3498,13.3995],"teramo":[42.6612,13.699],"pescara":[42.4618,14.2161],"bologna":[44.4949,11.3426],"ferrara":[44.8381,11.6198],"modena":[44.6471,10.9252],"parma":[44.8015,10.3279],"trieste":[45.6495,13.7768],"udine":[46.0712,13.2346],"milano":[45.4642,9.19],"camerino":[43.1388,13.0689],"torino":[45.0703,7.6869],"bari":[41.1171,16.8719],"foggia":[41.4621,15.5444],"lecce":[40.3515,18.175],"cagliari":[39.2238,9.1217],"sassari":[40.7259,8.5557],"catania":[37.5079,15.083],"messina":[38.1938,15.554],"palermo":[38.1157,13.3615],"firenze":[43.7696,11.2558],"siena":[43.3188,11.3308],"pisa":[43.7228,10.4017],"perugia":[43.1107,12.3908],"venezia":[45.4408,12.3155],"padova":[45.4064,11.8768],"napoli":[40.8518,14.2681],"salerno":[40.6824,14.7681],"cosenza":[39.2983,16.253],"reggio calabria":[38.1113,15.6473],"catanzaro":[38.9098,16.5877],"vibo valentia":[38.6762,16.1009],"roma":[41.9028,12.4964],"bergamo":[45.6983,9.6773],"brescia":[45.5416,10.2118],"pavia":[45.1847,9.1582],"como":[45.8081,9.0852],"verona":[45.4384,10.9916],"vicenza":[45.5455,11.5354],"trento":[46.0748,11.1217],"aosta":[45.7375,7.3201]};
const cityCoords=Object.fromEntries(Object.entries(city).map(([name,coords])=>[norm(name),coords]));
function attachAggregates(rows) {
  let parent;
  for (const row of rows) {
    if (row.tipo !== 2) {
      parent = row;
      row.partners = [];
      row.partnerProfiles = new Map();
    } else if (parent && row.center && parent.cdc === row.cdc && parent.regione === row.regione &&
        parent.pagina === row.pagina && norm(parent.universita) === norm(row.center.name) &&
        !parent.partners.some(name => norm(name) === norm(row.universita))) {
      parent.partners.push(row.universita);
      parent.partnerProfiles.set(row.universita, row.detailId);
    }
  }
  return rows.filter(row => row.tipo !== 2);
}

function courseSites(row) {
  const official = PFI_BANDO_SITES.fonti.find(item =>
    item.chiavi.includes(norm(row.universita)) && Object.hasOwn(item.sedi, row.regione)
  );
  if (official) {
    const extra = official.eccezioni.filter(item => item.regione === row.regione && item.cdc.includes(row.cdc));
    return [...official.sedi[row.regione], ...extra.map(item => item.sede)]
      .map(site => ({ ...site, source: official.fonte }));
  }
  const locations = new Map();
  for (const entry of PFI_DETAILS[row.detailId]?.sediCorsi || []) {
    if (entry.anno !== "2026/27" || !entry.fonte?.startsWith("https://") ||
        /art\.?\s*13/i.test(entry.percorsi || "")) continue;
    for (const address of entry.sedi || []) {
      const [city, street = ""] = address.split(/\s+[—–-]\s+/, 2);
      const name = city.replace(/\s*\([A-Z]{2}\)\s*$/, "").trim();
      if (name) locations.set(norm(name + "|" + street), { name, street, source: entry.fonte });
    }
  }
  return [...locations.values()];
}

function distanceSite(row) {
  const sites = courseSites(row);
  if (sites.length !== 1 || !/\d/.test(sites[0].street)) return null;
  const site = sites[0];
  const known = PFI_ADDRESSES[row.detailId];
  if (!site.coords && known && norm(known.name) === norm(site.name) && norm(known.street) === norm(site.street)) {
    return { ...site, coords: known.coords };
  }
  return site;
}

function sourceLink(url, label) {
  return url?.startsWith("https://") ?
    " <a class='small' href='" + esc(url).replace(/'/g, "&#39;") +
    "' target='_blank' rel='noopener noreferrer'>" + label + "</a>" : "";
}

function renderCourseSite(row) {
  const sites = courseSites(row);
  const officialPage = norm(row.universita).startsWith("unicamillus") && row.regione === "Lazio"
    ? "https://unicamillus.org/corsi/formazione-insegnanti/60-30-cfu-dpcm/"
    : PFI_DETAILS[row.detailId]?.paginaPFI;
  if (!sites.length) return "<span class='statusTag betaSiteTag pending'>Sede da confermare</span><span class='printOnly'>Sede da confermare</span>" + sourceLink(officialPage, "Pagina ufficiale");
  if (sites.length === 1) {
    const site = sites[0];
    const confirmed = /\d/.test(site.street);
    return "<span class='statusTag betaSiteTag " + (confirmed?"confirmed":"pending") + "'>" +
      (confirmed?"Sede confermata":"Indirizzo da confermare") + "</span><span class='sedeText'>" +
      esc(site.name + (confirmed ? " · " + site.street : "")) + "</span>" +
      sourceLink(site.source, "Fonte");
  }
  return "<span class='statusTag pending'>Sede da confermare</span> – " + esc([...new Set(sites.map(site => site.name))].join(", ")) +
    sourceLink(sites[0].source, "Verifica le sedi");
}

function renderPartners(row) {
  const partners = visiblePartners(row);
  if (row.tipo !== 1 || !partners.length) return "";
  const state = includeAggregates ? " open" : "";
  const count = partners.length;
  const names = partners.map(name => {
    const id = row.partnerProfiles.get(name);
    return '<li><button type="button" class="pfiInstitution aggregateInstitution" data-pfi-id="' + esc(id || "") +
      '" data-partner-name="' + esc(name) + '" data-capofila="' + esc(row.universita) +
      '" data-cdc="' + esc(row.cdc) + '" data-region="' + esc(row.regione) +
      '">' + esc(name) + '</button></li>';
  }).join("");
  return "<details class='aggregateDetails'" + state + "><summary>" +
    "<span class='showAggregates'>Mostra aggregate</span><span class='hideAggregates'>Nascondi aggregate</span> (" +
    count + ")</summary><ul>" + names + "</ul></details>";
}

const addressQueries = new Map();
const addressQueue = [];
let activeAddressQueries = 0;
function runAddressQueue() {
  while (activeAddressQueries < 4 && addressQueue.length) {
    const next = addressQueue.shift();
    activeAddressQueries++;
    next().finally(() => { activeAddressQueries--; runAddressQueue(); });
  }
}

function matchesStreet(result, requested) {
  const split = requested.match(/^(.*?)(?:\s+(\d+[a-z]?(?:\/\d+[a-z]?)?))?$/i);
  const street = norm(split[1].replace(/\bVIII\b/gi, "8"));
  const resultStreet = norm((result.street || result.name || "").replace(/\bVIII\b/gi, "8"));
  if (street !== resultStreet) return false;
  if (!split[2]) return true;
  const number = norm(result.housenumber || "");
  return number === norm(split[2]) || split[2].split("/").some(part => norm(part) === number);
}

async function geocodeAddress(site, region) {
  const params = new URLSearchParams({ q: site.street + ", " + site.name + ", Italia", countrycode: "IT", limit: "6" });
  try {
    const response = await fetch("https://photon.komoot.io/api/?" + params, { signal: AbortSignal.timeout(3500) });
    if (!response.ok) return null;
    const { features } = await response.json();
    const match = features?.find(({ properties: p }) => p &&
      norm(p.countrycode || "") === "it" &&
      [p.city, p.locality, p.district].some(place => norm(place || "") === norm(site.name)) &&
      norm(p.state || "") === norm(region) && matchesStreet(p, site.street));
    const [lon, lat] = match?.geometry?.coordinates || [];
    return Number.isFinite(lat) && Number.isFinite(lon) ? [lat, lon] : null;
  } catch { return null; }
}

function locateSite(site, region) {
  if (Array.isArray(site.coords) && site.coords.length === 2 && site.coords.every(Number.isFinite)) {
    return site.coords;
  }
  const key = [region, norm(site.name), norm(site.street || "")].join("|");
  if (!addressQueries.has(key)) {
    const point = new Promise(resolve => {
      addressQueue.push(async () => {
        let coords = null;
        try {
          coords = site.street ? await geocodeAddress(site, region)
            : cityCoords[norm(site.name)] || await geocode(site.name, region, true);
        } catch { /* The address remains ungeocoded. */ }
        resolve(coords);
      });
      runAddressQueue();
    });
    addressQueries.set(key, point);
    point.then(coords => { if (!coords) addressQueries.delete(key); });
  }
  return addressQueries.get(key);
}

function distance(a, b) {
  const rad = n => n * Math.PI / 180;
  const dLat = rad(b[0] - a[0]);
  const dLon = rad(b[1] - a[1]);
  const v = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLon / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(v)));
}

async function filterByDistance(rows, origin, radius) {
  const ranked = await Promise.all(rows.map(async row => {
    const site = distanceSite(row);
    if (!site) return null;
    const point = await locateSite(site, row.regione);
    return point ? { ...row, distance: distance(origin, point) } : null;
  }));
  const matched = ranked.filter(Boolean);
  return {
    selected: matched.filter(row => row.distance <= radius).sort((a, b) => a.distance - b.distance),
    unlocated: rows.length - matched.length
  };
}

async function geocode(cityName,regionName,requireRegion=false){const params=new URLSearchParams({name:requireRegion?cityName:cityName+", "+regionName,countryCode:"IT",count:"10",language:"it",format:"json"});try{const r=await fetch("https://geocoding-api.open-meteo.com/v1/search?"+params,{signal:AbortSignal.timeout(4500)});if(r.ok){const j=await r.json(),results=(j.results||[]).filter(x=>x.country_code==="IT");const exact=results.find(x=>norm(x.admin1||"")===norm(regionName));const chosen=exact||(!requireRegion&&results[0]);if(chosen)return[+chosen.latitude,+chosen.longitude]}}catch(e){}if(requireRegion)return null;try{const q=cityName+", "+regionName+", Italia",r=await fetch("https://nominatim.openstreetmap.org/search?format=jsonv2&limit=3&country=Italia&q="+encodeURIComponent(q));if(!r.ok)return null;const a=await r.json();const best=a.find(x=>norm(x.display_name||"").includes(norm(regionName)))||a[0];return best?[+best.lat,+best.lon]:null}catch(e){return null}}
function esc(s){return String(s??"—").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]))}
 function render(arr,emptyMessage="Nessuna istituzione universitaria trovata con i criteri selezionati."){ lastRows=arr; window.PfiBeta.beginResults(); $("#resultTitle").textContent=mode==="cdc"?"Università e posti per CDC":"Istituzioni trovate";const total=arr.filter(x=>x.tipo!==2&&!x.repeatInfo).reduce((s,x)=>s+(Number(x.posti)||0),0),alerts=[...new Map(arr.filter(x=>x.repeatInfo).map(x=>[x.repeatInfo.id,x.repeatInfo])).values()];$("#resultSummary").textContent=arr.length?arr.length.toLocaleString("it-IT")+" righe · "+total.toLocaleString("it-IT")+(alerts.length?" posti nelle righe senza avviso":" posti riportati"):"";$("#duplicateNote").innerHTML=alerts.length?"<strong>⚠ Nota sui posti:</strong> "+alerts.map(g=>"<span>"+esc(g.cdc)+" - "+esc(g.institution)+" ("+esc(g.region)+"): possibile doppia occorrenza nell’Allegato A ("+g.seats.join(" e ")+"; pagg. "+g.pages.join(" e ")+ "). Verificare il decreto.</span>").join("<br>")+"<br>Le righe con asterisco sono riportate separatamente e i relativi posti sono esclusi dal riepilogo.":"";$("#duplicateNote").classList.toggle("hidden",!alerts.length);if(!arr.length){$("#results").innerHTML='<div class="empty">'+esc(emptyMessage)+'</div>';return}
 let cols=mode==="cdc"?["cdc","descrizione","universita","regione","sede","posti","tipo","distanza","avviso","pagina"]:["universita","regione","sede","cdc","descrizione","posti","tipo","avviso","pagina"];
 let heads={cdc:"CDC",descrizione:"Denominazione",universita:"Università / istituzione",regione:"Regione dei posti autorizzati",sede:"Sede delle lezioni in presenza",posti:"Posti",tipo:"Nel decreto",distanza:"Distanza",avviso:"Controllo",pagina:"Pagina"};
 const printHeads = {universita:"Istituzione",regione:"Regione",sede:"Sede in presenza",tipo:"Ruolo",distanza:"Km",avviso:"Controllo",pagina:"Pag."};
 let html="<table><colgroup>"+cols.map(c=>"<col data-column='"+c+"'>").join("")+"</colgroup><thead><tr>"+
   cols.map(c=>"<th scope='col'>"+(printHeads[c]?
     "<span class='screenOnly'>"+heads[c]+"</span><span class='printOnly'>"+printHeads[c]+"</span>":heads[c])+
   "</th>").join("")+"</tr></thead><tbody>";
 for(const x of arr){html+="<tr>"+cols.map(c=>{if(c==="tipo"){
      return "<td>"+(x.tipo===1?"Istituzione capofila":"Istituzione")+renderPartners(x)+"</td>";
    }if(c==="posti"){
      return "<td><strong class='seatNumber'>"+esc(x.posti)+(x.repeatInfo?"*":"")+"</strong>"+(x.tipo===1 && x.center?.aggregates?"<strong class='sharedSeats'><span class='screenOnly'><span class='statusTag shared'>Posti del centro</span> Posti assegnati al centro. La capofila li ripartisce tra le aggregate che attivano il percorso.</span><span class='printOnly'>†</span></strong>":"")+"</td>";
    }if(c==="sede")return "<td>"+renderCourseSite(x)+"</td>";if(c==="avviso")return "<td>"+(x.repeatInfo?"<span class='badge alert'>Possibile doppia occorrenza · "+(x.repeatInfo.pages.length===1?"p. ":"pagg. ")+x.repeatInfo.pages.join(", ")+"</span>":quality(x)?"<span class='badge alert'>Denominazione da verificare</span>":"OK")+"</td>";if(c==="universita"){
      const profile = PFI_DETAILS[x.detailId];
      const type = profile?.tipologia;
      const label = type === "Università telematica non statale" ? "Telematica" :
        type === "Università statale" ? "Statale" :
        type === "Università non statale riconosciuta" ? "Non statale riconosciuta" : type;
      return "<td><button type='button' class='pfiInstitution' data-pfi-id='"+esc(x.detailId)+"'>"+
        esc(x.universita)+"</button>"+(label?" <span class='badge institution-type'>"+esc(label)+"</span>":"")+
        window.PfiBeta.callInfo(x,profile)+window.PfiBeta.compareControl(x,courseSites(x),profile)+"</td>";
    }if(c==="pagina")return "<td>"+x.pagina+"</td>";if(c==="distanza"){
      return "<td>"+(x.distance==null?"–":Math.round(x.distance)+" km")+"</td>";
    }return "<td>"+esc(x[c])+"</td>"}).map((cell,index)=>cell.replace("<td>","<td data-column='"+cols[index]+"' data-label='"+esc(heads[cols[index]])+"'>")).join("")+"</tr>"}$("#results").innerHTML=html+"</tbody></table>"}
function renderInstitutions(matches, returnTo = null) {
  showCriteria();
  const groups = new Map();
  for (const row of matches) {
    if (!isInstitutionName(row.universita)) continue;
    const key = norm(row.universita);
    if (!groups.has(key)) groups.set(key, { name: row.universita, rows: [] });
    groups.get(key).rows.push(row);
  }

  const institutions = [...groups.values()].sort((a, b) => a.name.localeCompare(b.name, "it"));
  render([], "Nessuna istituzione trovata con i criteri selezionati.");
  if (!institutions.length) return;

  $("#resultSummary").textContent = institutions.length.toLocaleString("it-IT") +
    (institutions.length === 1 ? " istituzione. " : " istituzioni. ") +
    "Seleziona un’istituzione per vedere i posti.";
  const list = document.createElement("ul");
  list.className = "institutionResults";
  let returnButton;
  for (const institution of institutions) {
    const item = document.createElement("li");
    const button = document.createElement("button");
    button.type = "button";
    button.className = "pfiInstitutionChoice";
    button.textContent = institution.name;
    button.onclick = () => showInstitutionPosts(institution, matches);
    item.appendChild(button);
    list.appendChild(item);
    if (institution.name === returnTo) returnButton = button;
  }
  $("#results").replaceChildren(list);
  returnButton?.focus();
}

function showInstitutionPosts(institution, matches) {
  const sortedRows = [...institution.rows].sort((a, b) =>
    a.cdc.localeCompare(b.cdc, "it") ||
    a.regione.localeCompare(b.regione, "it") || a.pagina - b.pagina
  );
  showCriteria(institution.name);
  render(sortedRows);
  const title = $("#resultTitle");
  title.textContent = "Classi di concorso e posti – " + institution.name;
  title.tabIndex = -1;

  const back = document.createElement("button");
  back.type = "button";
  back.className = "secondary backToInstitutions";
  back.textContent = "Torna all’elenco delle istituzioni";
  back.onclick = () => renderInstitutions(matches, institution.name);
  $("#results").prepend(back);
  title.focus();
}

 async function search(){
 const revision = ++searchRevision;
 lastRows = null;
 $("#results").innerHTML='<div class="empty">Ricerca in corso…</div>';$("#resultSummary").textContent="";$("#duplicateNote").innerHTML="";$("#duplicateNote").classList.add("hidden");
 let cdc=selectedCdc(),selection=$("#university").value,selectedUni=null;try{selectedUni=selection&&!$("#uniRegion").value?JSON.parse(selection):null}catch{}let uni=selectedUni?.[0]||"",uniReg=selectedUni?.[1]||"",reg=mode==="cdc"?$("#region").value:$("#uniRegion").value;
 let radius=Number($("#radius").value),originValue=$("#origin").value,parts=originValue?originValue.split("|"):[],origin=parts[0]||"",originRegion=parts[1]||"";
 searchCriteria = mode === "cdc" ? [
   ["Modalità", "Per classe di concorso"],
   ["Classe di concorso", cdc || "Tutte"],
   ["Regione dei posti autorizzati", reg || "Tutte"]
 ] : [
   ["Modalità", "Per istituzione"],
   ["Istituzione cercata", uni || "Tutte"],
   ["Regione dei posti autorizzati", reg || uniReg || "Tutte"]
 ];
 if (mode === "cdc" && radius > 0 && origin) {
   searchCriteria.push(["Partenza", origin + " (" + originRegion + ")"], ["Raggio", radius + " km in linea d’aria"]);
 }
 includeAggregates = !$("#onlyHolders").checked;
 searchCriteria.push(["Solo titolari dei posti", includeAggregates ? "No" : "Sì"]);
 appliedInstitutionFilters = readInstitutionFilters();
 searchCriteria.push(["Natura giuridica", describeInstitutionFilters(0)], ["Tipologia di istituzione", describeInstitutionFilters(1)]);
 showCriteria();
 const institutionTerm = mode === "uni" && !uni ? norm($("#institutionText").value) : "";
 window.PfiBeta.searchLink({mode, cdc:mode==="cdc"?$("#cdc").value.trim():"", regione:reg, istituzione:mode==="uni"?selection:"",
   nome:mode==="uni"?$("#institutionText").value.trim():"", partenza:mode==="cdc"?originValue:"", raggio:mode==="cdc"&&origin?radius:"",
   aggregate:includeAggregates?"1":"", natura:encodeInstitutionFilters(0), tipologia:encodeInstitutionFilters(1)});
 if (institutionTerm) {
   searchCriteria.splice(1, 1, ["Nome istituzione", $("#institutionText").value.trim()]);
   showCriteria();
 }
 let arr=searchRows.filter(x=>(!reg||x.regione===reg)&&(mode==="cdc"?(!cdc||x.cdc===cdc||norm(x.descrizione).includes(norm(cdc))):(!uni||((norm(x.universita)===norm(uni)||(includeAggregates&&visiblePartners(x).some(name=>norm(name)===norm(uni))))&&x.regione===uniReg))));
 if (institutionTerm) arr=arr.filter(x=>norm(x.universita).includes(institutionTerm)||(includeAggregates&&visiblePartners(x).some(n=>norm(n).includes(institutionTerm))));
 arr = arr.filter(row=>matchesInstitution(row.detailId));
 if (mode === "uni") {
   $("#searchStatus").textContent = "";
   renderInstitutions(arr);
   return;
 }
 $("#searchStatus").textContent="";
 if(mode==="cdc"&&radius&&origin){
 $("#searchStatus").textContent="Cerco le coordinate di "+origin+" ("+originRegion+").";
 try{
 let o=cityCoords[norm(origin)];
 if(!o)o=await geocode(origin,originRegion);
 if(!o)throw Error("Coordinate non trovate per il capoluogo selezionato.");
 const {selected, unlocated}=await filterByDistance(arr,o,radius);
 if (revision !== searchRevision) return;
 arr=selected;
 $("#searchStatus").textContent="Distanza in linea d’aria alle sedi documentate."+
   (unlocated?" "+unlocated+" risultati esclusi dal raggio perché la sede è da confermare o l’indirizzo non è localizzabile.":"");
 }catch(e){if (revision !== searchRevision) return;arr=[];const localFile=location.protocol==="file:";$("#searchStatus").textContent="Ricerca per distanza non riuscita: "+(e.message==="Failed to fetch"?(localFile?"il browser potrebbe bloccare il geolocalizzatore perché il programma è aperto come file locale. Prova la versione online HTTPS o verifica la connessione.":"geolocalizzatore non raggiungibile. Verifica la connessione e riprova."):e.message);render(arr,"Nessuna istituzione universitaria trovata.");return}
 }
 render(arr);
 }
populateOrigins();$("#origin").onchange=()=>{const selected=Boolean($("#origin").value),region=$("#region");if(selected){region.value="";region.disabled=true;$("#searchStatus").textContent="Località selezionata: il filtro della regione è disattivato e la ricerca include tutte le regioni."}else{region.disabled=false;$("#searchStatus").textContent=""}};$("#uniRegion").onchange=syncInstitutionFilter;$("#onlyHolders").onchange=updateInstitutionOptions;bindInstitutionFilters();$("#institutionText").oninput=updateInstitutionOptions;$("#searchBtn").onclick=search;$("#resetBtn").onclick=()=>{++searchRevision;searchCriteria=[];showCriteria();window.PfiBeta.clearSearchLink();$("#institutionText").value="";$("#onlyHolders").checked=true;resetInstitutionFilters();updateInstitutionOptions();$("#cdc").value="";$("#region").value="";$("#origin").value="";$("#region").disabled=false;$("#radius").value="";$("#university").value="";$("#uniRegion").value="";syncInstitutionFilter();$("#searchStatus").textContent="";render([])};
$$(".tabs button").forEach(b=>b.onclick=()=>{$$(".tabs button").forEach(q=>q.classList.remove("active"));b.classList.add("active");++searchRevision;searchCriteria=[];showCriteria();window.PfiBeta.clearSearchLink();$("#searchStatus").textContent="";mode=b.dataset.mode;$("#cdcFilters").classList.toggle("hidden",mode!=="cdc");$("#uniFilters").classList.toggle("hidden",mode!=="uni");render([])});
window.PfiDatabaseExport?.bind(rows, courseSites, PFI_DETAILS, PFI_ADDRESSES, PFI_BANDO_SITES, quality);
options();
syncInstitutionFilter();
window.PfiBeta.onRefresh(() => {
  if (!lastRows?.length) return;
  const back = $("#results").querySelector(".backToInstitutions");
  const heading = $("#resultTitle").textContent;
  render(lastRows);
  $("#resultTitle").textContent = heading;
  if (back) $("#results").prepend(back);
});
for (const id of ["#cdc","#institutionText"]) $(id).addEventListener("keydown", event => {
  if (event.key === "Enter") { event.preventDefault(); search(); }
});
const params = new URLSearchParams(window.location.search);
if (["cdc","uni"].includes(params.get("mode"))) {
  const choice = params.get("mode");
  $$(".tabs button").find(button=>button.dataset.mode===choice).click();
  $("#onlyHolders").checked = params.get("aggregate") !== "1";
  const legacyState = params.get("statali")==="1" && !params.has("natura") && !params.has("tipologia");
  setInstitutionFilters(legacyState ? [["pubbliche"],["universita"]] : [
    decodeInstitutionFilters(0,params.get("natura")), decodeInstitutionFilters(1,params.get("tipologia"))
  ]);
  $("#institutionText").value = params.get("nome") || "";
  updateInstitutionOptions();
  if (choice === "uni") {
    $("#uniRegion").value = params.get("regione") || "";
    $("#university").value = params.get("istituzione") || "";
    syncInstitutionFilter();
  } else {
    $("#cdc").value = params.get("cdc") || "";
    $("#region").value = params.get("regione") || "";
    $("#origin").value = params.get("partenza") || "";
    $("#radius").value = params.get("raggio") || "";
    if ($("#origin").value) $("#origin").onchange();
  }
  void search();
}

})();

}

(() => {
  const dialog = document.querySelector("#pfiDetailsDialog");
  const title = document.querySelector("#pfiDetailsTitle");
  const body = document.querySelector("#pfiDetailsBody");
  function element(tag, text, parent = body) {
    const node = document.createElement(tag);
    node.textContent = text;
    parent.append(node);
    return node;
  }
  function link(text, url, parent = body) {
    if (!url) return;
    const parsed = new URL(url);
    if (parsed.protocol !== "https:") return;
    const anchor = element("a", text, parent);
    anchor.href = parsed.href;
    anchor.target = "_blank";
    anchor.rel = "noopener noreferrer";
  }
  function academicYear(year) {
    if (!year) return "Anno da verificare nella fonte";
    if (year === "2026/27") return "A.A. 2026/27 · IV ciclo";
    if (year === "2025/26") return "A.A. 2025/26 · ciclo precedente";
    return "A.A. " + year + " · archivio";
  }
  document.addEventListener("click", event => {
    const button = event.target.closest("[data-pfi-id]");
    if (!button) return;
    const { pfiId, partnerName, capofila, cdc, region } = button.dataset;
    const details = Object.hasOwn(PFI_DETAILS, pfiId) ? PFI_DETAILS[pfiId] : null;
    if (!details && !partnerName) return;
    title.textContent = details?.institution || partnerName;
    body.replaceChildren();
    if (partnerName) {
      const context = element("div", "");
      context.className = "aggregateContext";
      element("p", "Istituzione aggregata · " + cdc + " · Regione dei posti autorizzati: " + region, context);
      element("strong", "Capofila: " + capofila, context);
    }
    if (!details) {
      element("p", "Scheda dell’istituzione non disponibile nei dati attuali.");
      dialog.showModal();
      return;
    }
    const profileLabel = partnerName ? details.tipologia : [details.region, details.tipologia].filter(Boolean).join(" · ");
    if (profileLabel) element("p", profileLabel);
    const resources = element("ul", "");
    if (details.sitoUfficiale) link("Sito ufficiale", details.sitoUfficiale, element("li", "", resources));
    if (details.paginaPFI) {
      const year = details.annoPaginaPFI ? " — " + academicYear(details.annoPaginaPFI) : "";
      const label = new URL(details.paginaPFI).pathname.toLowerCase().endsWith(".pdf") ? "Documento ufficiale PFI (PDF)" : "Pagina dei percorsi PFI";
      link(label + year, details.paginaPFI, element("li", "", resources));
    }
    if (details.fonteTipologia) link("Fonte della tipologia", details.fonteTipologia, element("li", "", resources));
    if (details.sedeLegale) {
      element("h3", "Sede legale");
      element("p", details.sedeLegale);
      link("Fonte della sede legale", details.fonteSedeLegale);
    }
    if (details.sediCorsi.length) {
      element("h3", "Sedi dei corsi");
      for (const locations of details.sediCorsi) {
        element("p", academicYear(locations.anno) + " — " + locations.percorsi);
        const list = element("ul", "");
        for (const location of locations.sedi) element("li", location, list);
        if (locations.nota) element("p", locations.nota);
        link("Fonte delle sedi", locations.fonte, element("p", ""));
      }
    }
    if (details.orariCalendari.length) {
      element("h3", "Orari e calendari");
      for (const calendar of details.orariCalendari) {
        element("p", academicYear(calendar.anno) + " — " + calendar.nota);
        link("Consulta il calendario o l’avviso", calendar.fonte, element("p", ""));
      }
    }
    dialog.showModal();
  });
})();
