import {getGlassDesign,glassGradient} from './reportDesign.js';
// Static palettes also run under Node when Tailwind builds the app.
export const goldBrown={50:'#fffaf5',100:'#ffefe0',200:'#fcd9b8',300:'#f6b87e',400:'#ed9247',500:'#dc721f',600:'#bf570d',700:'#9c4208',800:'#7d3307',900:'#632706',950:'#3d1503'};
export const silver={50:'#fcfbfa',100:'#f4f2ef',200:'#e6e3de',300:'#d1ccc5',400:'#a6a098',500:'#756f67',600:'#57514a',700:'#403b35',800:'#2b2723',900:'#1c1916',950:'#110f0d'};
export const saffron={...goldBrown};
export const teal={50:'#f0fdfa',100:'#ccfbf1',200:'#99f6e4',300:'#5eead4',400:'#2dd4bf',500:'#14b8a6',600:'#0d9488',700:'#0f766e',800:'#115e59',900:'#134e4a',950:'#042f2e'};
export const slate={50:'#f8fafc',100:'#f1f5f9',200:'#e2e8f0',300:'#cbd5e1',400:'#94a3b8',500:'#64748b',600:'#475569',700:'#334155',800:'#1e293b',900:'#0f172a',950:'#020617'};
export const rgb=hex=>hex.replace('#','').match(/../g).map(v=>parseInt(v,16));
export const THEME_STORAGE_KEY='kauriram:appearance-theme';
export const THEME_CHANGE_EVENT='kauriram:theme-change';
export const THEME_OPTIONS=[
  {id:'saffron',label:'केसरिया',description:'हल्का केसरिया और सिल्वर',swatch:goldBrown[500]},
  {id:'teal',label:'पुरानी Teal',description:'हरा-नीला और सफ़ेद',swatch:teal[800]},
];
const validTheme=id=>id==='teal'?'teal':'saffron';
function savedTheme(){try{return validTheme(globalThis.localStorage?.getItem(THEME_STORAGE_KEY))}catch{return 'saffron'}}
let activeTheme=savedTheme();
export const getTheme=()=>activeTheme;
export function getReportTheme(id=activeTheme){
  const legacy=id==='teal',brand=legacy?teal:goldBrown,neutral=legacy?slate:silver,design=getGlassDesign(id);
  return {id:validTheme(id),brand,neutral,header:legacy?teal[900]:brand[600],
    headerStops:design.header,design,
    section:brand[700],accent:brand[400],paper:neutral[50],stripe:neutral[100],
    ink:legacy?slate[900]:'#221c16',muted:neutral[600],soft:brand[100]};
}
// Alpha-compatible colors: bg-teal-500/20 and ring opacity still work.
export const cssPalette=(name,fallback)=>Object.fromEntries(Object.entries(fallback).map(([shade,color])=>[shade,`rgb(var(--${name}-${shade}, ${rgb(color).join(' ')}) / <alpha-value>)`]));
function applyTheme(id){
  activeTheme=validTheme(id);
  if(typeof document==='undefined')return;
  const root=document.documentElement,t=getReportTheme();
  root.dataset.theme=activeTheme;
  for(const [name,palette] of [['brand',t.brand],['neutral',t.neutral]])
    for(const [shade,color] of Object.entries(palette))root.style.setProperty(`--${name}-${shade}`,rgb(color).join(' '));
  root.style.setProperty('--app-header-gradient',glassGradient(t.design.header));
  root.style.setProperty('--glass-title',t.design.title);
  root.style.setProperty('--glass-plaque',glassGradient(t.design.plaque));
  root.style.setProperty('--glass-badge',glassGradient(t.design.badge));
  // Logo plate tint (second gradient stop) shared by header mark, PDF/canvas logos and print icons.
  root.style.setProperty('--logo-plate-tint',rgb(t.design.plate[1]).join(' '));
  root.style.setProperty('--glass-table',glassGradient(t.design.table));
  root.style.setProperty('--glass-stripe',t.design.stripe);
  root.style.setProperty('--glass-subtotal',glassGradient(t.design.subtotal));
  [...t.design.kpis,...t.design.losses].forEach((colors,i)=>root.style.setProperty(`--glass-kpi-${i}`,glassGradient(colors)));
  t.design.sections.forEach((colors,i)=>root.style.setProperty(`--glass-section-${i}`,glassGradient(colors)));
  root.style.setProperty('--app-ink',t.ink);
  root.style.setProperty('--theme-shadow',activeTheme==='teal'?'15 76 70':'78 42 14');
}
export function setTheme(id){
  applyTheme(id);
  try{globalThis.localStorage?.setItem(THEME_STORAGE_KEY,activeTheme)}catch{/* Keep the current session usable if storage is unavailable. */}
  if(typeof window!=='undefined')window.dispatchEvent(new CustomEvent(THEME_CHANGE_EVENT,{detail:activeTheme}));
  return activeTheme;
}
let initialized=false;
export function initializeTheme(){
  applyTheme(savedTheme());
  if(initialized||typeof window==='undefined')return;
  initialized=true;
  // Appearance is per device; browser tabs on this device stay consistent.
  window.addEventListener('storage',event=>{
    if(event.key===THEME_STORAGE_KEY||event.key===null){
      applyTheme(savedTheme());
      window.dispatchEvent(new CustomEvent(THEME_CHANGE_EVENT,{detail:activeTheme}));
    }
  });
}
