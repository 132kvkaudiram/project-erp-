#!/usr/bin/env node
/* Decrypt the portal's own encrypted headers (captured from the live
   browser session) — verify the browser's token == xcode, and confirm
   the AES key is 8080808080808080 (app's fallback == portal's live key). */
import { createDecipheriv } from 'node:crypto';

const KEY = Buffer.from('8080808080808080');
const IV = Buffer.from('8080808080808080');

function dec(b64) {
  try {
    const d = createDecipheriv('aes-128-cbc', KEY, IV);
    const out = Buffer.concat([d.update(Buffer.from(b64, 'base64')), d.final()]);
    return out.toString('utf8');
  } catch (e) { return `DECRYPT_FAIL: ${e.message}`; }
}

const captured=JSON.parse(process.env.APPSAVY_CAPTURED_HEADERS_JSON||'{}');
if(!Object.keys(captured).length)throw Error('Set APPSAVY_CAPTURED_HEADERS_JSON privately.');
for(const [key,value] of Object.entries(captured)){
 const decoded=dec(value),sensitive=/token|login|cookie|password/i.test(key);
 console.log(key+': '+(sensitive?(decoded.startsWith('DECRYPT_FAIL')?'invalid':'decoded (redacted)'):decoded));
}
