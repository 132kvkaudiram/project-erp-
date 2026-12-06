#!/usr/bin/env node
/* ═══════════════════════════════════════════════════════════════
   LIVE VERIFY v2 — GAJPUR फीडर trip entry AppSavy सर्वर पर पहुंची?
   (Task 4 — 14-Sep-2026, owner-request live database check)

   v2 fixes (v1 से सीख):
   - पूरा portal flow अब STANDALONE fetch + full cookie control
     (challenge GET भी cookies के साथ, Set-Cookie हर response पर खाता है)
   - jar हर request के बाद सेव — verify के बाद exit-on-fail पर भी
     लॉग-इन session cookie नहीं खोती
   - verbose logging (raw verify JSON, landing pages, status codes)
   - check phase ऐप के असली मॉड्यूल्स से (fetchOpenOutages)

   phases:
     send            → seed+challenge → OTP SMS 9453043689
     verify <otp>    → standalone verify → xcode harvest → check
     check           → saved session से open-outage list + GAJPUR विश्लेषण
     status          → session heartbeat
     (no arg)        → वॉल्ट सेशन try → मृत → send
   ═══════════════════════════════════════════════════════════════ */
import { readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
const PORTAL = 'https://www.appsavy.com/coreapps';
const API = `${PORTAL}/api/AppSavyServices`;
const MOBILE = '9453043689';
const BUILD_ID = 'com.mobi.UPPCLConsumer';
const DESKTOP_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

const JAR_FILE  = join(HERE, '.live_portal_jar.json');
const SESS_FILE = join(HERE, '.live_session.json');
const RAW_FILE  = join(HERE, '.live_open_outages_raw.txt');

// ── ऐप के असली मॉड्यूल — check phase + vault के लिए ──
import { parseSessionFromHtml } from '../src/lib/appsavyOtpLogin.js';
import { validateSessionAlive, fetchOpenOutages, parseOpenOutageList, buildAuthHeaders }
  from '../src/lib/appsavyPush.js';
import { appsavyRequest } from '../src/lib/appsavyHttp.js';
import { syncSessionFromVault, upsertSession } from '../src/lib/appsavySessionVault.js';

// ── Cookie jar (file-backed, हर request के बाद save) ──
let jar = new Map();
if (existsSync(JAR_FILE)) {
  try { jar = new Map(Object.entries(JSON.parse(await readFile(JAR_FILE, 'utf8')))); } catch { /* fresh */ }
}
const cookieStr = () => [...jar.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
let jarDirty = false;
async function saveJar() {
  if (!jarDirty) return;
  await writeFile(JAR_FILE, JSON.stringify(Object.fromEntries(jar), null, 2));
  jarDirty = false;
}
function eat(resp) {
  const list = typeof resp.headers.getSetCookie === 'function' ? resp.headers.getSetCookie() : [];
  for (const c of list) {
    const [kv] = c.split(';');
    const eq = kv.indexOf('=');
    if (eq > 0) { jar.set(kv.slice(0, eq).trim(), kv.slice(eq + 1).trim()); jarDirty = true; }
  }
}

// ── Portal fetch — manual redirects + full cookie control ──
async function portalReq(method, url, { headers = {}, body, timeoutMs = 45000, hops = 5 } = {}) {
  let cur = url, curMethod = method, curBody = body;
  for (let i = 0; i <= hops; i++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const h = { 'User-Agent': DESKTOP_UA, Accept: '*/*', ...headers };
      if (jar.size && !h.Cookie) h.Cookie = cookieStr();
      const opts = { method: curMethod, headers: h, redirect: 'manual', signal: controller.signal };
      if (curBody != null && curMethod !== 'GET') opts.body = curBody;
      const r = await fetch(cur, opts);
      eat(r);
      await saveJar(); // ★ हर होप के बाद persist
      if (r.status >= 300 && r.status < 400) {
        const loc = r.headers.get('location');
        if (loc && i < hops) {
          cur = new URL(loc, cur).toString();
          if ([301, 302, 303].includes(r.status)) { curMethod = 'GET'; curBody = null; }
          continue;
        }
      }
      const text = await r.text();
      const lower = {};
      for (const [k, v] of r.headers) if (k.toLowerCase() !== 'set-cookie') lower[k.toLowerCase()] = v;
      return { status: r.status, ok: r.status >= 200 && r.status < 300, text, url: cur, headers: lower };
    } finally { clearTimeout(timer); }
  }
  throw new Error('बहुत ज़्यादा redirects');
}

// ── RSA-OAEP-SHA256 (portal authcrypto replica) ──
async function rsaOaep(publicKeyB64, plaintext) {
  const bin = atob(publicKeyB64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const key = await crypto.subtle.importKey('spki', bytes,
    { name: 'RSA-OAEP', hash: 'SHA-256' }, false, ['encrypt']);
  const enc = await crypto.subtle.encrypt({ name: 'RSA-OAEP' }, key,
    new TextEncoder().encode(plaintext));
  return Buffer.from(enc).toString('base64');
}

async function getChallenge() {
  // ★ cookie के साथ — session इसी request पर बन सकती है
  const r = await portalReq('GET', `${PORTAL}/auth/challenge`,
    { headers: { Accept: 'application/json' } });
  let j = null;
  try { j = JSON.parse(r.text); } catch { /* */ }
  if (!j?.publicKey) throw new Error(`auth/challenge fail: HTTP ${r.status} ${r.text.slice(0, 120)}`);
  return j;
}

const line = (s = '─'.repeat(64)) => console.log(s);

// ── फ़ाइल/वॉल्ट सेशन ──
async function saveSessionFile(session) {
  await writeFile(SESS_FILE, JSON.stringify(session, null, 2));
}
async function loadSessionFile() {
  if (!existsSync(SESS_FILE)) return null;
  try { return JSON.parse(await readFile(SESS_FILE, 'utf8')); } catch { return null; }
}
async function bestSession() {
  let vaultSession = null;
  try { vaultSession = await syncSessionFromVault(); } catch (e) {
    console.log('  [vault] read error:', e?.message || e);
  }
  if (vaultSession?.token && vaultSession?.cookies) {
    return { source: 'supabase-vault', session: vaultSession };
  }
  const local = await loadSessionFile();
  if (local?.token && local?.cookies) return { source: 'local-file', session: local };
  return { source: null, session: vaultSession || local || null };
}

// ── IST dates ──
function istDates() {
  const f = (d) => Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Calcutta', day: '2-digit', month: '2-digit', year: 'numeric',
  }).formatToParts(d).map(p => [p.type, p.value]));
  const t = f(new Date()), y = f(new Date(Date.now() - 86400000));
  const mmm = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][Number(t.month) - 1];
  return { numeric: `${t.day}-${t.month}-${t.year}`, alpha: `${t.day}-${mmm}-${t.year}`,
           yNumeric: `${y.day}-${y.month}-${y.year}` };
}

