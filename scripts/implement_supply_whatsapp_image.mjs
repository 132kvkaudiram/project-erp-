import {readFile,writeFile} from 'node:fs/promises';
const p='src/components/SupplyPosition.jsx';let s=await readFile(p,'utf8');
let a=s.indexOf('  /* ── WhatsApp text generator'),b=s.indexOf('  const handleExport =',a);if(a<0||b<0)throw Error('Text generator boundary');s=s.slice(0,a)+s.slice(b);
a=s.indexOf('  /* ── Share directly to WhatsApp (text)');b=s.indexOf('  /* ── Print receipt',a);if(a<0||b<0)throw Error('Text share boundary');
s=s.slice(0,a)+`  const handleShareWhatsApp=async()=>{
    if(!record||imgSharing)return;setImgSharing(true);
    try{await exportSupplyReport(record,station,'jpg',{whatsapp:true})}
    catch(e){setToast({kind:'error',msg:'फोटो शेयर नहीं हुई: '+e.message})}
    finally{setImgSharing(false)}
  };
\n`+s.slice(b);
s=s.replace('onClick={handleShareWhatsApp} className=','onClick={handleShareWhatsApp} disabled={imgSharing} className=');
s=s.replace('title="Supply Position सीधे WhatsApp में भेजें">WhatsApp</button>','title="Supply Position की फोटो WhatsApp में भेजें"><WhatsAppIcon size={20}/> WhatsApp</button>');
await writeFile(p,s);console.log('Supply WhatsApp text generation, text share and copy handlers removed; JPG only.');
