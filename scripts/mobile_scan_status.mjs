import { connectMobile } from './mobile_cdp.mjs';
import { writeFile } from 'node:fs/promises';
const c=await connectMobile();
try {
  await c.send('Runtime.enable');
  const status=await c.evaluate(`({scripts:[...document.scripts].map(s=>s.src),issues:JSON.parse(localStorage.getItem('kauriram_ocr_issues')||'[]').slice(0,5),scan:JSON.parse(localStorage.getItem('kauriram_scan_log')||'[]').slice(0,1),visibleSpinners:[...document.querySelectorAll('.animate-spin')].filter(e=>e.getBoundingClientRect().height&&getComputedStyle(e).visibility!=='hidden').length,body:document.body.innerText.split(String.fromCharCode(10)).filter(t=>/OCR |quota|अनुमति|Google|नहीं पढ़|खाली रह|समय-सीमा|रद्द करें/.test(t)).slice(-20)})`);
  await writeFile('verification/mobile-2026-10-13/scan-current.json',JSON.stringify(status,null,2));
  console.log(JSON.stringify(status,null,2));
  console.log(c.events.filter(e=>e.method==='Runtime.exceptionThrown').map(e=>e.params.exceptionDetails.exception?.description));
}finally{c.close()}