// ── मुख्य जांच ──
async function runCheck(session, source) {
  line();
  console.log('■ चरण 1 — सेशन heartbeat (ValidateLoginDetails):');
  const hb = await validateSessionAlive(session);
  console.log(`  alive=${hb.alive} reason=${hb.reason} http=${hb.status}` +
    (hb.serverMessage ? ` server="${hb.serverMessage}"` : ''));
  if (!hb.alive) { console.log('  → सेशन मृत — OTP से fresh login ज़रूरी।'); return { alive: false }; }

  line();
  console.log('■ चरण 2 — AppSavy OPEN-OUTAGE list (GetRelationalDataA):');
  const resp = await fetchOpenOutages(session);
  console.log(`  ok=${resp.ok} status=${resp.status}`);
  if (!resp.ok) { console.log('  message:', resp.message || '(none)'); return { alive: true, listOk: false }; }

  let parsed = Array.isArray(resp.outages) && resp.outages.length
    ? resp.outages : parseOpenOutageList(resp.raw ?? '');
  let fullRaw = String(resp.raw ?? '');

  // full-raw fallback — module raw सिर्फ़ 2000 chars
  try {
    const xml = '<?xml version="1.0"?><Request VERSION="2" LANGUAGE_ID="1" LOCATION="">' +
      '<Company Company_Id="64" /><Project Project_Id="324" />' +
      '<User User_Id="132_KV_KAURIRAM" />' +
      `<IUVLogin IUVLogin_Id="${session.mobileNo}" />` +
      '<ROLE ROLE_ID="1940" /><Event Control_Id="151609" />' +
      '<Child Control_Id="151607" Report="HTML" AC_ID="210470">' +
      '<Parent Control_Id="151609" Value="79" Data_Form_Id="" XValue="79" YValue="" ZValue=""/>' +
      '</Child></Request>';
    const headers = await buildAuthHeaders(session, '13923');
    const r2 = await appsavyRequest('POST', `${API}/GetRelationalDataA`, {
      headers, body: JSON.stringify({ inputxml: Buffer.from(xml, 'utf8').toString('base64'), DocVersion: 1 }),
      timeoutMs: 30000,
    });
    fullRaw = String(r2.text ?? '');
    const re = parseOpenOutageList(fullRaw);
    if (re.length > parsed.length) parsed = re;
    console.log(`  (full raw: ${fullRaw.length} chars → ${parsed.length} rows)`);
  } catch (e) { console.log('  (full-raw fallback fail:', e?.message || e, ')'); }

  await writeFile(RAW_FILE, fullRaw);

  line();
  console.log(`■ OPEN outages मिलीं: ${parsed.length}`);
  const dates = istDates();
  const gajpur = [], todayRows = [];
  for (const o of parsed) {
    console.log(`  id=${o.id}  date=${o.date || '?'}  feeder=${o.feeder || '?'}  time=${o.time || '?'}`);
    if (/GAJPUR/i.test(String(o.feeder || ''))) gajpur.push(o);
    if (String(o.date || '') === dates.numeric || String(o.date || '') === dates.alpha) todayRows.push(o);
  }
  const rawHasGajpur = /GAJPUR/i.test(fullRaw);
  if (!parsed.length) console.log('  (parser: 0 rows — raw फ़ाइल में देखें)');

  line();
  console.log('■ विश्लेषण (GAJPUR फीडर):');
  if (gajpur.length) {
    for (const g of gajpur) console.log(`  ★ GAJPUR OPEN entry: id=${g.id} date=${g.date} time=${g.time}`);
  } else if (rawHasGajpur) {
    console.log('  ★ raw response में "GAJPUR" मिला (फ़ाइल देखें) — parser miss संभव');
  } else {
    console.log('  ✗ GAJPUR की कोई OPEN entry नहीं मिली।');
  }
  console.log(`  (आज ${dates.numeric}: ${todayRows.length} open · कल ${dates.yNumeric}: ` +
    `${parsed.filter(o => String(o.date || '') === dates.yNumeric).length} open)`);
  line();
  return { alive: true, listOk: true, outages: parsed, gajpur, todayRows, rawHasGajpur, raw: fullRaw };
}

