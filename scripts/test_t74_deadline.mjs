function withDeadline(promiseFactory, ms, label, parentSignal) {
  const ctrl = new AbortController();
  let timer = null;
  const onParent = () => ctrl.abort();
  if (parentSignal) {
    if (parentSignal.aborted) ctrl.abort();
    else parentSignal.addEventListener('abort', onParent, { once: true });
  }
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      ctrl.abort();
      reject(Object.assign(new Error(`${label}: समय-सीमा ${Math.round(ms / 1000)}s पार — रोका गया`), { name: 'DeadlineError' }));
    }, ms);
  });
  const parentAbort = new Promise((_, reject) => {
    if (!parentSignal) return;
    const fire = () => reject(Object.assign(new Error(`${label}: scan की कुल समय-सीमा पार — रोका गया`), { name: 'DeadlineError' }));
    if (parentSignal.aborted) fire(); else parentSignal.addEventListener('abort', fire, { once: true });
  });
  return Promise.race([promiseFactory(ctrl.signal), timeout, parentAbort]).finally(() => {
    if (timer) clearTimeout(timer);
    if (parentSignal) parentSignal.removeEventListener('abort', onParent);
  });
}


const t=Date.now();
let aborted=false;
try{ await withDeadline((sig)=>new Promise(r=>{sig.addEventListener('abort',()=>{aborted=true});setTimeout(r,10000)}),300,'hang-test'); console.log('FAIL no throw'); process.exit(1);}catch(e){ if(e.name!=='DeadlineError'||!aborted||Date.now()-t>1500){console.log('FAIL',e.message);process.exit(1);} }
const v=await withDeadline(async()=>42,1000,'fast'); if(v!==42){console.log('FAIL fast');process.exit(1);}
const pc=new AbortController(); setTimeout(()=>pc.abort(),200);
try{ await withDeadline(()=>new Promise(r=>setTimeout(r,5000)),4000,'parent',pc.signal); process.exit(1);}catch(e){ if(e.name!=='DeadlineError'){process.exit(1);} }
console.log('T74 deadline tests: 3/3 PASS');
