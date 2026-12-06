import React, { useState, useEffect } from 'react';

/* ─────────────────────────────────────────────────────────────
   AppSavySettings — Native OTP+Password Login (Tier-2.5)
   ─────────────────────────────────────────────────────────────
   PRIMARY (live-verified 2026-09-04 — the AppSavy APK's own flow):
   mobile → OTP भेजें (SMS) → SMS code + password → Login.
   1. ValidateOTPA  = one-time device registration (STATUS=0)
   2. CHECK_APPASAVYLOGINREGISTRATIONA = credential login
      (STATUS=4 "Login successful") → Reg_Token — MONTHS-long,
      no captcha, no browser. Business API works directly with it.

   PUSH SESSION (optional, web protocol): pushes use the web
   xcode session (~30 min). After the native login the operator
   can capture it with the same OTP ("push-session capture"
   button) or a fresh OTP round.

   FALLBACK: the older password + InAppBrowser captcha flow stays
   below (collapsed) for when SMS delivery has problems. */

import {
  syncSessionFromVault,
  upsertSession,
} from '../lib/appsavySessionVault.js';
import { verifyOtp, normalizeMobile } from '../lib/appsavyOtpLogin.js';
import {
  sendOtp,
  nativeValidateOtp,
  nativeLogin,
  nativeGetProjects,
  getNativeSession,
} from '../lib/appsavyNativeLogin.js';
// ★ TIER38: portal-protocol का in-app captcha login (कोई browser/
// plugin/SMS dependency नहीं) — userID+password vault से pre-filled।
import AppSavyCaptchaCard from './AppSavyCaptchaCard.jsx';
// ★ TIER39: transport self-test — APK build ठीक है या नहीं, एक tap
// में पता (login-page + captcha image असली ladder से)।
import { probeAppSavyTransport } from '../lib/appsavyHttp.js';

