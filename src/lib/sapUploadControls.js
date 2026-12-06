// Self-contained: this function is also embedded in the Android WebGUI driver.
// SAP reuses IDs on variant screens. Never identify a field by ID alone.
export function locateSapUploadControls(doc) {
  const view=doc.defaultView;
  const visible=el=>{
    if(!el||!el.getClientRects().length)return false;
    const style=view?.getComputedStyle(el);
    return !style||(style.display!=='none'&&style.visibility!=='hidden');
  };
  const text=el=>String(el?.textContent||'').trim().replace(/\s+/g,' ');
  const body=doc.body?.innerText||'';
  const variant=/Variant Name/i.test(body)&&/Screen Assignment|Fields of Selection Screen|Protect Variant/i.test(body);
  const empty={variant,ready:false,path:null,measuring:null,background:null,format:null,execute:null};
  if(variant)return empty;
  const radio=re=>{
    // Label text may be in a child span. Only its radio control is clickable;
    // climbing to an arbitrary role=button can hit "Save as Variant".
    const nodes=[...doc.querySelectorAll('[role="radio"],input[type="radio"],[ct="RB"],label,span')].filter(visible);
    for(const node of nodes){
      const label=text(node)||node.getAttribute('aria-label')||node.getAttribute('title')||'';
      if(!re.test(label))continue;
      const control=node.matches('[role="radio"],input[type="radio"],[ct="RB"]')?node:node.closest('[role="radio"],[ct="RB"]')||(node.tagName==='LABEL'?node.control:null);
      if(control&&visible(control))return control;
    }
    return null;
  };
  // SAP's hotspot labels are siblings of the radio, not its children.
  // Resolve the stable SAP control SID observed on the real upload form;
  // never click the separate label (it can invoke Save as Variant).
  const sapRadio=suffix=>[...doc.querySelectorAll('[role="radio"]')].find(el=>{
    if(!visible(el))return false;
    try{return String(JSON.parse(el.getAttribute('lsdata')||'{}')['13']?.SID||'').endsWith(suffix)}catch{return false}
  });
  const measuring=radio(/^Measuring\s+Point\s+Reading$/i)||sapRadio('/radZRB1'),background=radio(/^Background$/i)||sapRadio('/radRB2'),format=radio(/^Text\s*\(\s*TAB\s+Delimited\s*\)\s*:?$/i);
  const paths=[...doc.querySelectorAll('input')].filter(el=>visible(el)&&!el.disabled&&!el.readOnly&&!/password|hidden|file|radio|checkbox|submit|button/.test(el.type));
  let path=paths.find(el=>/local\s+file|select\s+upload\s+file/i.test([el.title,el.getAttribute('aria-label')].join(' ')));
  if(!path)path=paths.find(el=>{
    const label=el.getAttribute('aria-labelledby');
    return label&&label.split(/\s+/).some(id=>/^Select upload file:?$/i.test(text(doc.getElementById(id))));
  });
  // Known path ID is accepted only with the independent three-radio signature.
  if(!path&&measuring&&background&&format)path=paths.find(el=>el.id==='M0:46:::0:34');
  const execute=[...doc.querySelectorAll('[role="button"],button,div[id$="::btn[8]"]')].find(el=>visible(el)&&(/^Execute(?:\s+Emphasized)?(?:\s*\(F8\))?$/i.test(text(el))||/^Execute\b/i.test(el.title||el.getAttribute('aria-label')||''))&&!/save|variant|print/i.test([text(el),el.title,el.getAttribute('aria-label')].join(' ')));
  return {variant:false,ready:!!(path&&measuring&&background&&format),path,measuring,background,format,execute};
}
