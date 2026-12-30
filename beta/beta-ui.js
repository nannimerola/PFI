"use strict";
window.PfiBeta = (() => {
  const publicUrl = "https://nannimerola.github.io/PFI/beta/";
  const liveData = "https://raw.githubusercontent.com/nannimerola/PFI/refs/heads/main/beta/dati/bandi.json";
  const $ = id => document.getElementById(id);
  const escape = value => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const normalized = value => String(value ?? "").normalize("NFD").replace(/\p{M}/gu,"").toLowerCase().replace(/[^a-z0-9]/g,"");
  const when = new Intl.DateTimeFormat("it-IT",{dateStyle:"medium",timeStyle:"short",timeZone:"Europe/Rome"});
  const displayDate = value => when.format(new Date(value));
  const dayOnly = value => new Intl.DateTimeFormat("it-IT",{dateStyle:"long",timeZone:"Europe/Rome"}).format(new Date(value.slice(0,10)+"T12:00:00+01:00"));
  const selected = new Map(), available = new Map();
  let bandi = window.pfiOfflineBandi || {bandi:[]};
  let searchUrl, rerunSearch;
  const narrow = matchMedia("(max-width: 850px), (max-width: 1100px) and (orientation: portrait)");
  function layout(){
    const requested = $("resultLayout").value;
    $("results").dataset.layout = requested === "auto" ? (narrow.matches ? "cards" : "table") : requested;
  }
  $("resultLayout").onchange = layout;
  narrow.addEventListener("change", layout);
  layout();

  function offers(row){
    const key = normalized(row.universita);
    return bandi.bandi.filter(b => key.startsWith(b.istituzione) &&
      (!b.regioni?.length || b.regioni.includes(row.regione)) && (!b.cdc?.length || b.cdc.includes(row.cdc)) &&
      (!b.cdcPerRegione || b.cdcPerRegione[row.regione]?.includes(row.cdc)) &&
      (b.tipo!=="contingentati" || b.cdcPerRegione) && (b.tipo!=="vincitori" || b.cdc?.length));
  }
  function status(b, now=Date.now()){
    if (b.verificaSospesa) return ["Controllo non concluso · consulta la fonte", "pending"];
    if (b.stato === "avviso_successivo") return ["Avviso successivo · consulta la fonte", "pending"];
    if (b.stato === "pagina_aggiornata") return ["Sezione bando aggiornata · consulta la fonte", "pending"];
    if (b.apertura && now < Date.parse(b.apertura)) return ["In apertura dal " + (b.aperturaSoloGiorno ? dayOnly(b.apertura) : displayDate(b.apertura)),"pending"];
    if (b.scadenza && now >= Date.parse(b.scadenza)) return ["Domande chiuse · " + displayDate(b.scadenza),"pending"];
    if (b.apertura && b.scadenza) return ["Domande aperte fino al " + displayDate(b.scadenza),"confirmed"];
    if (b.scadenza) return ["Scadenza: " + displayDate(b.scadenza),"pending"];
    return [b.stato === "in_apertura" ? "In apertura · data da verificare" : "Scadenza da verificare","pending"];
  }
  function officialLink(url, label){
    if (!url?.startsWith("https://")) return "";
    return ' <a href="'+escape(url)+'" target="_blank" rel="noopener noreferrer">'+escape(label)+'</a>';
  }
  function termStatus(t, now=Date.now()){
    if(t.verificaSospesa || !t.scadenza) return "Termine da verificare";
    if(!t.oraVerificata) return "Scadenza indicata: "+dayOnly(t.scadenza)+" (orario da verificare)";
    return (now>=Date.parse(t.scadenza) ? "Termine trascorso: " : "Scadenza indicata: ")+displayDate(t.scadenza);
  }
  function callInfo(row, profile){
    const found = offers(row);
    const key = normalized(row.universita);
    const pages = (bandi.pagineAteneo||[]).filter(p => key===p.istituzione);
    const terms = (bandi.scadenzeAteneo||[]).filter(t => key===t.istituzione);
    if (!found.length) {
      const page = pages[0];
      const details=terms.map(t=>'<div class="small"><strong>'+escape(t.percorso)+'</strong><br>'+escape(termStatus(t))+'</div>').join("");
      return '<div class="callInfo small"><span class="statusTag pending">'+(page?"Avvisi ateneo · verifica classe e percorso":"Bando da verificare")+'</span>'+officialLink(page?.fonte||profile?.paginaPFI,page?"Bandi e avvisi ufficiali":"Pagina PFI")+details+'</div>';
    }
    return found.map(b => {
      const [label, kind] = status(b);
      const allocation=b.postiBando?.[row.cdc];
      const counts=allocation?'<br><span class="small">Posti a bando: '+escape(allocation[0])+' (PF60: '+escape(allocation[1])+', PF30 riservato: '+escape(allocation[2])+', PF60 IeFP: '+escape(allocation[3])+')</span>':'';
      const extra=b.avvisiSuccessivi?.map(n=>'<br>'+officialLink(n.url,n.titolo)).join("")||"";
      return '<div class="callInfo small"><strong>'+escape(b.titolo)+'</strong><br><span class="statusTag '+kind+'">'+escape(label)+'</span>'+officialLink(b.fonte,b.bandoOriginario ? "Proroga" : "Bando ufficiale")+officialLink(b.documento,"PDF del bando")+officialLink(b.bandoOriginario,"Bando originario")+counts+extra+'</div>';
    }).join("");
  }
  function beginResults(){available.clear();}
  function compareControl(row,sites,profile){
    const key = JSON.stringify([row.cdc,row.regione,row.universita,row.pagina,row.posti]);
    const entry = {row,sites,profile};
    available.set(key,entry);
    if (selected.has(key)) selected.set(key,entry);
    return '<label class="comparisonChoice"><input type="checkbox" data-compare="'+escape(key)+'" aria-label="'+
      escape("Confronta " + row.universita + " " + row.cdc + " " + row.regione)+'"'+(selected.has(key)?" checked":"")+'></label>';
  }
  function updateCompare(){
    $("openComparison").textContent = "Confronta ("+selected.size+"/3)";
    $("openComparison").disabled = selected.size === 0;
    for (const box of $("results").querySelectorAll("[data-compare]")) box.checked = selected.has(box.dataset.compare);
  }
  $("results").addEventListener("change",event=>{
    const box=event.target.closest("[data-compare]");
    if(!box) return;
    const key=box.dataset.compare;
    if (!box.checked) selected.delete(key);
    else if (selected.size<3 && available.has(key)) selected.set(key,available.get(key));
    else $("betaFeedback").textContent="Puoi confrontare al massimo tre percorsi.";
    updateCompare();
  });
  function renderComparison(){
    $("comparisonBody").innerHTML=[...selected].map(([key,{row,sites,profile}])=>{
      const found=offers(row);
      const costs=found.map(b=>b.costo).filter(Boolean);
      const calendars=(profile?.orariCalendari||[]).filter(c=>c.anno==="2026/27");
      const fields=[
        ["Sede",escape(sites.length===1?[sites[0].name,sites[0].street].filter(Boolean).join(" · "):"Sede da verificare")],
        ["Distanza",escape(row.distance==null?"—":Math.round(row.distance)+" km")],
        ["Posti autorizzati",escape(row.posti)+(row.repeatInfo?" · Da verificare":row.center?.aggregates?" · Del centro":"")],
        ["Bando",callInfo(row,profile)],
        ["Costo",escape([...new Set(costs)].join(" · ")||"Da verificare")],
        ["Calendario",calendars.length?calendars.map(c=>escape(c.nota)+officialLink(c.fonte,"Fonte")).join("<br>"):"Da verificare"]
      ];
      return '<article class="comparisonItem"><h3>'+escape(row.universita)+'</h3><p>'+escape(row.cdc+" · "+row.regione)+'</p><dl>'+
        fields.map(([label,value])=>'<dt>'+label+'</dt><dd>'+value+'</dd>').join("")+
        '</dl><button type="button" class="secondary" data-remove="'+escape(key)+'">Rimuovi</button></article>';
    }).join("");
  }
  $("openComparison").onclick=()=>{renderComparison();$("comparisonDialog").showModal();};
  $("comparisonBody").onclick=event=>{
    const button=event.target.closest("[data-remove]");
    if (!button) return;
    selected.delete(button.dataset.remove);
    updateCompare();
    if (selected.size) renderComparison();
    else $("comparisonDialog").close();
  };
  function searchLink(params){
    const url=new URL(publicUrl);
    for(const [key,value] of Object.entries(params)) if(value) url.searchParams.set(key,value);
    searchUrl=url.href;
    $("copySearch").disabled=false;
  }
  function clearSearchLink(){searchUrl=undefined;$("copySearch").disabled=true;}
  $("copySearch").onclick=async()=>{
    try{await navigator.clipboard.writeText(searchUrl);$("betaFeedback").textContent="Link copiato.";}
    catch{
      const input=document.createElement("input");
      input.readOnly=true; input.value=searchUrl; input.setAttribute("aria-label","Link alla ricerca");
      $("betaFeedback").replaceChildren(input); input.focus(); input.select();
    }
  };
  function showFreshness(note=""){
    const timestamp = bandi.controllatoIl && Number.isFinite(Date.parse(bandi.controllatoIl));
    const last = timestamp ? "Ultimo controllo automatico · " + displayDate(bandi.controllatoIl)
      : bandi.aggiornatoIl ? "Bandi verificati · " + bandi.aggiornatoIl : "Dati sui bandi non disponibili.";
    $("bandoFreshness").textContent = last + (note ? " " + note : "");
    const notices = Array.isArray(bandi.avvisi) ? bandi.avvisi.filter(a =>
      typeof a?.url === "string" && a.url.startsWith("https://") && typeof a.titolo === "string") : [];
    $("betaNotices").hidden = notices.length === 0;
    const coverage=bandi.copertura;
    if(coverage) $("bandoCoverage").textContent=coverage.senzaErrori+" fonti senza errori su "+coverage.fonti+"; "+coverage.parziali+" con controllo PDF a rotazione. La copertura non è esaustiva a livello nazionale.";
    const order=["Proroga / riapertura","Rettifica / integrazione","Bando","Graduatorie / esiti","Pagina ufficiale","Documento ufficiale"];
    const classified=notices.map(n=>({...n,categoria:order.includes(n.categoria)?n.categoria:"Documento ufficiale"}));
    $("betaNoticesList").innerHTML = order.map(category=>{
      const group=classified.filter(a=>a.categoria===category);
      if(!group.length)return "";
      return '<li><strong>'+escape(category)+' ('+group.length+')</strong><ul>'+group.map(a=>'<li>'+escape(a.fonte)+' ·'+officialLink(a.url,a.titolo)+'</li>').join("")+'</ul></li>';
    }).join("");
    const termEntries=(bandi.scadenzeAteneo||[]).filter(t=>t.fonte?.startsWith("https://"));
    $("betaDeadlines").hidden=termEntries.length===0;
    $("betaDeadlinesList").innerHTML=termEntries.map(t=>'<li><strong>'+escape(t.ateneo)+'</strong> · '+escape(t.percorso)+' — '+escape(termStatus(t))+officialLink(t.fonte,"Fonte ufficiale")+'</li>').join("");
  }
  async function readBandi(url){
    const response = await fetch(url,{cache:"no-store",signal:AbortSignal.timeout(6000)});
    if (!response.ok) throw Error();
    const data = await response.json();
    if(data.versione!==1||data.annoAccademico!=="2026/27"||!Array.isArray(data.bandi)||
      !data.bandi.every(b=>typeof b.istituzione==="string" && typeof b.titolo==="string" &&
        (!b.apertura || Number.isFinite(Date.parse(b.apertura))) && (!b.scadenza || Number.isFinite(Date.parse(b.scadenza))))) throw Error();
    return data;
  }
  async function refresh(){
    const button=$("refreshBandi");
    button.disabled=true;
    try{
      bandi=await readBandi(liveData);
      showFreshness();
      rerunSearch?.();
    }catch{
      try{
        const published=await readBandi(new URL("dati/bandi.json",publicUrl));
        if (!bandi.controllatoIl || Date.parse(published.controllatoIl)>=Date.parse(bandi.controllatoIl)) bandi=published;
        showFreshness();
        rerunSearch?.();
      }catch{
        showFreshness("Aggiornamento non raggiungibile. È in uso l’ultima copia disponibile.");
      }
    }finally{button.disabled=false;}
  }
  $("refreshBandi").onclick=async()=>{
    await refresh();
    if (!$("betaNotices").hidden) $("betaNotices").open=true;
  };
  showFreshness();
  void refresh();
  return {callInfo,beginResults,compareControl,searchLink,clearSearchLink,onRefresh:fn=>{rerunSearch=fn;}};
})();
