import {readFile,writeFile} from 'node:fs/promises';
const edit=async(path,fn)=>writeFile(path,fn(await readFile(path,'utf8')));
const replace=(s,a,b)=>{if(!s.includes(a))throw Error('Missing: '+a.slice(0,90));return s.replace(a,b)};
await edit('src/components/DailyEntry.jsx',s=>{
 s="import ExportMenu from './ExportMenu.jsx';\n"+s;
 s=replace(s,'<div className="card p-4 flex flex-wrap gap-3 items-end no-print">','<div data-workflow-step="photo" className="card p-4 flex flex-wrap gap-3 items-end no-print">\n        <h2 className="w-full font-semibold">1 · तारीख और फोटो</h2>');
 s=replace(s,'onClick={handleOcrPhotoClick}','data-photo-entry="daily" onClick={handleOcrPhotoClick}');
 s=replace(s,": '📷 फोटो चुनें'}",": '📷 फोटो लें / चुनें'}");
 const start=s.indexOf('          <button onClick={() => handleSave({ print: false })}');
 const end=s.indexOf('          <details className="w-full">',start);
 s=s.slice(0,start)+s.slice(end);
 s=replace(s,'      {toast && (',`      <div data-workflow-step="finish" className="card p-4 no-print">
        <h3 className="text-sm font-semibold mb-3">5 · सेव और एक्सपोर्ट</h3>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => handleSave({print:false})} disabled={saving} className="btn-primary min-h-[44px]">💾 Save</button>
          <ExportMenu disabled={exportingJpg} onExport={format=>format==='pdf'?handlePdf():handleJpg()}/>
        </div>
      </div>
      {toast && (`);
 s=s.replace("'TokenHarbor MiMo Free'","'TokenHarbor DeepSeek Free'");
 // The old whole-page source sheet is unreachable from the single grid entry.
 const modalStart=s.indexOf('      {ocrSourceSheet && (');
 if(modalStart>=0){const modalEnd=s.indexOf('      {/* OCR Crop Modal',modalStart);if(modalEnd<0)throw Error('Daily old sheet end');s=s.slice(0,modalStart)+s.slice(modalEnd)}
 return s;
});
await edit('src/components/SupplyPosition.jsx',s=>{
 s="import ExportMenu from './ExportMenu.jsx';\nimport {supplyEquipmentLabel} from '../lib/supplyReviewWarnings.js';\n"+s;
 s=replace(s,'<div className="card p-4 flex flex-wrap gap-3 items-end no-print">','<div data-workflow-step="photo" className="card p-4 flex flex-wrap gap-3 items-end no-print">\n        <h2 className="w-full font-semibold">1 · तारीख और फोटो</h2>');
 s=replace(s,'onClick={handleRemarksOcrClick}','data-photo-entry="supply" onClick={handleRemarksOcrClick}');
 s=replace(s,": '📷 फोटो चुनें'}",": '📷 फोटो लें / चुनें'}");
 const start=s.indexOf('        <div className="flex flex-wrap gap-2"><button onClick={handleSave}');
 const end=s.indexOf('      {/* ── Date banner',start);
 if(start<0||end<0)throw Error('Supply toolbar');
 s=s.slice(0,start)+'      </div>\n\n'+s.slice(end);
 s=replace(s,'      {/* ── Feeder Cards ── */}',`      <h3 data-workflow-step="readings" className="font-semibold text-sm">3 · जाँची readings और सप्लाई घंटे</h3>
      {/* ── Feeder Cards ── */}`);
 const insert=s.indexOf('      <details className="card p-3"><summary className="cursor-pointer font-semibold text-sm">AppSavy');
 if(insert<0)throw Error('Supply finish target');
 s=s.slice(0,insert)+`      <div data-workflow-step="finish" className="card p-4 no-print">
        <h3 className="font-semibold text-sm mb-3">4 · सेव, एक्सपोर्ट और भेजें</h3>
        <div className="flex flex-wrap gap-2">
          <button onClick={handleSave} disabled={saving} className="btn-primary min-h-[44px]">{saving?'Saving…':isDirty?'💾 Save *':'💾 Save'}</button>
          <ExportMenu disabled={imgSharing} onExport={handleExport}/>
          <button onClick={handleShareWhatsApp} className="btn bg-[#128C7E] text-white font-semibold min-h-[44px]" title="Supply Position सीधे WhatsApp में भेजें">WhatsApp</button>
        </div>
      </div>
`+s.slice(insert);
 s=s.replace('📷 फोटो सेव है — दोबारा खींचने की ज़रूरत नहीं','2 · टिप्पणी का हिस्सा मिलाएँ और पढ़ें').replace('फिर से crop करें, या पूरी फोटो सीधे AI को भेजें','टिप्पणी और समय पूरे दिखाई देने चाहिए।').replace('✂️ Crop करें','✂ टिप्पणी का हिस्सा मिलाएँ').replace('⚡ पूरी फोटो → OCR','पढ़ें');
 s=s.replace("((Array.isArray(r)?r[3]:r?.feederIds)||[]).join?.(', ')","((Array.isArray(r)?r[3]:r?.feederIds)||[]).map?.(supplyEquipmentLabel).join(', ')");
 return s;
});
await edit('src/components/ErpUpload.jsx',s=>{
 s="import ExportMenu from './ExportMenu.jsx';\n"+s;
 s=replace(s,'<div className="card p-4 no-print space-y-3">','<div data-workflow-step="photo" className="card p-4 no-print space-y-3">\n        <h3 className="font-semibold text-sm">1 · तारीख, घंटे और फोटो</h3>');
 s=replace(s,'onClick={handlePhotoClick}','data-photo-entry="erp" onClick={handlePhotoClick}');
 s=replace(s,'📷 फोटो चुनें{hours.length','📷 फोटो लें / चुनें{hours.length');
 s=replace(s,'<div className="card p-0 overflow-hidden">','<div data-workflow-step="readings" className="card p-0 overflow-hidden">');
 s=s.replace('>घंटेवार Readings —','>4 · घंटेवार Readings —');
 s=s.replace('📱 Phone से सीधे SAP — WebGUI (बिना PC / बिना VPN)','5 · एक्सपोर्ट और SAP अपलोड');
 s=s.replace('<div className="card p-4 no-print border-teal-300 bg-gradient-to-br from-teal-50/70 to-white">','<div data-workflow-step="finish" className="card p-4 no-print border-teal-300 bg-gradient-to-br from-teal-50/70 to-white">');
 s=replace(s,'          <button className="btn-primary text-sm" onClick={handleAutoUpload}',`          <ExportMenu formats={['txt']} disabled={ocrLoading||gridOcrBusy||busy||!stats.filled} onExport={handleExportText}/>
          <button className="btn-primary text-sm" onClick={handleAutoUpload}`);
 s=replace(s,'  /* ── ★ TIER60: WebGUI openers + net-test ── */',`  // Export is a file operation only. It must never mark hours as uploaded.
  const handleExportText = async () => {
    if(!dateIso||busy||ocrLoading||gridOcrBusy||!stats.filled)return;
    if(!(await ensureDateOk()))return;
    setBusy(true);
    try {
      const clean=sanitizeGridZeroWords(enforceCloneRules(grid).grid).grid;
      const built=buildErpText(dateRef.current,withErpConstants(gridToValues(clean)),{hours,sapLegacy:true,provenance:clean});
      if(!confirmIncomplete(built))return;
      const result=await deliverErpText(erpFilename(dateRef.current,hours),built.text);
      setToast({kind:result.ok?'success':'error',msg:result.ok?'.txt (TAB Delimited) तैयार है।':result.error||'फ़ाइल नहीं बन सकी।'});
    }catch(e){setToast({kind:'error',msg:e.message})}finally{setBusy(false)}
  };

  /* ── ★ TIER60: WebGUI openers + net-test ── */`);
 return s;
});
await edit('src/components/OfflineOcrPanel.jsx',s=>{
 s=s.replace('  <details data-ocr-advanced','  <h3 className="font-semibold text-sm mb-2">2 · ग्रिड मिलाएँ</h3>\n  <details data-ocr-advanced');
 s=s.replace('⛶ बड़ा ग्रिड खोलें / लाइनें मिलाएँ','⛶ ग्रिड / कॉर्नर मिलाएँ');
 s=s.replace("mode==='erp'?`चुने ${selected().length} घंटे पढ़ें`:'② बॉक्स पढ़ें'","mode==='erp'?`3 · चुने ${selected().length} घंटे पढ़ें`:'3 · पिछली + वर्तमान पढ़ें'");
 s=replace(s,'  {result&&<>','  {result&&<>\n   <h3 data-workflow-step="ocr-result" className="font-semibold text-sm mt-3">OCR परिणाम · जाँचकर टेबल में भरें</h3>');
 return s;
});
console.log('Workflow controls updated.');
