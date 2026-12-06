import {readFile,writeFile} from 'node:fs/promises';
const path='src/lib/sapWebguiAuto.js';let s=await readFile(path,'utf8');
const replace=(a,b)=>{if(!s.includes(a))throw Error('Missing '+a.slice(0,70));s=s.replace(a,b)};
replace("import { SAP_WEBGUI_BASE", "import {locateSapUploadControls} from './sapUploadControls.js';\nimport { SAP_WEBGUI_BASE");
replace("  BROWSE: '📁", "  VARIANT_SCREEN: '↩ गलत Variant स्क्रीन से upload पर वापस आ रहे हैं…',\n  BROWSE: '📁");
replace('  var CFG = ${conf};','  var CFG = ${conf};\n  var locateUploadControls = ${locateSapUploadControls.toString()};\n  function uploadControls() { return locateUploadControls(document); }');
const replaceFunction=(name,next,body)=>{const start=s.indexOf('  function '+name+'('),end=s.indexOf('  function '+next+'(',start);if(start<0||end<0)throw Error(name);s=s.slice(0,start)+body+'\n'+s.slice(end)};
replaceFunction('looksLikeUploadText','hasUploadScreen',`  function looksLikeUploadText() { return uploadControls().ready; }`);
replaceFunction('hasUploadScreen','pathField',`  function hasUploadScreen() {
    return !uploadControls().variant && (uploadControls().ready || (S.injected && !!fileInputEl()));
  }`);
replaceFunction('pathField','pathValue',`  function pathField() { return uploadControls().path; }`);
replaceFunction('execButton','statusText',`  function execButton() { return uploadControls().execute; }`);
replaceFunction('radioByLabel','ensureUploadMode',`  function radioByLabel(re) {
    var controls=uploadControls(), choices=[controls.measuring,controls.background,controls.format];
    for(var i=0;i<choices.length;i++)if(choices[i]&&re.test((choices[i].textContent||choices[i].getAttribute('aria-label')||'').trim()))return choices[i];
    return null;
  }
  function radioSelected(el) { return !!el && (el.checked === true || el.getAttribute('aria-checked') === 'true' || /(?:^|\\\\s)lsRadioButton--selected(?:$|\\\\s)/.test(el.className||'')); }`);
replaceFunction('ensureUploadMode','fileInputEl',`  function ensureUploadMode() {
    if(S.uploadModeClicked)return true;
    var controls=uploadControls();if(!controls.ready)return false;
    resetLoginAttempts();
    // These are SAP radio controls, never arbitrary button ancestors.
    if(!radioSelected(controls.measuring)){controls.measuring.click();return false;}
    if(!radioSelected(controls.background)){controls.background.click();return false;}
    S.uploadModeClicked=true;post('UPLOAD_MODE',{mp:true,bg:true});return true;
  }`);
replaceFunction('ensureFormat','pressF4FileBrowser',`  function ensureFormat() {
    var el=uploadControls().format;
    if(!el){S.formatNotFound=true;return false;}
    S.formatNotFound=false;
    if(radioSelected(el)){S.formatClicked=true;return true;}
    if(S.formatAt&&Date.now()-S.formatAt<2400)return false;
    el.click();S.formatAt=Date.now();S.formatClicked=true;
    post('FORMAT',{found:true});return false;
  }`);
replace('      ensureUploadMode();','      if(!ensureUploadMode())return;');
replace('        ensureFormat();','        if(!ensureFormat())return;');
// A text match must not leave the driver waiting forever on variant fields.
replace('  function tick() {',`  function tick() {
    if(isLoadingVisible())return;
    if(uploadControls().variant && S.stage!=='RESULT_WAIT'){
      if(!S.variantAt){S.variantAt=Date.now();S.stage='EASY_ACCESS';S.easyAt=Date.now()-8000;post('VARIANT_SCREEN',{});banner('↩ Variant स्क्रीन खुली है — upload स्क्रीन पर लौट रहे हैं…','#7c2d12');}
      if(tryOkCodeNav())return;
      return;
    }
    S.variantAt=0;`);
// Never use a globally matching browse/help icon. The F4 flow owns the picker.
replace('          if (openFileBrowser()) return;',`          // Unrelated SAP help/toolbar icons can open Variant or System Info.
          // After two targeted F4 requests, give a bounded manual fallback.
          if (S.f4Tries >= 2) S.browseTries = 3;`);
await writeFile(path,s);console.log('SAP controls tightened.');
