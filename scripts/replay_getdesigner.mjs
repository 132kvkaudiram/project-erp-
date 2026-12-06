#!/usr/bin/env node
/* Replay GetDesigner (200-OK endpoint) for forms 13904/13905 — the design XML
   reveals control definitions + grid/report query configs (AC_IDs), which we
   can then use with GetRelationalDataA to query SAVED entries (incl. closed). */
import { writeFile } from 'node:fs/promises';

const COOKIES = [
  '.AspNetCore.Session=CfDJ8B66M393%2B51Li8i8rRXCUYwTI22PWXKQUjGA4UadzWQmjX%2F6w3pDen32%2B6%2Fy4aFDZKCZLcvu0XISHL9ySeNqAisvLnpK0FfyMeCQM1bHLf4K8V1TQRlDjhhxeIEcvUmGXfcVonqjZiY79eTV%2BuNqQGH%2FovSohVe7ZYMkdfT2PJZh',
  '.AspNetCore.Antiforgery.bwdfnOLx874=CfDJ8B66M393-51Li8i8rRXCUYwqX2MdooYkp9pV-n0tL9_ffnbQ_7FhE_Q-FTXeY6AfOHyt9FE_egdQkWsiQMkzbR1CV8TSI6ZQ59GzBlKnDada7FWQPC70wdC6aUTCw0Vpncp1qAVQxIvm7w-S3MZtD6k',
  'XSRF-TOKEN=CfDJ8B66M393-51Li8i8rRXCUYy0naUXzGyYAR_QcYMVz0LOSDpZSBf-lXg4ck8G402zlbpIa6FtNY3GQnaMEBwHgXlKqqfERSc_QLM0Enscttc1s3aryMrObmWqkGssPoElKXwIvLuTQ0P8mfdg0Jk3QaA',
].join('; ');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

const FORMID_ENC = {
  '13904': '7CmVivzdXnIIBL1JVOlxPQ==',
  '13905': 'nTWivB6vKIEEjFceFUbP/A==',
};

async function getDesigner(formId) {
  const r = await fetch('https://www.appsavy.com/coreapps/api/AppSavyServices/GetDesigner', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: '*/*',
      'User-Agent': UA,
      Origin: 'https://www.appsavy.com',
      Referer: `https://www.appsavy.com/coreapps/UI/Form?FormId=${formId}`,
      appsavylogin: '+eQ8YRbgbfdC+0TfW+wYNg==',
      formid: FORMID_ENC[formId],
      sourcetype: 'tzoukK4N1FBlaVGohFL/oQ==',
      ROLEID: 'T7QJNtc0m4Fc4thYBR5zPw==',
      token: 'iBwZ29tGsrNWjVeA2sjOiTP2oXpSlxhhmIeMYWnogKSkzbutz9wXwFHkoDUPOHZ2',
      version: '1',
      Cookie: COOKIES,
    },
    body: JSON.stringify({ projectID: '324', formID: formId }),
  });
  const text = await r.text();
  console.log(`■ GetDesigner form=${formId} → HTTP ${r.status} (${text.length} chars)`);
  await writeFile(new URL(`./.designer_${formId}.xml`, import.meta.url), text);
  return text;
}

const d4 = await getDesigner('13904');
const d5 = await getDesigner('13905');

// Quick scan: grid controls / AC_IDs / report hints
for (const [name, xml] of [['13904', d4], ['13905', d5]]) {
  console.log(`\n=== ${name} scan ===`);
  const acIds = [...xml.matchAll(/AC_ID="(\d+)"/g)].map(m => m[1]);
  console.log('AC_IDs:', [...new Set(acIds)].join(', ') || '(none)');
  const childControls = [...xml.matchAll(/Child_Control[^>]*ID="(\d+)"/g)].map(m => m[1]);
  console.log('Child controls:', [...new Set(childControls)].join(', ') || '(none)');
  const gridish = /GRID|GRIDVIEW|DATATABLE|REPORT/i.test(xml) ? 'grid/report keywords FOUND' : 'no grid keywords';
  console.log(gridish);
  console.log('head:', xml.slice(0, 400).replace(/\n/g, ' '));
}