export default function AppSavySettings() {
  const [session, setSession] = useState(null);
  const [mobile, setMobile] = useState('');
  const [password, setPassword] = useState('');
  const [otp, setOtp] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otpBusy, setOtpBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [showPwd, setShowPwd] = useState(false);
  const [showFallback, setShowFallback] = useState(false);
  const [native, setNative] = useState(null);
  // ★ FIX (05-Sep-2026 owner device-round): the owner could not find
  // the OTP button — because a logged-in state (Reg_Token + push-
  // session) HID the whole login form and offered no re-login path.
  // forceLoginUi keeps the session intact but reveals the full
  // mobile → OTP → password login form again on demand.
  const [forceLoginUi, setForceLoginUi] = useState(false);
  // ★ TIER39: transport self-test state
  const [probe, setProbe] = useState(null);
  const [probeBusy, setProbeBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const s = await syncSessionFromVault();
      const n = await getNativeSession();
      if (cancelled) return;
      setSession(s);
      setMobile(s?.mobileNo || '');
      setPassword(s?.password || '');
      setNative(n);
    })();
    return () => { cancelled = true; };
  }, []);

  /* ── Step 1: OTP dispatch (proven RSA web route) ── */
  const handleSendOtp = async () => {
    const m = normalizeMobile(mobile);
    if (!m) { setMsg('⚠ Mobile नंबर 10 अंकों का होना चाहिए (देश कोड/+91 नहीं)'); return; }
    setMobile(m);
    setOtpBusy(true);
    setMsg('OTP भेजी जा रही है … (SMS 1-2 मिनट में आती है)');
    try {
      const r = await sendOtp(m);
      if (r.ok) {
        setOtpSent(true);
        setMsg('📲 OTP भेज दी गई है — SMS का 6-अंकों का code + अपना password नीचे डालें (~5 मिनट में expire)');
      } else {
        setMsg(`⚠ OTP नहीं भेजी जा सकी: ${r.message || 'unknown error'}`);
      }
    } catch (e) {
      setMsg(`✗ त्रुटि: ${e.message}`);
    }
    setOtpBusy(false);
  };

  /* ── Step 2+3: native login (OTP → device reg → credentials) ── */
  const handleNativeLogin = async () => {
    if (!/^\d{4,8}$/.test(otp)) { setMsg('⚠ SMS वाला 6-अंकों का OTP डालें'); return; }
    const p = password.trim();
    if (p.length < 8) { setMsg('⚠ Password कम से कम 8 अक्षर का होना चाहिए'); return; }
    setOtpBusy(true);
    try {
      // Step 2: ValidateOTPA — one-time device registration
      setMsg('OTP verify हो रहा है (device registration) …');
      const v = await nativeValidateOtp(mobile, otp);
      if (!v.ok) {
        setMsg(`⚠ ${v.message} — नई OTP भेजें और दोबारा कोशिश करें`);
        setOtpBusy(false);
        return;
      }
      // Step 3: credential login → Reg_Token (months-long)
      setMsg('Login हो रहा है (credentials, बिना captcha) …');
      const r = await nativeLogin(mobile, p);
      if (r.ok) {
        const s = await syncSessionFromVault();
        const n = await getNativeSession();
        setSession(s);
        setNative(n);
        setForceLoginUi(false);
        setMsg('✓ Login successful! Reg_Token (months-long) मिल गया — अब कभी OTP नहीं चाहिए। Push-session चाहिए तो नीचे वाला button दबाएँ');
      } else {
        setMsg(`⚠ ${r.message}`);
      }
    } catch (e) {
      setMsg(`✗ त्रुटि: ${e.message}`);
    }
    setOtpBusy(false);
  };

  /* ── Optional: web push-session capture (same OTP round) ── */
  const handlePushSession = async () => {
    if (!/^\d{4,8}$/.test(otp)) { setMsg('⚠ Push-session के लिए SMS वाला OTP चाहिए (एक ही OTP दोबारा नहीं आता — पहले नई OTP भेजें)'); return; }
    setOtpBusy(true);
    setMsg('Web push-session capture हो रहा है …');
    try {
      const r = await verifyOtp(mobile, otp);
      if (r.ok) {
        const s = await syncSessionFromVault();
        setSession(s);
        setMsg('✓ Push-session भी capture हो गया — 🚀 पुश पूरी तरह तैयार');
      } else {
        setMsg(`⚠ ${r.message} — OTP expire/used हो सकता है। नई OTP भेजकर सिर्फ़ यह button दबाएँ`);
      }
    } catch (e) {
      setMsg(`✗ त्रुटि: ${e.message}`);
    }
    setOtpBusy(false);
  };

  /* ── Native token / business-API test ── */
  const handleNativeTest = async () => {
    setBusy(true);
    setMsg('Business API check हो रहा है (GetProjectsA) …');
    try {
      const r = await nativeGetProjects();
      setMsg(r.message);
    } catch (e) {
      setMsg(`✗ त्रुटि: ${e.message}`);
    }
    setBusy(false);
  };

  /* ── TIER39: transport self-test (login-page + captcha image) ── */
  const handleTransportTest = async () => {
    setProbeBusy(true);
    setProbe(null);
    try {
      const r = await probeAppSavyTransport();
      setProbe(r);
    } catch (e) {
      setProbe({ ok: false, message: `✗ ${e?.message || e}` });
    }
    setProbeBusy(false);
  };

  /* ── Legacy password/browser flow (fallback) ── */
  const handleSave = async () => {
    setBusy(true);
    setMsg('सेव हो रहा है …');
    try {
      const m = normalizeMobile(mobile);
      const p = password.trim();
      if (!m) { setMsg('⚠ Mobile नंबर 10 अंकों का होना चाहिए'); setBusy(false); return; }
      if (p.length < 6) { setMsg('⚠ Password कम से कम 6 अक्षर का होना चाहिए'); setBusy(false); return; }
      await upsertSession({ mobileNo: m, password: p });
      setMsg('✓ Credentials सेव हो गए।');
      const s = await syncSessionFromVault();
      setSession(s);
    } catch (e) {
      setMsg(`✗ त्रुटि: ${e.message}`);
    }
    setBusy(false);
  };

  const handleClear = async () => {
    if (!confirm('Session clear करें? (mobile + password + Reg_Token भी हट जाएँगे)')) return;
    await upsertSession({
      mobileNo: null, password: null, token: null, cookies: null,
      aesKey: null, aesIv: null, iuvLogin: null, roleId: null,
      regToken: null, nativeLoginAt: null,
    });
    setMobile(''); setPassword(''); setOtp(''); setOtpSent(false);
    setSession(null); setNative(null);
    setForceLoginUi(false);
    setMsg('✓ Clear हो गया');
  };

  const isReady = session?.token && session?.cookies;
  const nativeReady = native?.regToken || session?.regToken;
  // Login form visible when NOT logged in, or when the operator
  // explicitly asked to re-login (↻ button) — session stays intact
  // until the new login actually succeeds.
  const showLoginUi = !nativeReady || forceLoginUi;

  return (
    <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 space-y-3">
      <div className="flex items-center gap-2 flex-wrap">
        <span className="text-xl">🚀</span>
        <h3 className="font-bold text-sm text-emerald-900">AppSavy Login</h3>
        {nativeReady && (
          <span className="ml-auto text-[10px] font-bold bg-emerald-600 text-white rounded px-2 py-0.5">
            ✓ Logged in (Reg_Token)
          </span>
        )}
        {!nativeReady && (
          <span className="ml-auto text-[10px] font-bold bg-amber-500 text-white rounded px-2 py-0.5">
            ⚠ Login करें
          </span>
        )}
        {isReady && (
          <span className="text-[10px] font-bold bg-sky-600 text-white rounded px-2 py-0.5">
            Push-session ✓
          </span>
        )}
      </div>

      {/* ★ TIER39: transport self-test — "login नहीं हो रहा / fetch
          failed" का पहला निदान-step। APK नया build है या पुराना,
          यही बता देता है (via: capacitor-http = सही; fetch = पुराना)। */}
      <div className="bg-white border border-slate-200 rounded-lg px-3 py-2 text-[11px] space-y-1">
        <div className="flex items-center gap-2">
          <b className="text-slate-700">🧪 AppSavy Transport Test</b>
          <button data-touch-action
            onClick={handleTransportTest}
            disabled={probeBusy}
            className="ml-auto btn-ghost text-[10px] disabled:opacity-50"
          >{probeBusy ? 'जाँच हो रही है…' : 'चलाएँ'}</button>
        </div>
        <div className="text-slate-500 leading-snug">
          portal का login-page + captcha image असली transport से माँगकर
          बताता है — request किस रास्ते गई। APK में यहाँ <b>via: capacitor-http</b>
          दिखे तो build ठीक है।
        </div>
        {probe && (
          <div className={`rounded px-2 py-1.5 leading-snug ${
            probe.ok ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                     : 'bg-rose-50 text-rose-700 border border-rose-200'
          }`}>
            <div>{probe.message}</div>
            {probe.via && (
              <div className="text-[10px] text-slate-500 mt-0.5">
                via: <b>{probe.via}</b>{probe.ms ? ` · ${probe.ms}ms` : ''}
                {probe.captcha?.jpegMagic ? ` · captcha image ✓ ${probe.captcha.bytes} bytes` : ''}
              </div>
            )}
            {!probe.ok && (
              <div className="text-[10px] text-slate-500 mt-0.5">
                via <b>fetch</b> + "Failed to fetch" दिखे ⇒ यह APK पुराने build से बना है —
                नया zip (TIER39+) से दोबारा build करें।
              </div>
            )}
          </div>
        )}
      </div>

      {!showLoginUi && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2 text-[11px] text-emerald-900 leading-relaxed">
          ✓ <b>OTP की ज़रूरत नहीं है</b> — Reg_Token active है (months तक चलता है)
          {isReady ? <> और push-session भी ✓ है</> : null}।
          दोबारा login करना हो (नया device / password बदला) तो नीचे <b>↻ दोबारा Login</b> दबाएँ —
          तब <b>📲 OTP भेजें</b> button वापस दिखेगा।
        </div>
      )}

      {showLoginUi && (
        <div className="bg-sky-50 border border-sky-300 rounded-lg px-3 py-2 text-[11px] text-sky-900">
          💡 <b>सबसे आसान: 🔐 Captcha Login</b> (नीचे) — userID + password भरे मिलेंगे, सिर्फ़
          captcha टाइप करना है (portal वाला तरीका)।<br/>
          OTP वाला तरीका (मोबाइल → OTP भेजें → SMS code + password → Login) SMS न आने पर
          नीचे काम आता है — device registration के बाद Reg_Token months चलता है।
        </div>
      )}

      {/* ★ TIER38: portal के password-login का पूरा in-app replica —
          login न होने पर (या push-session गायब होने पर) सबसे ऊपर।
          operator सिर्फ़ captcha टाइप करता है (owner spec:
          userID = mob no, password, captcha)। */}
      {(showLoginUi || !isReady) && (
        <AppSavyCaptchaCard
          compact={!showLoginUi}
          onSessionCaptured={async (session, message) => {
            const s = await syncSessionFromVault();
            setSession(s);
            setMobile(s?.mobileNo || '');
            setPassword(s?.password || '');
            setMsg(message || '✓ Captcha login सफल — 🚀 पुश तैयार');
            // session अब fresh — OTP राउंड reset
            setOtpSent(false);
            setOtp('');
          }}
        />
      )}

      <div className="space-y-2">
        <label className="block">
          <span className="text-xs font-semibold text-slate-700">AppSavy Mobile Number</span>
          <input
            type="tel"
            inputMode="numeric"
            value={mobile}
            onChange={(e) => setMobile(e.target.value.replace(/\D/g, '').slice(0, 12))}
            placeholder="9453043689"
            className="mt-0.5 w-full px-2 py-1.5 border border-slate-300 rounded text-sm focus:outline-none focus:ring-1 focus:ring-emerald-500"
          />
          {mobile.length > 0 && !normalizeMobile(mobile) && (
            <span className="text-[10px] text-rose-600">10 अंक चाहिए (अंतरराष्ट्रीय format अपने आप ठीक हो जाएगा)</span>
          )}
        </label>

        {otpSent && showLoginUi && (
          <>
            <label className="block">
              <span className="text-xs font-semibold text-slate-700">SMS वाला OTP (6 अंक)</span>
              <input
                type="tel"
                inputMode="numeric"
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 8))}
                placeholder="______"
                autoFocus
                className="mt-0.5 w-full px-2 py-1.5 border border-sky-300 rounded text-sm tracking-[0.4em] font-mono focus:outline-none focus:ring-1 focus:ring-sky-500"
              />
            </label>
            <label className="block">
              <span className="text-xs font-semibold text-slate-700">AppSavy Password</span>
              <div className="flex gap-1 mt-0.5">
                <input
                  type={showPwd ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="AppSavy app वाला password"
                  className="flex-1 px-2 py-1.5 border border-slate-300 rounded text-sm focus:outline-none focus:ring-1 focus:ring-emerald-500"
                />
                <button data-touch-action
                  type="button"
                  onClick={() => setShowPwd(!showPwd)}
                  className="text-[10px] px-2 border border-slate-300 rounded hover:bg-slate-100"
                >{showPwd ? '🙈' : '👁'}</button>
              </div>
            </label>
          </>
        )}
      </div>

      <div className="flex gap-2 flex-wrap">
        {!otpSent && showLoginUi ? (
          <button data-touch-action
            onClick={handleSendOtp}
            disabled={otpBusy || !normalizeMobile(mobile)}
            className="btn-primary bg-sky-600 hover:bg-sky-700 text-xs disabled:opacity-50"
          >{otpBusy ? 'भेजी जा रही है…' : '📲 OTP भेजें'}</button>
        ) : null}
        {otpSent && showLoginUi && (
          <>
            <button data-touch-action
              onClick={handleNativeLogin}
              disabled={otpBusy || otp.length < 4 || password.trim().length < 8}
              className="btn-primary bg-emerald-600 hover:bg-emerald-700 text-xs disabled:opacity-50"
            >{otpBusy ? 'Login हो रहा है…' : '✓ Login करें (OTP + Password)'}</button>
            <button data-touch-action
              onClick={handleSendOtp}
              disabled={otpBusy || !normalizeMobile(mobile)}
              className="btn-ghost text-xs"
            >↻ नई OTP</button>
          </>
        )}
        {nativeReady && !forceLoginUi && (
          <>
            <button data-touch-action onClick={handleNativeTest} disabled={busy} className="btn-ghost text-xs">
              {busy ? 'जाँच हो रही है…' : '🔍 Business API Test'}
            </button>
            {!isReady && (
              <button data-touch-action onClick={handleSendOtp} disabled={otpBusy} className="btn-ghost text-xs">
                🌐 Push-session के लिए OTP भेजें
              </button>
            )}
            {/* ★ Owner device-round fix: OTP button was UNREACHABLE in
                the logged-in state — this reveals the login form
                (session stays valid until the new login succeeds). */}
            <button data-touch-action
              onClick={() => { setForceLoginUi(true); setOtpSent(false); setOtp(''); setMsg('दोबारा login — mobile नंबर डालकर 📲 OTP भेजें दबाएँ'); }}
              className="btn-ghost text-xs"
              title="Reg_Token फिलहाल चालू ही है — नया login सफल होने तक यहीं बना रहेगा"
            >↻ दोबारा Login (नई OTP)</button>
          </>
        )}
        {nativeReady && forceLoginUi && (
          <button data-touch-action
            onClick={() => { setForceLoginUi(false); setOtpSent(false); setOtp(''); setMsg(''); }}
            className="btn-ghost text-xs"
            title="पुराना Reg_Token अभी भी चालू है — login form बंद करें"
          >✕ Login रद्द करें (पुराना session चालू)</button>
        )}
        {otpSent && nativeReady && !isReady && (
          <button data-touch-action
            onClick={handlePushSession}
            disabled={otpBusy || otp.length < 4}
            className="btn-primary bg-sky-600 hover:bg-sky-700 text-xs disabled:opacity-50"
          >{otpBusy ? 'Capture हो रहा है…' : '🌐 Push-session capture करें'}</button>
        )}
        {(isReady || nativeReady || mobile || password) && (
          <button data-touch-action onClick={handleClear} className="btn-ghost text-xs text-rose-700">Clear</button>
        )}
      </div>

      {msg && (
        <div className="text-[11px] text-slate-700 bg-white border border-slate-200 rounded px-2 py-1.5">
          {msg}
        </div>
      )}

      {/* ── Fallback: password-only save (for legacy flows) ── */}
      <details className="text-[10px] text-slate-500" open={showFallback} onToggle={(e) => setShowFallback(e.target.open)}>
        <summary className="cursor-pointer select-none font-semibold text-slate-600">
          पुराना तरीका (fallback) खोलें — password सेव करना
        </summary>
        <div className="mt-2 space-y-2 border-t border-slate-200 pt-2">
          <div className="flex gap-2 flex-wrap">
            <button data-touch-action
              onClick={handleSave}
              disabled={busy || !normalizeMobile(mobile) || password.trim().length < 6}
              className="btn-primary bg-slate-600 hover:bg-slate-700 text-xs disabled:opacity-50"
            >{busy ? 'प्रतीक्षा करें…' : '✓ Save Credentials'}</button>
          </div>
        </div>
      </details>

      <div className="text-[10px] text-slate-500 leading-relaxed">
        <b>कैसे काम करता है:</b><br/>
        1. <b>🔐 Captcha login</b> (सबसे ऊपर) — portal जैसा ही: userID + password + captcha → push-session (~30 मिनट) → 🚀 पुश तैयार<br/>
        2. <b>OTP वाला native तरीका</b>: Mobile → <b>OTP भेजें</b> → SMS code + password → <b>Login</b> — device registration + credential login → <b>Reg_Token</b> (months-long)<br/>
        3. Reg_Token से Business API सीधे चलती है — 🚀 पुश के लिए web-session चाहिए (ऊपर के किसी भी तरीके से)<br/>
        4. Session expire (~30 मिनट) → 🔐 Captcha login से 15 सेकंड में re-login — OTP का इंतज़ार नहीं
      </div>
    </div>
  );
}