// ── STANDALONE OTP send (full cookie control) ──
async function sendOtpStandalone() {
  // 1. seed
  const seed = await portalReq('GET', `${PORTAL}/UserAccounts/Login`,
    { headers: { Accept: 'text/html,*/*' } });
  console.log(`  seed /UserAccounts/Login → HTTP ${seed.status}` +
    ` (${seed.text.length} chars, cookies: ${[...jar.keys()].join(', ') || '—'})`);
  // 2. challenge (cookies के साथ)
  const ch = await getChallenge();
  console.log(`  challenge ✓ (nonce=${String(ch.nonce).slice(0, 8)}…, cookies: ${[...jar.keys()].join(', ') || '—'})`);
  // 3. encrypt + send
  const enc = await rsaOaep(ch.publicKey, `${MOBILE}|${BUILD_ID}|${ch.nonce}|${ch.timestamp}`);
  const r = await portalReq('POST', `${PORTAL}/UserAccounts/SendOTPForMobile`, {
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json, text/plain, */*' },
    body: new URLSearchParams({ encryptedPayload: enc }).toString(),
  });
  await saveJar();
  let j = null; try { j = JSON.parse(r.text.trim()); } catch { /* */ }
  console.log(`  SendOTPForMobile → HTTP ${r.status} body=${r.text.slice(0, 200)}`);
  const ok = String(j?.Status) === '1';
  return { ok, message: j?.Message || r.text.slice(0, 200) };
}

// ── STANDALONE OTP verify → xcode harvest ──
async function verifyOtpStandalone(otp) {
  // 1. challenge (cookies के साथ)
  const ch = await getChallenge();
  // 2. encrypt + verify POST
  const enc = await rsaOaep(ch.publicKey, `${MOBILE}|${otp}|${ch.nonce}|${ch.timestamp}`);
  const r = await portalReq('POST', `${PORTAL}/UserAccounts/ValidateOTPForMobileLogin`, {
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json, text/plain, */*' },
    body: new URLSearchParams({ encryptedPayload: enc }).toString(),
  });
  await saveJar(); // ★ IMMEDIATE — login-mark cookie कभी न खोएँ
  console.log(`  ValidateOTPForMobileLogin → HTTP ${r.status}`);
  console.log(`  body: ${r.text.slice(0, 300)}`);

  // HTML-direct case (redirect-followed landing)
  let j = null; try { j = JSON.parse(r.text.trim()); } catch { /* */ }

  const tryHarvest = (html) => {
    const parsed = parseSessionFromHtml(html);
    return parsed.xcode ? parsed : null;
  };

  if (!j && /<html/i.test(r.text)) {
    const direct = tryHarvest(r.text);
    if (direct) return { ok: true, parsed: direct, via: 'verify-redirect' };
  }
  if (String(j?.Status) !== '1') {
    return { ok: false, message: j?.Message || r.text.slice(0, 200), rejected: true };
  }

  // 3. landing candidates (captchaLogin के exact branches)
  const candidates = [];
  if (j.Action === 'AppLists') candidates.push(`${PORTAL}/AppLists/Projects`);
  else if (j.Action === 'Login') candidates.push(`${PORTAL}/Login/ProjectLogin`);
  if (j.FormsID && String(j.FormsID) !== '0') candidates.push(`${PORTAL}/UI/Form?FormId=${j.FormsID}`);
  if (!candidates.some(u => u.includes('/UI/Form'))) candidates.push(`${PORTAL}/UI/Form?FormId=13905`);
  if (!candidates.includes(`${PORTAL}/AppLists/Projects`)) candidates.push(`${PORTAL}/AppLists/Projects`);

  console.log(`  landing candidates: ${candidates.map(u => u.replace(PORTAL, '')).join(' → ')}`);
  for (const u of candidates) {
    const page = await portalReq('GET', u, { headers: { Accept: 'text/html,*/*' } });
    await saveJar();
    const title = (page.text.match(/<title>([^<]*)<\/title>/i) || [])[1] || '';
    const parsed = parseSessionFromHtml(page.text || '');
    // ★ landing page HTML save — GAJPUR/आज की date direct page में खोजने के लिए
    const safeName = u.replace(/[^a-zA-Z0-9]/g, '_').slice(-60);
    await writeFile(join(HERE, `.live_landing_${safeName}.html`), page.text || '');
    const dates = istDates();
    const pageGajpur = /GAJPUR/i.test(page.text || '');
    const pageToday = page.text?.includes(dates.numeric) || page.text?.includes(dates.alpha);
    console.log(`    ${u.replace(PORTAL, '')} → HTTP ${page.status} (${page.text.length} chars, ` +
      `title="${title.slice(0, 40)}") xcode=${parsed.xcode ? '✓' : '✗'}` +
      `${pageGajpur ? ' · ★GAJPUR-टेक्स्ट' : ''}${pageToday ? ' · ★आज-की-date' : ''}`);
    if (parsed.xcode) return { ok: true, parsed, via: u, pageText: page.text };
    if (page.status === 500) console.log(`      body: ${page.text.slice(0, 120)}`);
  }
  return { ok: false, message: 'OTP सही पर xcode किसी landing page पर नहीं मिला', verifyJson: j };
}

// ── dispatch ──
const [cmd, otpArg] = process.argv.slice(2);

try {
  if (cmd === 'status') {
    const { session, source } = await bestSession();
    if (!session?.token) { console.log('कोई सेशन सेव नहीं है।'); process.exit(1); }
    console.log(`सेशन: ${source} — mobile=${session.mobileNo} token=${String(session.token).slice(0, 8)}…`);
    const hb = await validateSessionAlive(session);
    console.log(`heartbeat: alive=${hb.alive} reason=${hb.reason}` +
      (hb.serverMessage ? ` server="${hb.serverMessage}"` : ''));
    process.exit(hb.alive ? 0 : 2);
  }

  if (cmd === 'check') {
    const { session, source } = await bestSession();
    if (!session?.token) { console.log('✗ सेशन नहीं मिला — पहले OTP से login करें।'); process.exit(1); }
    console.log(`सेशन स्रोत: ${source}`);
    const r = await runCheck(session, source);
    process.exit(r.alive && r.listOk ? 0 : 3);
  }

  if (cmd === 'send') {
    line('═'.repeat(64));
    console.log('OTP SMS भेजी जा रही है (standalone full-cookie flow) …');
    const s = await sendOtpStandalone();
    console.log(`  → ok=${s.ok} message="${s.message}"`);
    console.log(`  जार cookies: ${[...jar.keys()].join(', ') || '—'}`);
    process.exit(s.ok ? 0 : 5);
  }

  if (cmd === 'verify') {
    if (!otpArg || !/^\d{4,8}$/.test(otpArg)) {
      console.log('उपयोग: node live_verify_gajpur.mjs verify <otp>');
      process.exit(1);
    }
    line('═'.repeat(64));
    console.log(`OTP verify (standalone) — ${MOBILE}`);
    line('═'.repeat(64));
    const v = await verifyOtpStandalone(otpArg);
    if (!v.ok) {
      console.log(`✗ verify विफल: ${v.message}`);
      if (v.verifyJson) console.log('  (verify JSON ऊपर — FormsID/Action देखें)');
      process.exit(4);
    }
    console.log(`✓ xcode मिला (via ${v.via}) — token=${String(v.parsed.xcode).slice(0, 10)}…`);
    // सेशन बनाओ + सेव (फ़ाइल + Supabase वॉल्ट — ऐप अगली push इसी से करेगा)
    const session = {
      mobileNo: MOBILE,
      token: v.parsed.xcode,
      iuvLogin: v.parsed.iuvLogin || MOBILE,
      roleId: v.parsed.roleId || null,
      ...(v.parsed.aesKey ? { aesKey: v.parsed.aesKey } : {}),
      ...(v.parsed.aesIv ? { aesIv: v.parsed.aesIv } : {}),
      cookies: cookieStr(),
    };
    await saveSessionFile(session);
    try {
      await upsertSession(session);
      console.log('  ✓ सेशन Supabase वॉल्ट में भी लिखा गया (ऐप की अगली push इसी live session से)');
    } catch (e) { console.log('  (वॉल्ट write fail:', e?.message || e, ')'); }
    console.log(`  cookies: ${session.cookies.slice(0, 120)}…`);
    // जांच चलाओ
    const r = await runCheck(session, 'fresh-otp');
    process.exit(r.alive && r.listOk ? 0 : 3);
  }

  // default: वॉल्ट try → OTP send
  line('═'.repeat(64));
  console.log('AppSavy LIVE VERIFY — Gajpur trip entry जांच');
  console.log(`(ऑपरेटर: ${MOBILE} · USER 132_KV_KAURIRAM · ${new Date().toISOString()})`);
  line('═'.repeat(64));
  const { session, source } = await bestSession();
  if (session?.token && session?.cookies) {
    line();
    console.log(`■ वॉल्ट-सेशन (${source}) जांच …`);
    const hb = await validateSessionAlive(session);
    console.log(`  heartbeat: alive=${hb.alive} reason=${hb.reason}` +
      (hb.serverMessage ? ` server="${hb.serverMessage}"` : ''));
    if (hb.alive) {
      const r = await runCheck(session, source);
      process.exit(r.alive && r.listOk ? 0 : 3);
    }
    console.log('  → वॉल्ट-सेशन मृत — fresh OTP लॉगिन ज़रूरी।');
  }
  line();
  console.log('■ OTP SMS भेजी जा रही है …');
  const s = await sendOtpStandalone();
  if (s.ok) {
    console.log('✓ OTP SMS भेज दी गई — SMS से code लेकर:');
    console.log('  node scripts/live_verify_gajpur.mjs verify <OTP>');
  } else {
    console.log('✗ OTP नहीं भेजी जा सकी:', s.message);
    process.exit(5);
  }
} catch (e) {
  console.error('✗ अप्रत्याशित त्रुटि:', e);
  process.exit(99);
}
