const split=(hs,PART=6)=>{const n=Math.max(1,Math.ceil(hs.length/PART));const b=Math.floor(hs.length/n),e=hs.length%n;const out=[];let i=0;for(let p=0;p<n;p++){const s=b+(p<e?1:0);out.push(hs.slice(i,i+s));i+=s;}return out;};
const r=(a,b)=>Array.from({length:b-a+1},(_,i)=>a+i);
const cases=[[r(1,24),'1-6|7-12|13-18|19-24'],[r(1,6),'1-6'],[r(3,9),'3-6|7-9'],[r(9,16),'9-12|13-16']];
let ok=0;for(const [h,exp] of cases){const got=split(h).map(p=>p[0]+'-'+p[p.length-1]).join('|');if(got===exp)ok++;else console.log('FAIL',exp,got);}
console.log(`T75 parts tests: ${ok}/${cases.length} PASS`);process.exit(ok===cases.length?0:1);
