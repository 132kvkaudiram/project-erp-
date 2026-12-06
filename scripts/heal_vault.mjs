#!/usr/bin/env node
/* TIER42 — PRODUCTION VAULT HEAL
   ज़रूरी क्यों: टेस्ट-सूट्स के fixture sessions (token 56d174e2…, xcode-abc-999,
   cookies "A=1; B=2", regToken 2a728888…) live vault में घुस गए थे — ऐप इसी
   नकली session से push करता रहा, server ने reject किया, TIER40 UI ने
   "पुश सफल" दिखाया (owner की गायब entries की जड़)।
   Heal: session-fields null → ऐप अगली push पर ईमानदारी से login मांगेगा।
   mobileNo/password रखे गए (native re-login के लिए)। */
import { upsertSession, syncSessionFromVault } from '../src/lib/appsavySessionVault.js';

const before = await syncSessionFromVault();
console.log('HEAL से पहले:');
console.log('  token   :', before?.token);
console.log('  cookies :', before?.cookies);
console.log('  regToken:', before?.regToken);

await upsertSession({
  token: null,
  cookies: null,
  aesKey: null,
  aesIv: null,
  regToken: null,
  nativeLoginAt: null,
});

const after = await syncSessionFromVault();
console.log('HEAL के बाद:');
console.log('  token   :', after?.token, '(null ✓)');
console.log('  cookies :', after?.cookies, '(null ✓)');
console.log('  regToken:', after?.regToken, '(null ✓)');
console.log('  mobileNo:', after?.mobileNo, '(रखा — re-login के लिए)');
console.log('✓ वॉल्ट अब ईमानदार "login required" state में है।');
