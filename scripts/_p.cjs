const fs=require('fs');
const rep=(f,pairs)=>{let s=fs.readFileSync(f,'utf8');for(const [a,b] of pairs){if(!s.includes(a))throw Error(f+' anchor: '+a.slice(0,70));s=s.replace(a,()=>b)}fs.writeFileSync(f,s)};
rep('src/main.jsx',[
["import {initializeAppearance} from './lib/themePreferences.js';\n\ninitializeAppearance();",
 "import {initializeAppearance} from './lib/themePreferences.js';\nimport {installGlobalErrorCapture} from './lib/appErrorLog.js';\n\ninitializeAppearance();\n// v1.3.95: errors outside a render (timers, promises, plugins) are kept\n// for the header ⚠ list instead of disappearing into logcat.\ninstallGlobalErrorCapture();"],
]);
rep('src/components/ErrorBoundary.jsx',[
["import { safeCloudText } from '../lib/cloudSyncStatus.js';","import { safeCloudText } from '../lib/cloudSyncStatus.js';\nimport { appErrors } from '../lib/appErrorLog.js';"],
["    console.error('[ErrorBoundary] App crashed:', safeCloudText(error?.message), safeCloudText(info?.componentStack));",
 "    console.error('[ErrorBoundary] App crashed:', safeCloudText(error?.message), safeCloudText(info?.componentStack));\n    appErrors.record('Screen crash', error);"],
]);
rep('src/components/Header.jsx',[
["import CloudSyncBanner from './CloudSyncBanner.jsx';","import CloudSyncBanner from './CloudSyncBanner.jsx';\nimport AppErrorPanel, { useAppErrors } from './AppErrorPanel.jsx';"],
["  const [cloudDetails, setCloudDetails] = useState(false);","  const [cloudDetails, setCloudDetails] = useState(false);\n  const [errorList, setErrorList] = useState(false);\n  const { unseen: newErrors } = useAppErrors();"],
["            <div className=\"flex items-center gap-2\">\n              <button\n                type=\"button\"\n                onClick={() => setCloudDetails(value => !value)}",
 "            <div className=\"flex items-center gap-2\">\n              {/* v1.3.95: only shown when an error happened that the operator has not opened yet */}\n              {(newErrors > 0 || errorList) && (\n                <button type=\"button\" data-app-error-point onClick={() => setErrorList(v => !v)} aria-expanded={errorList}\n                  aria-label={`ऐप की ${newErrors} नई त्रुटि · विवरण खोलें`} title=\"ऐप की त्रुटियाँ\"\n                  className=\"pill min-h-9 shrink-0 border bg-amber-50 text-amber-950 border-amber-300\">\n                  <span aria-hidden=\"true\">⚠</span><span>{newErrors || 'त्रुटि'}</span>\n                </button>\n              )}\n              <button\n                type=\"button\"\n                onClick={() => setCloudDetails(value => !value)}"],
["        {!!cloud.failures.length && (\n          <CloudSyncBanner",
 "        {errorList && <AppErrorPanel onClose={() => setErrorList(false)} />}\n        {!!cloud.failures.length && (\n          <CloudSyncBanner"],
]);
const toastLog=(f,screen,anchor,repl)=>rep(f,[["import React",`import { appErrors } from '../lib/appErrorLog.js';\nimport React`],[anchor,repl]]);
toastLog('src/components/DailyEntry.jsx','Daily Energy',
"    if (ocrLoading) return;\n    const t = setTimeout(() => setToast(null), 5000);",
"    if (ocrLoading) return;\n    // v1.3.95: errors stay longer and are kept in the header ⚠ list.\n    if (toast.kind === 'error') appErrors.record('Daily Energy', toast.msg);\n    const t = setTimeout(() => setToast(null), toast.kind === 'error' ? 12000 : 5000);");
toastLog('src/components/ErpUpload.jsx','Upload to ERP',
"    if (!toast || ocrLoading) return;\n    const t = setTimeout(() => setToast(null), 5000);",
"    if (!toast || ocrLoading) return;\n    if (toast.kind === 'error') appErrors.record('Upload to ERP', toast.msg);\n    const t = setTimeout(() => setToast(null), toast.kind === 'error' ? 12000 : 5000);");
toastLog('src/components/SupplyPosition.jsx','Supply Position',
"    if (!toast) return;\n    const t = setTimeout(() => setToast(null), 4000);",
"    if (!toast) return;\n    if (toast.kind === 'error') appErrors.record('Supply Position', toast.msg);\n    const t = setTimeout(() => setToast(null), toast.kind === 'error' ? 12000 : 4000);");
