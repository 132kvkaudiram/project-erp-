import React, { useState, useEffect, useCallback } from 'react';

/* ─────────────────────────────────────────────────────────────
   AppSavyCaptchaCard — TIER38 (08-Sep-2026)
   ─────────────────────────────────────────────────────────────
   Owner requirement: "userID = mob no / password (vault) /
   Captcha — सिर्फ captcha भरना हो।"

   Portal के password-login का पूरा in-app replica (browser नहीं,
   plugin नहीं, SMS नहीं): userID + password vault से pre-filled
   आते हैं, operator सिर्फ captcha की image पढ़कर टाइप करता है।
   Login होते ही push-session (xcode + cookies) capture → vault →
   🚀 पुश तैयार।

   दो जगह इस्तेमाल:
   • Settings → AppSavy Login (primary method)
   • VerifyModal (push के वक़्त session expire → यही card inline
     दिखता है, login के बाद push अपने आप आगे बढ़ता है)।
   ============================================================ */

import {
  fetchCaptcha,
  captchaLogin,
  saveCaptchaCredentials,
} from '../lib/appsavyCaptchaLogin.js';
import { syncSessionFromVault } from '../lib/appsavySessionVault.js';
import { normalizeMobile } from '../lib/appsavyOtpLogin.js';

export default function AppSavyCaptchaCard({ onSessionCaptured, compact = false }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [captchaDataUrl, setCaptchaDataUrl] = useState('');
  const [captchaInput, setCaptchaInput] = useState('');
  const [captchaBusy, setCaptchaBusy] = useState(false);
  const [loginBusy, setLoginBusy] = useState(false);
  const [msg, setMsg] = useState('');

  // Vault से credentials pre-fill + पहली captcha अपने आप
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const s = await syncSessionFromVault();
      if (cancelled) return;
      if (s?.mobileNo) setUsername(String(s.mobileNo));
      if (s?.password) setPassword(String(s.password));
      await refreshCaptcha();
    })();
    return () => { cancelled = true; };
  }, []);

  const refreshCaptcha = useCallback(async () => {
    setCaptchaBusy(true);
    setCaptchaInput('');
    try {
      const r = await fetchCaptcha();
      if (r.ok) {
        setCaptchaDataUrl(r.captchaDataUrl);
        setMsg(compact ? '' : r.message);
      } else {
        setCaptchaDataUrl('');
        setMsg(`⚠ ${r.message}`);
      }
    } catch (e) {
      setMsg(`⚠ ${e?.message || e}`);
    }
    setCaptchaBusy(false);
  }, [compact]);

  const handleLogin = async () => {
    const user = username.trim();
    const pass = password;
    const cap = captchaInput.trim();
    if (!user) { setMsg('⚠ UserID (mobile no) डालें'); return; }
    if (!pass) { setMsg('⚠ Password डालें (पहली बार एक बार टाइप करनी होगी — फिर याद रहेगी)'); return; }
    if (cap.length < 4) { setMsg('⚠ Captcha के ऊपर image में दिखे अक्षर टाइप करें'); return; }
    setLoginBusy(true);
    setMsg('Login हो रहा है …');
    try {
      // credentials पहले vault में — push-time lazy login के लिए
      await saveCaptchaCredentials(user, pass);
      const r = await captchaLogin({ username: user, password: pass, captcha: cap });
      if (r.ok) {
        setMsg('✓ Login सफल — session capture हो गया');
        setCaptchaInput('');
        onSessionCaptured?.(r.session, r.message);
      } else {
        setMsg(`⚠ ${r.message}`);
        // गलत captcha पर server नई captcha दे चुका है — दिखा दो
        if (r.wrongCaptcha && r.captchaDataUrl) {
          setCaptchaDataUrl(r.captchaDataUrl);
          setCaptchaInput('');
        } else if (r.wrongCaptcha) {
          await refreshCaptcha();
        }
      }
    } catch (e) {
      setMsg(`✗ त्रुटि: ${e?.message || e}`);
    }
    setLoginBusy(false);
  };

  const busy = captchaBusy || loginBusy;
  const canLogin = !busy && username.trim() && password && captchaInput.trim().length >= 4;

  return (
    <div className={`border rounded-lg p-2.5 space-y-2 ${
      compact ? 'bg-sky-50 border-sky-200' : 'bg-white border-sky-200'
    }`}>
      <div className="flex items-center gap-2 flex-wrap">
        <span className="text-sm">🔐</span>
        <span className="font-bold text-[12px] text-sky-900">
          Captcha Login <span className="font-normal text-slate-500">(userID + password सिर्फ़ एक बार)</span>
        </span>
        {!compact && (
          <span className="ml-auto text-[10px] text-slate-500">portal वाला तरीका — बिना OTP</span>
        )}
      </div>

      {/* userID + password — vault से pre-filled */}
      <div className={`grid gap-2 ${compact ? 'grid-cols-1' : 'grid-cols-2'}`}>
        <label className="block">
          <span className="text-[10px] font-semibold text-slate-600">UserID (mobile no)</span>
          <input
            type="tel"
            inputMode="numeric"
            value={username}
            onChange={(e) => setUsername(e.target.value.replace(/[^\d\w]/g, '').slice(0, 15))}
            placeholder="9453043689"
            disabled={loginBusy}
            className="mt-0.5 w-full px-2 py-1.5 border border-slate-300 rounded text-sm focus:outline-none focus:ring-1 focus:ring-sky-500 disabled:bg-slate-100"
          />
        </label>
        <label className="block">
          <span className="text-[10px] font-semibold text-slate-600">Password</span>
          <div className="flex gap-1 mt-0.5">
            <input
              type={showPwd ? 'text' : 'password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="AppSavy password"
              disabled={loginBusy}
              autoComplete="off"
              className="flex-1 px-2 py-1.5 border border-slate-300 rounded text-sm focus:outline-none focus:ring-1 focus:ring-sky-500 disabled:bg-slate-100"
            />
            <button data-touch-action
              type="button"
              onClick={() => setShowPwd(!showPwd)}
              className="text-[10px] px-2 border border-slate-300 rounded hover:bg-slate-100"
              title={showPwd ? 'छिपाएँ' : 'दिखाएँ'}
            >{showPwd ? '🙈' : '👁'}</button>
          </div>
        </label>
      </div>

      {/* captcha image + input */}
      <div className="flex items-end gap-2">
        <button data-touch-action
          type="button"
          onClick={refreshCaptcha}
          disabled={busy}
          className="shrink-0 border border-slate-300 rounded bg-white hover:bg-slate-50 disabled:opacity-50 p-0.5"
          title="नई captcha लाने के लिए image दबाएँ"
        >
          {captchaDataUrl ? (
            <img
              src={captchaDataUrl}
              alt="captcha"
              style={{ width: 90, height: 40 }}
              className="block"
            />
          ) : (
            <span className="flex items-center justify-center text-[10px] text-slate-500"
              style={{ width: 90, height: 40 }}>
              {captchaBusy ? '…' : '🔄 लाएँ'}
            </span>
          )}
        </button>
        <label className="flex-1">
          <span className="text-[10px] font-semibold text-slate-600">Captcha</span>
          <input
            type="text"
            value={captchaInput}
            onChange={(e) => setCaptchaInput(e.target.value.replace(/[^a-zA-Z0-9]/g, '').slice(0, 8))}
            placeholder="image के अक्षर"
            maxLength={8}
            disabled={loginBusy || !captchaDataUrl}
            autoFocus={!!captchaDataUrl}
            className="mt-0.5 w-full px-2 py-1.5 border border-sky-300 rounded text-sm tracking-[0.3em] font-mono uppercase focus:outline-none focus:ring-1 focus:ring-sky-500 disabled:bg-slate-100"
          />
        </label>
      </div>

      <div className="flex gap-2 flex-wrap items-center">
        <button data-touch-action
          onClick={handleLogin}
          disabled={!canLogin}
          className="btn-primary bg-sky-600 hover:bg-sky-700 text-xs disabled:opacity-50"
        >{loginBusy ? 'Login हो रहा है…' : '🔐 Login करें (सिर्फ़ captcha)'}</button>
        <button data-touch-action
          onClick={refreshCaptcha}
          disabled={busy}
          className="btn-ghost text-xs disabled:opacity-50"
          title="image अस्पष्ट हो तो नई captcha माँगें"
        >↻ नई Captcha</button>
        {username && !normalizeMobile(username) && (
          <span className="text-[10px] text-rose-600">UserID 10-अंकों का mobile no ही रखें</span>
        )}
      </div>

      {msg && (
        <div className="text-[11px] text-slate-700 bg-white border border-slate-200 rounded px-2 py-1.5 leading-snug">
          {msg}
        </div>
      )}

      {!compact && (
        <div className="text-[10px] text-slate-500 leading-relaxed">
          portal पर जैसे लॉगिन करते हैं वैसा ही — userID, password, captcha।
          password vault में सुरक्षित रहती है (एक बार भरने के बाद अगली बार
          सिर्फ़ captcha टाइप करना होगा)। Session ~30 मिनट चलती है — expire
          होने पर यही card से 15 सेकंड में re-login।
        </div>
      )}
    </div>
  );
}
