"use strict";

window.PfiDatabaseExport = (() => {
  const filename = "PFI_2026-27_database_completo";
  const mur = "https://www.mur.gov.it/it/atti-e-normativa/decreto-ministeriale-n-1611-del-26-11-2026";
  const encoder = new TextEncoder();
  const xml = value => String(value ?? "").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, "")
    .replace(/[&<>"']/g, char => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&apos;"}[char]));
  const serialized = value => value && typeof value === "object" ? JSON.stringify(value) : value;

  function tables(data) {
    return [
      ["Posti", [["CDC","Denominazione","Istituzione","Regione dei posti","Posti","Ruolo","Capofila","Aggregate","Pagina Allegato A","Chiave istituzione","Sedi delle lezioni","Fonti delle sedi","Segnalazione"],
        ...data.righe.map(row => [row.cdc,row.denominazione,row.istituzione,row.regionePosti,row.posti,row.ruolo,row.capofila,row.aggregate.join(" · "),row.pagina,row.chiaveIstituzione,
          row.sediLezioni.map(site => [site.name,site.street].filter(Boolean).join(", ")).join(" · "),
          [...new Set(row.sediLezioni.map(site => site.source))].join(" · "),row.segnalazione])]],
      ["Istituzioni", [["Chiave","Istituzione","Regione","Tipologia","Sito ufficiale","Pagina PFI","Scheda completa (JSON)"],
        ...Object.entries(data.istituzioni).map(([key,info]) => [key,info.institution,info.region,info.tipologia,info.sitoUfficiale,info.paginaPFI,info])]],
      ["Sedi da bando", [["Istituzione","Regione","Classe o ambito","Comune","Indirizzo","Latitudine","Longitudine","Fonte"],
        ...data.sediDaBando.fonti.flatMap(item => [
          ...Object.entries(item.sedi).flatMap(([region,sites]) => sites.map(site => [item.istituzione,region,item.percorsi,site.name,site.street,site.coords?.[0],site.coords?.[1],item.fonte])),
          ...item.eccezioni.map(({regione,cdc,sede}) => [item.istituzione,regione,cdc.join(", "),sede.name,sede.street,sede.coords?.[0],sede.coords?.[1],item.fonte])
        ])]],
      ["Indirizzi", [["Chiave istituzione","Comune","Indirizzo","Tipo","Latitudine","Longitudine","Fonte","Fonte mappa","Record completo (JSON)"],
        ...Object.entries(data.indirizzi).map(([key,info]) => [key,info.name,info.street,info.kind,info.coords?.[0],info.coords?.[1],info.source,info.mapSource,info])]],
      ["Fonti", [["Voce","Valore"],["Anno accademico",data.annoAccademico],["Fonte ministeriale",data.fonteMinisteriale],
        ["Nota","Le righe delle aggregate documentano il centro. I posti complessivi sono indicati nella riga titolare."]]]
    ];
  }

  function csv(rows) {
    return "\uFEFF" + rows.map(row => row.map(value => {
      const text = String(serialized(value) ?? "");
      const protectedText = typeof value !== "number" && /^[\s]*[=+@-]/.test(text) ? "'" + text : text;
      return '"' + protectedText.replace(/"/g, '""') + '"';
    }).join(";")).join("\r\n");
  }

  const crcTable = Uint32Array.from({length:256}, (_, n) => {
    for (let i=0; i<8; i++) n = (n >>> 1) ^ (n & 1 ? 0xedb88320 : 0);
    return n >>> 0;
  });

  function zip(files, mime) {
    const parts = [], directory = [];
    let offset = 0, directorySize = 0;
    for (const [name, content] of files) {
      const nameBytes = encoder.encode(name), data = encoder.encode(content);
      let crc = 0xffffffff;
      for (const byte of data) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255];
      crc = (crc ^ 0xffffffff) >>> 0;
      const header = new DataView(new ArrayBuffer(30));
      header.setUint32(0, 0x04034b50, true);
      header.setUint16(4, 20, true);
      header.setUint16(6, 0x0800, true);
      header.setUint16(12, 33, true);
      header.setUint32(14, crc, true);
      header.setUint32(18, data.length, true);
      header.setUint32(22, data.length, true);
      header.setUint16(26, nameBytes.length, true);
      const entry = new DataView(new ArrayBuffer(46));
      entry.setUint32(0, 0x02014b50, true);
      entry.setUint16(4, 20, true);
      const record = new Uint8Array(entry.buffer);
      record.set(new Uint8Array(header.buffer, 4, 26), 6);
      entry.setUint32(42, offset, true);
      parts.push(header.buffer,nameBytes,data);
      directory.push(entry.buffer,nameBytes);
      offset += 30 + nameBytes.length + data.length;
      directorySize += 46 + nameBytes.length;
    }
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, files.length, true);
    end.setUint16(10, files.length, true);
    end.setUint32(12, directorySize, true);
    end.setUint32(16, offset, true);
    return new Blob([...parts,...directory,end.buffer], {type:mime});
  }

  function excel(sheets) {
    const office = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
    const packageRel = "http://schemas.openxmlformats.org/package/2006/relationships";
    const grid = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
    const mime = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    const relation = (id,type,target) => '<Relationship Id="'+id+'" Type="'+office+'/'+type+'" Target="'+target+'"/>';
    const override = (path,type) => '<Override PartName="/xl/'+path+'" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.'+type+'+xml"/>';
    const files = [
      ["[Content_Types].xml", '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'+override("workbook.xml","sheet.main")+sheets.map((_,i)=>override("worksheets/sheet"+(i+1)+".xml","worksheet")).join("")+"</Types>"],
      ["_rels/.rels", '<Relationships xmlns="'+packageRel+'">'+relation("rId1","officeDocument","xl/workbook.xml")+"</Relationships>"],
      ["xl/workbook.xml", '<workbook xmlns="'+grid+'" xmlns:r="'+office+'"><sheets>'+sheets.map(([name],i)=>'<sheet name="'+xml(name)+'" sheetId="'+(i+1)+'" r:id="rId'+(i+1)+'"/>').join("")+"</sheets></workbook>"],
      ["xl/_rels/workbook.xml.rels", '<Relationships xmlns="'+packageRel+'">'+sheets.map((_,i)=>relation("rId"+(i+1),"worksheet","worksheets/sheet"+(i+1)+".xml")).join("")+"</Relationships>"]
    ];
    for (const [i,[,rows]] of sheets.entries()) {
      const data = rows.map((row,r) => '<row r="'+(r+1)+'">'+row.map((value,c) => {
        const ref = String.fromCharCode(65+c)+(r+1);
        return typeof value === "number" && Number.isFinite(value) ? '<c r="'+ref+'"><v>'+value+'</v></c>' :
          '<c r="'+ref+'" t="inlineStr"><is><t xml:space="preserve">'+xml(String(serialized(value) ?? "").slice(0,32767))+'</t></is></c>';
      }).join("")+"</row>").join("");
      files.push(["xl/worksheets/sheet"+(i+1)+".xml", '<worksheet xmlns="'+grid+'"><sheetData>'+data+"</sheetData></worksheet>"]);
    }
    return zip(files,mime);
  }

  function bind(rows, courseSites, institutions, addresses, sourceSites, denominationWarning) {
    const buttons = document.querySelectorAll("[data-database-format]");
    if (!buttons.length) return;
    const role = ["Istituzione","Istituzione capofila","Istituzione aggregata"];
    function collect() {
      return {
        versioneSchema:1, annoAccademico:"2026/27", fonteMinisteriale:mur,
        righe:rows.map(row=>({
          cdc:row.cdc, denominazione:row.descrizione, istituzione:row.universita, regionePosti:row.regione,
          posti:row.tipo===2 ? null : row.posti, ruolo:role[row.tipo], capofila:row.center?.isLead ? row.center.name : row.tipo===1 ? row.universita : null,
          aggregate:row.partners || [], pagina:row.pagina, chiaveIstituzione:row.detailId,
          sediLezioni:row.tipo===2 ? [] : courseSites(row),
          segnalazione:row.repeatInfo ? "Possibile doppia occorrenza" : denominationWarning(row) ? "Denominazione da verificare" : null
        })),
        istituzioni:institutions, indirizzi:addresses, sediDaBando:sourceSites
      };
    }
    for (const button of buttons) {
      button.disabled = false;
      button.addEventListener("click", () => {
        const format = button.dataset.databaseFormat;
        const data = collect();
        const blob = format === "json" ? new Blob([JSON.stringify(data,null,2)],{type:"application/json"}) :
          format === "xlsx" ? excel(tables(data)) : zip(tables(data).map(([name,rows]) => [
            name.toLowerCase().replaceAll(" ","_")+".csv",csv(rows)
          ]),"application/zip");
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = filename+(format==="csv" ? "_csv.zip" : "."+format);
        link.click();
        setTimeout(()=>URL.revokeObjectURL(url),1000);
      });
    }
  }
  return {bind};
})();
