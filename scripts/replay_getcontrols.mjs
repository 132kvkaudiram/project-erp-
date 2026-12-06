#!/usr/bin/env node
/* Replay the portal's own GetControlsA call (exact captured headers + body)
   from Node with the live session cookies — inspect the 500 response body. */
const COOKIES = [
  '.AspNetCore.Session=CfDJ8B66M393%2B51Li8i8rRXCUYwTI22PWXKQUjGA4UadzWQmjX%2F6w3pDen32%2B6%2Fy4aFDZKCZLcvu0XISHL9ySeNqAisvLnpK0FfyMeCQM1bHLf4K8V1TQRlDjhhxeIEcvUmGXfcVonqjZiY79eTV%2BuNqQGH%2FovSohVe7ZYMkdfT2PJZh',
  '.AspNetCore.Antiforgery.bwdfnOLx874=CfDJ8B66M393-51Li8i8rRXCUYwqX2MdooYkp9pV-n0tL9_ffnbQ_7FhE_Q-FTXeY6AfOHyt9FE_egdQkWsiQMkzbR1CV8TSI6ZQ59GzBlKnDada7FWQPC70wdC6aUTCw0Vpncp1qAVQxIvm7w-S3MZtD6k',
  'XSRF-TOKEN=CfDJ8B66M393-51Li8i8rRXCUYy0naUXzGyYAR_QcYMVz0LOSDpZSBf-lXg4ck8G402zlbpIa6FtNY3GQnaMEBwHgXlKqqfERSc_QLM0Enscttc1s3aryMrObmWqkGssPoElKXwIvLuTQ0P8mfdg0Jk3QaA',
].join('; ');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

async function call(formId, refererFormId) {
  const r = await fetch('https://1912.uppcl.org/api/AppsavyServices/GetControlsA', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: '*/*',
      'User-Agent': UA,
      Origin: 'https://1912.uppcl.org',
      Referer: `https://1912.uppcl.org/UI/Form?FormId=${refererFormId}`,
      appsavylogin: '+eQ8YRbgbfdC+0TfW+wYNg==',
      formid: formId === '13904' ? '7CmVivzdXnIIBL1JVOlxPQ==' : 'nTWivB6vKIEEjFceFUbP/A==',
      sourcetype: 'tzoukK4N1FBlaVGohFL/oQ==',
      ROLEID: 'T7QJNtc0m4Fc4thYBR5zPw==',
      token: 'iBwZ29tGsrNWjVeA2sjOiTP2oXpSlxhhmIeMYWnogKSkzbutz9wXwFHkoDUPOHZ2',
      version: '1',
      Cookie: COOKIES,
    },
    body: JSON.stringify({ PROJECTID: 324, USER: '132_KV_KAURIRAM' }),
  });
  const text = await r.text();
  console.log(`\n■ GetControlsA (formid=${formId}) → HTTP ${r.status} (${text.length} chars)`);
  console.log(text.slice(0, 600));
  return { status: r.status, text };
}

await call('13904', '13904');
await call('13905', '13905');
