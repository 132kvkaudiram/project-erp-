#!/usr/bin/env node
/* Task 4 debug — landing page क्यों xcode नहीं दे रहा? manual-redirect fetch से
   असली status chain + page content देखो। (OTP login सर्वर पर हो चुका है —
   session अभी जीवित हो सकती है) */
import { readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const JAR_FILE = join(HERE, '.live_portal_jar.json');
const PORTAL = 'https://1912.uppcl.org';
const DESKTOP_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

let jar = new Map();
if (existsSync(JAR_FILE)) {
  jar = new Map(Object.entries(JSON.parse(await readFile(JAR_FILE, 'utf8'))));
}
console.log('jar cookies:', [...jar.keys()].join(', ') || '(empty)');

const cookieString = () => [...jar.entries()].map(([k, v]) => `${k}=${v}`).join('; ');

async function probe(label, url, extraHeaders = {}) {
  const headers = {
    'User-Agent': DESKTOP_UA,
    Accept: 'text/html,application/xhtml+xml,*/*',
    ...(jar.size ? { Cookie: cookieString() } : {}),
    ...extraHeaders,
  };
  const r = await fetch(url, { headers, redirect: 'manual' });
  const sc = typeof r.headers.getSetCookie === 'function' ? r.headers.getSetCookie() : [];
  for (const c of sc) {
    const [kv] = c.split(';');
    const eq = kv.indexOf('=');
    if (eq > 0) jar.set(kv.slice(0, eq).trim(), kv.slice(eq + 1).trim());
  }
  const text = r.status >= 300 && r.status < 400 ? '' : await r.text();
  console.log(`\n■ ${label} → ${url}`);
  console.log(`  status=${r.status} location=${r.headers.get('location') || '—'} setCookie=[${sc.map(c => c.split(';')[0].split('=')[0]).join(', ')}]`);
  if (text) {
    console.log(`  body ${text.length} chars, head:`);
    console.log('  ' + text.slice(0, 500).replace(/\n/g, '\n  '));
    // xcode जैसे session vars ढूंढो
    for (const pat of [/id=["']xcode["'][^>]*value=["']([^"']*)["']/i,
                       /name=["']xcode["'][^>]*value=["']([^"']*)["']/i,
                       /["']?xcode["']?\s*[:=]\s*["']([^"']+)["']/i,
                       /IUVLOGIN\s*[:=]\s*["']([^"']+)["']/i,
                       /var\s+key\s*=\s*["']([^"']{16})["']/i]) {
      const m = text.match(pat);
      if (m) console.log(`  ★ ${pat.source.slice(0, 30)}… → "${m[1].slice(0, 40)}"`);
    }
    if (/<title>([^<]*)<\/title>/i.test(text)) {
      console.log(`  title: ${text.match(/<title>([^<]*)<\/title>/i)[1]}`);
    }
  }
  return { status: r.status, text, location: r.headers.get('location') };
}

// 1. लैंडिंग form पेज (13905) — manual redirect
const p1 = await probe('Form 13905', `${PORTAL}/UI/Form?FormId=13905`);

// अगर 302 आया — location कहाँ जाता है देखो (logout = session नहीं पहचानी)
if (p1.status >= 300 && p1.status < 400 && p1.location) {
  const next = new URL(p1.location, `${PORTAL}/UI/Form?FormId=13905`).toString();
  await probe('redirect target', next);
}

// 2. लॉगिन-स्टेटस चेक (ValidateLoginDetails — cookie-only POST)
try {
  const r = await fetch(`${PORTAL}/UI/ValidateLoginDetails`, {
    method: 'POST',
    headers: { 'User-Agent': DESKTOP_UA, Accept: '*/*', ...(jar.size ? { Cookie: cookieString() } : {}) },
    redirect: 'manual',
  });
  const t = await r.text();
  console.log(`\n■ ValidateLoginDetails → status=${r.status}`);
  console.log('  body:', t.slice(0, 300));
} catch (e) { console.log('ValidateLoginDetails error:', e.message); }

// jar update सेव करो (हो सकता है नए cookies मिले हों)
await writeFile(JAR_FILE, JSON.stringify(Object.fromEntries(jar), null, 2));
console.log('\n(जार अपडेट के साथ सेव किया गया)');
