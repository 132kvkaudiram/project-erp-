// Operator-requested synthetic companions. Never substitutes for an observed
// phase, MW/MVA, or a missing anchor. Persist the chosen value with provenance.
export const phaseEstimateTolerance=kind=>kind==='cur132'?3:1;
export function randomPhaseCompanion(anchor,kind,random=Math.random){
 const n=Number(anchor);if(String(anchor).trim()===''||!Number.isFinite(n))return null;
 if(n===0)return '0';
 const tol=phaseEstimateTolerance(kind),min=kind==='volt132'||kind==='crpanel'?123:1,max=kind==='cur33'?400:kind==='volt132'||kind==='crpanel'?146:Infinity;
 if(n<min||n>max||!Number.isInteger(n))return null;
 const offsets=kind==='cur132'?[-3,-2,-1,1,2,3].filter(d=>n+d>=min&&n+d<=max):[]; if(kind!=='cur132')for(let d=-tol;d<=tol;d++)if(d&&n+d>=min&&n+d<=max)offsets.push(d);
 if(!offsets.length)return String(n);
 return String(n+offsets[Math.min(offsets.length-1,Math.floor(Math.max(0,random())*offsets.length))]);
}

