import {readFile,writeFile} from 'node:fs/promises';
const root=new URL('../',import.meta.url);
let erp=await readFile(new URL('src/lib/erpTemplate.js',root),'utf8');
erp=erp.replace('return `${m[3]}/${m[2]}/${m[1]}`;', 'return `${m[2]}/${m[3]}/${m[1]}`; // SAP wire MM/DD/YYYY, verified from future-date rejection.');
erp=erp.replace('if (dm && !out.date) out.date = `${dm[3]}-${dm[2]}-${dm[1]}`;', 'if (dm && !out.date) out.date = `${dm[3]}-${dm[1]}-${dm[2]}`;');
await writeFile(new URL('src/lib/erpTemplate.js',root),erp);
let sap=await readFile(new URL('src/lib/sapWebguiAuto.js',root),'utf8');
sap=sap.replace('sessionReset: cfg.sessionReset !== false,','sessionReset: cfg.sessionReset !== false,\n    nativeKeys: !!cfg.nativeKeys,');
sap=sap.replace('try { pf.focus(); } catch (e) {}','try { pf.focus(); } catch (e) {}\n    if (CFG.nativeKeys) { post("NATIVE_KEY", {key:"F4"}); return true; }');
sap=sap.replace("var ke = { bubbles: true, cancelable: true, key: 'Enter',",'try { f.focus(); } catch (e) {}\n      if (CFG.nativeKeys) { post("NATIVE_KEY", {key:"Enter"}); post("TCODE_NAV", {tcode:CFG.navtcode}); return true; }\n      var ke = { bubbles: true, cancelable: true, key: \'Enter\',');
sap=sap.replace('runId, navtcode: navTcode, sessionReset });','runId, navtcode: navTcode, sessionReset, nativeKeys: true });');
sap=sap.replace('error|fail|invalid|reject|not found','error|fail|invalid|reject|not found|cannot|future|denied');
sap=sap.replace('if (st && quiet && S.msgStable >= 2)', 'if (st && quiet && S.msgStable >= 2 && /created|successfully|error|invalid|cannot|future|denied/i.test(st))');
sap=sap.replace('if (!hasUploadScreen() && st)', 'if (!hasUploadScreen() && st && /created|successfully|error|invalid|cannot|future|denied/i.test(st))');
sap=sap.replace("const { stage, detail } = m;",`const { stage, detail } = m;
        if (stage === 'NATIVE_KEY') {
          try { await InAppBrowser.sendSapKey({key:detail?.key}); } catch(e) { log('NATIVE_KEY_ERROR',{msg:e.message}); }
          return;
        }`);
// Callback must be async when it forwards native keyboard events.
sap=sap.replace("addListener('messageFromWebview', (ev) => {", "addListener('messageFromWebview', async (ev) => {");
sap=sap.replace('ok: !!detail?.ok || (!errTxt && !/error|invalid|fail/i.test(t)),','ok: !!detail?.ok && !errTxt && /created|success|uploaded|processed/i.test(t) && !/error|invalid|fail|cannot|future|denied/i.test(t),');
sap=sap.replace("if ((sawExec || stage === 'AFTER_EXEC') && msgStable >= HB_STABLE_FOR_FINISH)","if ((sawExec || stage === 'AFTER_EXEC') && msgStable >= HB_STABLE_FOR_FINISH && /error|invalid|fail|cannot|future|denied/i.test(detail.msg))");
sap=sap.replace('ok: !/error|invalid|fail/i.test(detail.msg),','ok: false,');
sap=sap.replace("if (stage === 'AFTER_EXEC' && detail?.msg)","if (stage === 'AFTER_EXEC' && detail?.msg && /created|successfully|error|invalid|fail|cannot|future|denied/i.test(detail.msg))");
await writeFile(new URL('src/lib/sapWebguiAuto.js',root),sap);
console.log('SAP MM/DD wire date, native keys, and explicit result confirmation patched.');
