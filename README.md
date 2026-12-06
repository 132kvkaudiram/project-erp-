> Delivery status: v1.3.90 audit/button APK was phone-tested. The v1.3.91 production APK was blocked after a real Google Play Protect scan; do not treat it as accepted/clean. Appeal authorization/email are available, but browser access currently prevents submission. See RELEASE_1.3.91.md.

# Current delivery: v1.3.91 / Android 98

Signed production Release, debugging off. [Release details](RELEASE_1.3.91.md), [audit corrections](AUDIT_FIX_CHANGE_REPORT_1.3.90.md), [Play Protect review and remaining verification](PLAY_PROTECT_REVIEW_1.3.91.md).



## 11 November 2026 — audit corrections and larger phone buttons

v1.3.90 audit fixes verified on VIVO 10BD4K01930007X; 20 targeted suites passed. v1.3.91 production Release follow-up disables debugging. Detailed changes, evidence, operations and remaining server/live-test limits: **AUDIT_FIX_CHANGE_REPORT_1.3.90.md**. Build: npm ci, npm run cap:sync, then powershell -ExecutionPolicy Bypass -File scripts/build_android.ps1 (JDK17, Release default).

## Changelog — ★ T102 (v1.3.42, 13-Oct-2026) — OCR अपटाइम + सुपाबेस रिले + आइकन फ़िक्स

Owner शिकायतें: (1) OCR तीनों सेक्शन में "थोड़ी देर चलने के बाद एरर", (2) APK में आइकन नहीं दिखता, (3) सुझाव — "फोटो सुपाबेस पर जाए और जेमिनी वहां से OCR निकाले"।

- **सुपाबेस रिले (owner idea)** — नया `src/lib/relayOcr.js`: फ़ोन से सिर्फ़ **1 upload** (नज़दीकी सुपाबेस India-edge पर) → वहाँ बैठा छोटा relay-function चारों जैमिनी keys × 3.8-Flash की race server-side चलाता है → पढ़ाई वापस। Three modes (Settings → "सुपाबेस रिले"): **ऑटो** (default — direct fail होने पर rescue), **पहले रिले** (हर OCR सबसे पहले सुपाबेस से — बहुत धीमे नेट के लिए), **बंद**। Relay deploy न हो तो चुपचाप no-op — पुराना direct path वैसा ही चलता है। Deploy करने का 2-मिनट step: `supabase/functions/ocr-relay/index.ts` (Dashboard → Edge Functions → नाम `ocr-relay` → paste → Deploy)।
- **धीमे नेट पर race की चौड़ाई लेनों तक (तीनों सेक्शन)** — 4 workers एक ही फोटो 4× चढ़ाकर पतली uplink पर आपस में लड़ते थे; अब netLane की लेन-योजना (fast=4 / slow=3 / crawling=2) race पर भी लागू — हर worker को पूरी pipe।
- **आइकन फ़िक्स** — adaptive foreground में इम्बलम 25-75% बॉक्स में + 16.7% insets = लॉन्चर में नन्हा निशान। अब: UPPTCL इम्बलम सही पैमाने पर (सभी 5 densities, 108dp सही px), insets 0%, legacy/round आइकन भी नए।
- **Version-ईमानदारी** — हर OCR failure-message + scan-log + overlay अब `v1.3.42` भी बताता है (पुराने build की गड़बड़ी नए build के सिर न मढ़े)।
- ERP: per-chunk रिले rescue (direct read तेज़ी से मरे तो वही chunk सुपाबेस से); remarks + readings race में पूरा रिले rescue-ladder।
- Tests: नया `test_t102_relay.mjs` 33/33 (relay इकाई + functional first/rescue/off + आइकन pins + edge-function deliverable pins); पूर्ण regression **64/64**।

## Changelog — ★ T101 (v1.3.41, 12-Oct-2026) — 4-KEY × 3.8-FLASH PARALLEL OCR — कोई मॉनिटर नहीं, रिजल्ट FINAL

- **★ Owner directive:** "अपने पास जैमिनी की 4 keys हैं जिसमे एक प्रीमियम है बाकी 3 जनरल — हर key के लिए अलग अलग जैमिनी 3.8 फ्लैश से OCR कराएं — एक साथ चार गुना काम। हर OCR 3.8 फ्लैश से। कोई मॉनिटर नहीं। OCR किया हुआ रिजल्ट ही final होगा।" — तीनों सेक्शन (डेली एनर्जी, सप्लाई पोजीशन, Upload to ERP) में लागू।
- **4-KEY PARALLEL race (readings + टिप्पणी):** एक ही photo पर 4 workers × `gemini-3.8-flash`, हर एक अपनी key से शुरू (`raceStartKey(i)` round-robin — T79 "सब premium से" RETIRE)। ★ **पहली वैध पढ़ाई = FINAL** — winner आते ही बाक़ी 3 workers abort (keys/quota/upload बचा)। एक key धीमी/429/मरी हो तो बाक़ी तीन race जीत लेती हैं — "किसी भी सेक्शन में OCR काम नहीं कर रहा" वाला दिन खत्म।
- **ERP में हर भाग अपनी key:** `keySlot` → `keyBase` → `raceStartKey` — 24-घंटे का scan = 4 भाग = **4 keys × 3.8-flash समानांतर** (एक साथ चार गुना काम)। हर worker की chain में बाक़ी keys 429 पर घूमती रहती हैं।
- **★ कोई मॉनिटर नहीं:** cross-check (हर भाग पर दूसरी AI राय) और strip-scan (12 कॉलम-calls) अब **DEFAULT OFF** — explicit opt-in ही। voteCell की एक राय → `s:'single'` — **OCR रिजल्ट FINAL**।
- **Zen tiers RETIRE:** Muse/MiMo auto-fallback से बाहर (owner: हर OCR 3.8-फ्लैश से; Zen free models तीसरे-पक्ष apps से 403 anyway)। बची फॉलबैक: सब-timeout → slow-network rescue (75s अकेला read) → Tier-2 retry (8192)।
- **Performance:** ERP full-day में अब 4 full-image calls (पहले 4 main + cross-checks + 12 strips) — upload/quota बचा; readings में 4 समानांतर workers में सबसे तेज़ जीतती है। Scorecard में winner की **FIRST-VALID ★** line + बाक़ी SUPERSEDED।
- Tests: नया `test_t101_quad_key_race` **35/35** + नया `test_t101_functional` (mocked fetch — 4 keys एक साथ, premium 429 → दूसरी key winner 87ms, hang वाले abort) + पुराने pins update — **पूर्ण regression 63/63**।
- APK: v1.3.41 (versionCode 48), same `kauriram.keystore` signature — installed ऐप से सीधे in-app update। Supabase + filebin (kauriram-t101-5282) दोनों पर LIVE।

## Changelog — ★ T99 (v1.3.40, 11-Oct-2026) — SINGLE-ANCHOR RACE (3.8 Flash only) + DUO-RESTORE दरवाज़ा

- **★ जड़ (PC live-test):** `scripts/ocr_and_upload.mjs` के 11-Oct live run में `gemini-3.1-pro` हर chunk पर **HTTP 404 "model not found"** — Google ने उसे API से हटा दिया। `3.8-flash` ने अकेले 24/24 घंटे पढ़े। T94 का duo अब नाम का ही था: मरा racer हर scan पर फिरता + उसकी chain वही photo 3.8 पर दोबारा चढ़ाती (T93 duplicate-upload बीमारी)।
- **SINGLE-ANCHOR race:** DEFAULT में अब सिर्फ `gemini-3.8-flash` (anchor — पूर्ण key+model chain, 25s)। Vote नहीं — पढ़ाई full and final (दूसरा ज़िंदा Gemini नहीं बचा)। फॉलबैक चेन: **3.8-retry (15s, 8192 tokens) → Muse Spark 1.3 (xhigh) → MiMo 2.5**।
- **5 जगह के no-op/crash बग ठीक:** (1) `getFastQuadPlan` का `length === 2` gate single-racer config को ignore कर रहा था — अब 1-2 dynamic readers; (2) `ocrWithQuadConsensus` का `[anchorP, proP]` destructure 1-reader पर crash देता — अब conditional pro job; (3) `ERP_RACE_RACERS` से g31p हटा + g38 की fallbackModel null; (4) provider "gemini" (Gemini-only mode) का forced 3.1-pro call हटा; (5) orientation/strip की chains से 3.1-pro हटा।
- **Duo-RESTORE दरवाज़ा (code-change नहीं):** Settings → AI racers में नया **"＋ Racer 2 जोड़ें (duo restore)"** बटन — दूसरा model नाम डालकर Save = anchor ∥ pro (35s, COLOR variant) + majority vote वापस। ✕ से हटाकर single-anchor वापस। Validation अब 1-2 unique racers स्वीकारती है; rescue में saved single-anchor config कभी नहीं मिटता।
- **Performance:** हर scan में API calls आधे (2 racers → 1), upload bandwidth 1× (हर photo एक बार), मरे model के 404 calls शून्य। धीमे नेट पर पूरा bandwidth इकलौते reader को।
- Tests: tier35 **97/97** · t94→T99 **33/33** · camera_split **34/34** · user_prompt **99/99** + सभी version-pins `vc47/1.3.40` पर।
- APK: v1.3.40 (versionCode 47), same `kauriram.keystore` signature — installed ऐप से सीधे in-app update।

## Changelog — T85/T86 (v1.3.29, 07-Oct-2026) — PHASE-SPREAD RULES + TF-DOUBLE + WEBGUI FIX (owner: T84 live-trial)

- **132kV वोल्टेज ±1 (T85):** owner शिकायत — "132kv के वोल्टेज (गोला, बरहुआ, 132KV बस आदि) में ±1 वाला रूल अप्लाई नहीं हुआ, सारे फेज R, Y और B सामान" — जड़: T80 का spread सिर्फ़ P61/P62 (YPH/BPH) तक सीमित था। अब पूरा V132 समूह (P03/P08/P12/P13/P61/P62) और हर current तिकड़ी (R/Y/B) expand-time पर फैलती है; repair-loop भी देखता है। Offset हमेशा NON-ZERO (तीनों कभी सामान नहीं)।
- **करंट ±3-4 (T86):** owner नियम — "हम logsheet में मैक्सिमम लोड तीनो फेज में लिखते हैं, लेकिन ERP में ±3 से 4 amp वेरिएशन/phase लगना चाहिए (132KV और 33KV दोनों फीडर)" — anchor (logsheet का max) EXACT रहता है, बाक़ी दो फेज़ ±3 या ±4 (random दिशा); result कभी 1 से नीचे नहीं; dead-line (0) जैसी की वैसी; decimal format बरक़रार।
- **TF Load दोगुना (T86):** owner नियम — "ट्रांसफार्मर 2nd (40MVA) का MW दशमलव में, और ठीक उसी का दोगुना ट्रांसफार्मर 1st (63MVA) के लिए" — हर घंटे P17 = ठीक 2×P22 enforce होता है; OCR में एक पढ़ ग़लत हो तो कम-सहमति वाला cell ठीक होता है (बराबरी पर TF2 primary — owner पहले TF2 लिखते हैं); operator का 'manual' cell कभी नहीं छेड़ा जाता; 0/B-D/TRIP वाला तरफ़ा skip (T/F बंद); ठीक किए cell पर 🛠 fix + ⭕ से पुरानी value वापस। गवाही: owner की असली 5.10 file — 12/12 घंटे exact दोगुना (8 fix से)।
- **WebGUI बटन fix (T85):** "WebGUI खोले पर toast दिखा फिर गायब" — जड़: native में async-handler का window.open popup-block होता था। अब openWebgui external-mode सीधे Custom Tabs (inapp.open) से खोलता है; page-load/page-error events से toast "SAP page आ गई"; inapp dialog hang → 10s timeout → Custom Tabs fallback।
- Tests: `test_t85_phase_spread_webgui.mjs` (26) + `test_t86_loadpair_current.mjs` (20) + पूरा regression 52/52 suites।

## Changelog — TIER84 (v1.3.28, 06-Oct-2026) — EXCEL-TEMPLATE ALIGNMENT

- Owner की असली Excel (Measuring Point 132 KV SS Kauriram) से template का byte-level मिलान: सभी 56 points का order/equipment/MP/desc/reader सटीक; WINDING पहले OIL बाद में (export order); YPH/BPH hourly (कोई anchor-fallback नहीं); ख़ाली P61/P62 → कोई row नहीं; Load MW 2-decimals।
- 17-block prompt (B01-B17) sheet-photo से verified; TFI/TFII/BASGAON hints के positional सुधार; DCV hint में 120V-total चेतावनी।

## Changelog — TIER83 (v1.3.27, 06-Oct-2026) — OCR-RESULT AUTO-UPLOAD

- Owner: "logsheet का OCR हो और उसके सहित OCR का रिज़ल्ट भी upload हो" — सारे भाग पढ़े जाते ही app खुद .txt बनाकर WebGUI auto-upload चला देती है (SAP login पहले से भरा हो); master-abort Cancel बटन + all-quota-dead दोनों पूरा scan रोकते हैं।

## Changelog — TIER82 (v1.3.26, 06-Oct-2026) — WEBGUI BUTTON

- "WebGUI खोले" बटन: tcode sanitize (bad save को dead नहीं), ignoreUntrustedSSLError, documents-mें file + share fallback।

## Changelog — TIER79-81 (v1.3.23-25, 03-04 Oct-2026)

- T79: reading हमेशा 2-decimals ("125.00") — owner Google-Sheet export जैसा; SPECIFIC GRAVITY constant point (120); Load-MW integer truncation RETIRED।
- T80: 132kV phase-voltage ±1 random spread (YPH/BPH) — owner rule "R=134 हो तो Y/B को 135 ही नहीं"।
- T81: OCR reliability pack — vote/conflict badges, range warnings, dead-racer skip।

## Changelog — TIER78 (v1.3.22, 03-Oct-2026) — SUPPLY POSITION DAY-START & BREAKER RULES (owner: 29-09 logsheet review)

- **डायरेक्ट S/D पर B/D 00:00 से:** दिन में कोई B/D entry नहीं और पहली ही entry डायरेक्ट "S/D taken" हो — टिप्पणी में ब्रेकर-ओपन (C.B open / ब्रेकर खोला गया / फिर LSI-BSI खोला गया) नहीं मिले तो फीडर आधी रात से ही डेड था: B/D 00:00→S/D समय + S/D आगे — एक ही combined B/D+S/D event, startTime "00:00"। ब्रेकर-ओपन entry मिले तो S/D उसी समय से (कोई B/D नहीं)।
- **S/D तब तक जब तक ब्रेकर लगे:** "S/D return" के बाद ब्रेकर लगाने/try+close/charge की टिप्पणी आए तो वही endTime (29-09: TF का return 09:20 पर, ब्रेकर 09:25 पर — S/D ख़त्म 09:25 पर)। try जो TRIP हो जाए वह supply वापस नहीं करता — outage अगले event से जुड़ा रहता है (कोई gap नहीं)।
- **बिना start का S/D return:** दिन भर कोई "S/D taken" नहीं और सिर्फ़ "S/D return" मिले (10MVA TF, उनवल) → फीडर 00:00 से ही बाहर था: startTime "00:00", endTime = ब्रेकर-वापस या return समय। fault attend हुआ हो ("after attending…") तो B/D+S/D (23:10 घंटे जैसे उनवल), साफ़ planned return हो तो सिर्फ़ S/D।
- **दिन ख़त्म पर खुला S/D:** रात तक return नहीं हुआ → endTime "24:00" (1440वाँ मिनट — पूरे दिन का गणित सही, पहले 00:00→24:00 = 0 मिनट बनता था)।
- **Trip+B/D+S/D जोड़ = पूरा window:** एक ही continuous outage के तीनों हिस्सों का योग पहली trip (या 00:00) से आख़िरी ब्रेकर-वापस तक — बीच में न gap, न double-count (कैस्केड merge अब zero-gap full-day chain में भी सही 00:00 start चुनता है — rotation guard)।
- फीडर उपनाम: Gaipur/गाइपुर/गैपुर, उनवल/unval handwriting variants भी पहचाने।
- AI prompt (Gemini + Zen दोनों) में नियम 3a–3e + 29-09 की असली शीट के तीनों live examples सिखाए गए।
- Tests: `node scripts/test_t78_daystart.mjs` (29 checks)।

## Changelog — TIER75 (v1.3.19, 02-Oct-2026) — भागों में OCR + जल्दी upload

- चुने हुए घंटे (पूरे 24 या custom, जैसे 03–09) ≤ 6-6 घंटे के भागों में पढ़े जाते हैं: 24 → 01–06, 07–12, 13–18, 19–24; 03–09 → 03–06, 07–09। AI सिर्फ़ चुने घंटे पढ़ते हैं।
- पहला भाग पूरा होते ही वह grid में आता है, overlay हटता है और ERP upload बटन चालू हो जाते हैं; बाकी भाग पीछे चलते हैं (नीचे progress पट्टी)।
- हर भाग में 2 टुकड़े + cross-check = 4 AI calls (पहले 8) — कम quota, कम 429/503।
- एक भाग fail हो तो बाकी चलते रहते हैं; अंत में न पढ़े गए घंटे बताए जाते हैं।
- Tests: `node scripts/test_t75_parts.mjs`।

## Changelog — TIER74 (v1.3.18, 02-Oct-2026) — OCR HANG + NO-CROSS-CHECK FIX

- **904s+ अटकन ठीक:** हर AI-भाग पढ़ने की सख़्त सीमा 120s, पूरे scan की 300s (AbortController + Promise.race, native HTTP abort न माने तब भी)। पहले key×model chain (4×2×60s) + failover ladder मिलकर 30+ मिनट चल सकता था। सीमा पार होने पर जो पढ़ा गया वही merge होता है, बाकी भाग "नहीं पढ़ा" दिखते हैं।
- **"0 मैच · ~528 single" ठीक:** default (assign) mode में हर भाग को अब एक दूसरा AI भी साथ-साथ पढ़ता है (अलग image variant) → हर cell पर दो राय, असली ✅ मैच / ⚠ conflict। Race mode से आधे calls। `crossCheck:false` से पुराना व्यवहार।
- strip-scan पर भी समय-सीमा।
- नया test: `node scripts/test_t74_deadline.mjs`।
- ⚠ live Gemini/SAP पर test नहीं हुआ (sandbox में internet नहीं)। APK फिर से build करें: `npm install && npm run build && npx cap sync android`, फिर Android Studio/gradle।

## Changelog — TIER73 (v1.3.17, 02-Oct-2026) — AI SCAN-REPORT SURVIVAL (owner: "AI की OCR scan रिपोर्ट जनरेट नहीं होती")

- **जड़ 1 — तारीख़-बदलाव रिपोर्ट मिटाता था**: scan के तुरंत बाद आने वाला sheet-date modal ("शीट की तारीख़" चुनें) `dateIso` बदलता था → `[dateIso]` effect तुरंत `setOcrStats(null)` कर देता था — 🏁 per-AI रिपोर्ट operator तक पहुँचने से पहले ही मर जाती थी; साथ ही fresh grid पुराने saved-set से replace हो जाता था। अब `keepScanRef` guard: modal की तारीख़-बदलाव पर saved-set load नहीं, और कोई भी तारीख़-बदलाव रिपोर्ट नहीं मिटाता (report अपनी scan-tarikh का label लेकर जीती है)।
- **जड़ 2 — section-switch सब कुछ खो देता था**: `{tab === 'erp' && <ErpUpload/>}` — हर ☰ menu-switch पर component unmount → grid + report दोनों in-memory state खो जाते थे (grid तो Push के बिना कभी save ही नहीं होता था)। अब `erp_last_scan_snap` localStorage snapshot (grid + hours + 🏁 report, 12 घंटे TTL) — section बदलें या app बंद करें, वापस आइए: पिछला scan पूरा खड़ा मिलेगा।
- **जड़ 3 — रिपोर्ट card के सबसे नीचे दबी थी**: 🏁 ब्लॉक hints (🌡/🛠/🔤/⚡) के नीचे आता था — screenshot में ठीक वहीं कटता था। अब वह जाँच-रिपोर्ट card के सबसे ऊपर (chips के तुरंत बाद) है + scan की तारीख़ भी label में ("28-09-2026 की स्कैन की टाइमिंग — …")।
- **बोनस — strip-scan की honest वजह**: बारीक जाँच abstain करे तो अब ✗ line में वजह दिखती है ("केवल N भरोसेमंद blocks…"), चुपचाप "no grid" नहीं।
- Guards: `scripts/test_t73_report_survival.mjs` (15 checks)।

# Substation Daily & Monthly Energy Log

Offline-first PWA-style React app for logging daily energy meter readings at a 132/33 KV substation. Built with **React + Vite + Tailwind CSS**, storage on **IndexedDB (localforage)**, optional **Supabase** cloud mirror, and ready to wrap with **Capacitor** for an Android APK.

## Highlights

- **Offline first.** No backend required. Every reading is stored locally keyed by `DD-MM-YYYY`.
- **Strict date format.** DB keys, UI labels and printouts all use `DD-MM-YYYY` (e.g. `01-08-2026`).
- **Magic Auto-Fill.** When you save today's log, today's *current* readings become tomorrow's *previous* readings automatically. Switching to a date with no record also seeds previous values from the previous day.
- **Loss formulas wired exactly to your sheet.**
  - `Difference = Current − Previous` (clamped at 0)
  - `Total Units = Difference × MF`
  - `132 KV Bus Loss % = ((Σ 132 In − Σ 132 Out) / Σ 132 In) × 100`
  - `33 KV Bus Loss %  = ((Σ 33 In  − Σ 33 Out) / Σ 33 In) × 100`
  - `Station Loss %    = ((Station In − Station Out) / Station In) × 100`
  - All divisions are guarded against zero/missing denominators.
- **Monthly Report** with month/year selector, automatic 28/29/30/31-day handling, and the official monthly formula:
  `Monthly Difference = (Last day's Current) − (First day's Previous)`.
  A summation cross-check mode is also available.
- **Premium print layouts.** A4 landscape for daily, A4 portrait-style for monthly. App chrome is hidden during print; signature boxes for `हस्ताक्षर अवर अभियन्ता (JE)` and `हस्ताक्षर उपखण्ड अधिकारी (SDO)` are included.
- **Configurable feeder master.** Edit feeder names, MFs and bus buckets in Settings.
- **Backup / restore** to JSON, plus optional **Supabase cloud sync**.
- **Capacitor-ready.** `base: './'` is set so the built `dist/` works inside a WebView.
- **📱 SAP WebGUI bridge (TIER-60, 24-Sep-2026).** `https://dashboard.upptcl.org:8041/sap/bc/gui/sap/its/webgui` सबस्टेशन के mobile network से बिना VPN login होता है — इसलिए अब पूरा upload phone पर: `src/lib/sapWebgui.js` .txt बनाकर public `Documents/KauriramSAP` में रखती है और WebGUI खोलती है (same station ID, same “Measuring Point & Counter Reading” transaction)। operator सिर्फ login + file-select + `Text (TAB Delimited)` + Execute करता है — PC/WhatsApp hop खत्म। In-app browser (`@capgo/inappbrowser` — file-picker समर्थित) या Chrome दोनों चलते हैं; optional T-code deep-link (`?~transaction=…`) upload screen सीधे खोलता है। Guards: `scripts/test_sap_webgui.mjs` (10 checks).

## Changelog — TIER72 (v1.3.16, 02-Oct-2026) — SPEED + SESSION-CYCLE + TEMP-RECONCILE (owner 4-issue pack)

- **OCR गति (12–15 मिनट → ~एक भाग जितना)**: race mode के सारे chunks अब एक साथ चलते हैं (पहले sequential थे — 24-slot scan में 4 भाग एक के बाद एक); strip-scan की waves 5→8 blocks + हर strip अपनी Gemini key (429 कम, waves आधी)।
- **झूठा "नेटवरक धीमा" खत्म**: 40s पर बिना देखे network को दोष देने वाला संदेश हटा — अब सिर्फ़ बीते सेकंड दिखते हैं + असली वजह (AI servers का load) + 150s बाद समाधान (default DIVIDE mode तेज़)।
- **12+ घंटे लटका upload खत्म**: Android WebView background-freeze जिसमें promise कभी resolve नहीं होता — अब 15 मिनट की wall-clock सीमा (पार होते ही रोक + साफ़ संदेश), controller में wall-clock belt, और ⏹ रोकें बटन (अटके ही तुरंत दबाइए)।
- **SAP दूसरे-device login एरर का इलाज**: Auto-Upload अब (default) login → logout → दोबारा login → upload — पहला login पुराना session साफ़ करता है। Settings में toggle (🔄)।
- **तापमान सुधार (70° वाली शिकायत)**: 65° से ऊपर वाला तापमान अब गलत पढ़ा माना जाता है; oil/winding में से जो अच्छे से पढा जाए, दूसरा उसी से निकलता है — TF1 (63MVA): रात 2°/दिन 3°, TF2 (40MVA): रात 3°/दिन 4° अंतर, हर slot ±1 बदलता हुआ (हमेशा fix नहीं), तेल हमेशा ऊपर (owner ground-truth)। दो परतों में (merge + buildErpText) + Upload Report में 🌡 सूची।
- Range guard भी: oiltemp/windtemp की सीमा 15–65 (पहले 110/130 — 70° चुपचाप निकल जाता था)।

## Changelog — TIER71 (v1.3.15, 02-Oct-2026) — F4-UPLOADER + GREEN-DOT RESULT (v8 probe)

**आधार**: owner ने developer के v8 फ़ाइनल दस्तावेज़ भेजे (final report + v8 guidelines + working script + probe) — 1,336 measurement documents का सफल upload, **17 success / 0 errors**, ~224s। सारी v8 खोजें app में उतारी गईं।

- **★ F4 value-help method (PROVEN)**: T70 का browse-icon click **ग़लत निकला** — JS click उससे *system info menu* खुलता है, file dialog नहीं। अब driver पहले InputField focus → **F4 keydown (keyCode 115)** भेजती है → SAP खुद `input[type=file]` + `#webgui_filebrowser_*` बनाता है → वही DataTransfer inject → `#webgui_filebrowser_open` confirm। Browse icon सिर्फ़ fallback (F4 की 2 कोशिशों + 9s observation के बाद), फिर manual।
- **★ Loading-overlay false-positive fix**: `#ur-loading-box` ("Stop Application" ●●●) **हमेशा DOM में रहता है** (छुपा हुआ) — अब `getComputedStyle` + `offsetWidth` + opacity से असली visibility check। Overlay के दौरान कोई stale status "नतीजा" नहीं बन सकता।
- **★ PROCESSING heartbeat**: SAP का process 1-5 मिनट चलता है (1,336 records ≈ 224s) — अब हर 15s में लाइव progress ("⏳ SAP upload process कर रहा है (45s)…") autoLog में।
- **★ Green-dot result parse**: overlay जाने पर result screen की 🟢/🔴 lines parse होती हैं — कितनी readings बनीं, कौन-सी entries fail हुईं (error lines Upload Report में सीधे दिखती हैं), 🟢N/🔴N counters भी पकड़े जाते हैं।
- **Execute एक ही बार** (v8: double-press पहला Execute cancel कर देता है — F8 backup कभी नहीं); `Z:\temp\...` server-path verify; timeouts बढ़े — overall 12 मिनट, result 8 मिनट (5 मिनट बड़ी files पर tight था)।
- Guards: `scripts/test_t71_f4_upload.mjs` (13 checks — F4 dispatch, 9s window, inject→Z: path, loading gate, heartbeat, green/red parse, errs merge, controller flows) + T70 suite के 2 stale assertions नए व्यवहार पर। Full sweep 34/39 (5 pre-existing environmental)।

## Changelog — TIER70 (v1.3.14, 02-Oct-2026) — UPLOAD RELIABILITY PACK (developer probe)

**आधार**: दूसरे developer की Playwright probe (Oct-2026) — तीन दस्तावेज़ owner ने भेजे (summary + guidelines + working v6 script)। उनकी खोजें app के auto-upload में उतारी गईं।

- **★ असली T-Code पकड़ा गया — `ZPM_MEASPOINT_COUNT`** (`ZPM_UPLOAD` अमान्य है → SAP 500 "Invalid transaction code")। नया `SAP_UPLOAD_TCODE` constant (`sapWebgui.js`); driver हमेशा इसीसे navigate करती है; Settings का placeholder अब गलत नहीं सिखाता।
- **★ OkCode navigation (strategy 0)** — login के बाद `#ToolbarOkCode` field में T-Code भरकर Enter: menu tree render होने का इंतज़ार नहीं, header में मिलता है। 12s grace के बाद ही menu-dblclick fallback।
- **★ Menu dblclick मज़बूत** — innermost element match (developer: broad `.first()` parent container पकड़ता है, dblclick असर नहीं करता) + असली `dblclick` MouseEvent + 5 कोशिशें × 8s (पहले 3 × 5s — render होने से पहले खत्म)।
- **★ Browse-icon file-input creation** — developer probe: upload screen के initial load पर `<input type=file>` मौजूद नहीं होता, `span#ls-inputfieldhelpbutton` दबाने पर बनता है। Driver अब खुद browse icon दबाकर input बनाती है → पुराना DataTransfer inject रास्ता चलता है। 3 कोशिश बाद manual fallback।
- **★ Upload screen की पहचान text से** — "Select upload file" / "Program for Measuring Point" दिखे तो वही upload screen है (input का इंतज़ार नहीं)। 2.5s cache।
- **★ Multiple-logon popup auto-dismiss** — login के तुरंत बाद "Continue/Yes/OK" dialog आता है (developer probe) — न हटे तो पूरा flow अटकता था। हर 6s एक कोशिश।
- **★ Result में गिनती** — SAP screen पर "N records / measuring points…" मिले तो RESULT message में जुड़ती है — Upload Report में दिखती है।
- **★ 10s post-EXEC quiet** — stale status स्थिर होकर समय से पहले "नतीजा" नहीं बनता (developer: SAP को processing का समय चाहिए)।
- **Tests**: नया `scripts/test_t70_upload_reliability.mjs` (48 checks) + T61 suite के 2 assertions नए व्यवहार पर अपडेट + t68 version-pin T70 पर।

## Changelog — TIER69 (v1.3.13, 30-Sep-2026) — ZERO-WORD RULE + UPLOAD REPORT

**Owner directive 30-Sep-2026**: "R Y या B फिल्ड में कोई भी word जैसे B/D, S/D या TRIP लिखा हो तो वह जीरो लिखा जाए। हम इसे और परफेक्ट कैसे बनाएं कि अपलोड सही से हो और अपलोड होने के बाद लॉग्स भी दिखाए।"

- **★ ZERO-WORD RULE — चार परतों में** (`erpTemplate.js` / `erpOcr.js` / `erpStripScan.js` / `ErpUpload.jsx`):
  - **Prompt RULE 1b** (पूरे-sheet + दोनों strip prompts): "BREAKDOWN WORDS MEAN ZERO" — करंट (R|Y|B) cell में "B/D" (break-down), "S/D" (shut-down), "TRIP"/"TRIPPED", "BD", "SD", "NIL", "OFF", "ट्रिप" जैसा word = bay बंद था → 0 लिखो, word echo मत करो। सभी 11 करंट hints में भी नोट।
  - **OCR-level**: `extractErpGrid` करंट canonical keys के word values को 0 बनाता है (`isErpZeroWord` — curated word-list; digit-garbage जैसे "8D"/"TR1P" कभी नहीं, ताकि असली अंक चुपचाप 0 न हो जाए)। Temperature/voltage पर यह rule नहीं चलता — वहाँ अंक न मिले तो चेतावनी, silent 0 नहीं।
  - **Strip-scan**: `stripExtract` zero-words को markers रखता है + `enforceZeroRules` करंट-kind keys पर 0 — पुराने dash/ON नियम के साथ।
  - **Upload-level safety net**: `buildErpText` हर करंट P-key का word → फ़ाइल में `0` — मार्ग कुछ भी हो (नया OCR, पुराना saved set, हाथ से टाइप)। `sanitizeGridZeroWords` review-grid cells को `{v:'0', s:'fix', alt:word}` बनाता है — operator ⭕ से पुराना word वापस देख/ला सकता है (⭕ बटन अब 'fix' cells पर भी)।
- **★ UPLOAD REPORT — upload के बाद के लॉग्स**: हर upload मार्ग (Preview / Push / Auto-Upload / Manual WebGUI / Share / दोबारा-share) के बाद एक पूरा रिपोर्ट card — readings + समय-slots, per-slot filled counts (chips), कौन-से cells के word 0 बने (hour + equipment + word), कहाँ अंक नहीं मिले (⚠ चेतावनी list), परिणाम + timestamp। 📋 copy button — पूरी report WhatsApp text। Auto-Upload के step-log में भी pre-flight lines (file ready / word→0 count / warn count)।
- **★ Upload perfection**: Auto-Upload से पहले non-numeric survivor gate — जिन cells में अंक नहीं है (जैसे Load पर "TRIP") उनकी confirm सूची, नहीं तो SAP की वह line अटक सकती है; मना करने पर upload रुकता है और रिपोर्ट में "रोक दिया" दिखता है। जाँच-रिपोर्ट में 🔤 word→0 chip + नोट (OCR में बदले गए + grid में पड़े शेष)। Saved sets अब sanitized grid ही save करते हैं। सिर्फ़ अंक-वाली फ़ाइल की परती गारंटी: हर data row की reading column numeric (round-trip test)।
- versionCode 22 → 23 (v1.3.13)। नया guard: `scripts/test_t69_zero_words.mjs` (19 checks — word detector, prompt markers, OCR/strip/upload/grid चारों परतें, round-trip, clone+word interplay)।

## Changelog — TIER68 (v1.3.12, 27-Sep-2026) — SLOW-NETWORK RESCUE

**Owner report 27-Sep 11:17 — Daily Entry का OCR Photo पूरी तरह fail**: सभी 4 Gemini flash racers timed out (25/20/20/15s), दोनों pro fallback timed out (15s), Muse/MiMo पर native NullPointerException। जड़: उस सुबह phone का network बहुत slow था — 4 parallel image uploads एक ही पतली uplink पर 15-25s budgets में फिट ही नहीं हो सकते थे। Fixes (`src/lib/ocr.js`, `src/lib/remarksParser.js`):

- **★ Slow-network rescue wave**: जब चारों racers सिर्फ़ TIMEOUT से abstain हों (कोई API error नहीं — keys ठीक), एक SEQUENTIAL anchor read 75s budget पर अकेले पूरी pipe पर retry करता है (कोई upload contention नहीं)। Fast network को यह कभी नहीं दिखता; slow network को मरा हुआ scan नहीं, चलता हुआ scan मिलता है। Scorecard में orange `RESCUE` badge। Remarks race में भी वही rescue (remarks कभी throw नहीं करते — readings scan safe)।
- **nativeSanityRace का 10s false-hung fix**: core CapacitorHttp call अब अपने ही request-timeout + 5s headroom के sanity से जाँचा जाता है (पहले flat 10s था — slow request को गलती से "hung bridge" मार देता था और पूरा session WebView-fetch पर निकल जाता था)। Community-plugin path पर 10s बना है (missing-plugin protection)।
- **Bridge-broken verdict अब honest**: network-type reject (NullPointerException / connect reset / timeout) से bridge "broken" मार्क नहीं होता — सिर्फ़ hang या not-implemented पर। एक बुरे network moment पर पूरा session native transport से वंचित नहीं होता।
- **Zen transport पर honest Hindi message**: NPE = "network कनेक्शन टूट गया — signal/WiFi जाँचकर दोबारा try करें", "Failed to fetch" = "network से request पहुँच नहीं पाया" (पहले operator key गलत समझता था)।
- **All-fail error में network hint**: "अगर सब timed out / network दिख रहे हैं तो phone का network slow या कटा है — signal ठीक करके दोबारा try करें"।
- versionCode 21 → 22 (v1.3.12)। नया guard: `test_t68_slow_network_rescue.mjs`।

## Changelog — TIER67 (v1.3.11, 27-Sep-2026) — OWNER READINGS LOGIC

**तीन owner rules AI agents में** (`erpOcr.js`, `erpTemplate.js`, `erpStripScan.js`):

- **B-PHASE FIRST**: तीनों phase R/Y/B में सिर्फ़ B-phase की reading लो (operator की cutting/correction marks R/Y पर जाती हैं; तीनों phase में सेम value भरी जाती है)। B धुंधला हो → R → Y fallback। सभी 11 current hints + strip-scan voter में।
- **Oil↔Winding temperature अंतर bands**: 63MVA में अधिकतम 3°C, 40MVA में अधिकतम 5°C (symmetric, दोनों दिशा)।
- **मौसमी trend check (RULE 2b)**: मार्च–नवंबर में 3:00→7:00 तापमान गिरता है, 9:00→19:00 बढ़ता है — trend के खिलाफ 3°C+ चाल = 🌡 flag। दिसंबर–फरवरी check स्वतः बंद (ठंड में तापमान लगभग बराबर; ठंड के दिन winding थोड़ा ऊपर भी)। तारीख sheet से खुद पहचानता है।
- 19-09-26 की AI OCR sample से verify: 40MVA T2 के 6PM/9PM पर wind=33 vs oil=52 (Δ=−19°C) — यही गलतियाँ अब पकड़ी जाती हैं। Guard: `test_t67_owner_logic.mjs` (22 checks)।

## Changelog — TIER66 (v1.3.10, 26-Sep-2026) — MERGE

**दूसरे AI के modified source की पूरी audit के बाद merge** (T65 base + उनकी अच्छी additions, उनके किए हटाए features वापस):

- **उनका 1-TEMP-SURVIVOR fix लिया** (`erpOcr.js`): V33-leak strip होने के बाद सिर्फ़ 1 temp बची हो तो वही अपनी key में सही, दूसरी temp = survivor ± (इसी TF के valid घंटों का median delta, fallback 63MVA→2 / 40MVA→4)। Guard: `seen.size ≥ 2` पहले से लागू — अकेली असली V33 (=33) कभी इस branch में नहीं आती। 19-Sep scan के सारे leak slots अब deterministic resolve। Acid test (असली 19-Sep pattern पर): `test_t65_acid.mjs` 6/6।
- **उनके T65-webgui tests भी लिए**: `test_t65_webgui.mjs` 11 groups (force-fill + LOGON_BUTTON div + radios-before-inject order) — T66 पर green।
- **लेकिन जो 5 महत्वपूर्ण hardening उन्होंने हटाए थे, वे बरकरार**: `lsClick()` mouse-sequence (LS framework के "Press" buttons कई बार plain `.click()` पर चुप), login attempt-counter (wrong-password infinite loop + SAP account-lockout बचाव), form-submit fallback, fill पर `change` events, `UPLOAD_MODE` stage label।
- **Audit में मिला**: उनकी zip में test files पुराने T63-era से restore हुए थे — `test_tier55_fixes.mjs` उनके ही code पर 4/39 FAIL होता था (TIER64 position-rule assertions बनाम पुराने sub-header assertions)। T66 में सही (T64-semantics) tests हैं — 39/39 green।
- `sapWebguiAuto.js` driver में template-literal escaping (`\\s` → emitted `\s`) दोनों versions में सही पाया गया — कोई corruption नहीं था (byte-level hex से verify)।
- versionCode 19 → 20 (v1.3.10)। **सारे 21 runnable suites ALL GREEN** (79-group webgui-auto, 39 tier55, 16 temp-trio, 6 acid, 11 webgui, 25 orient, 68 erp-upload आदि)।

## Changelog — TIER65 (v1.3.9, 26-Sep-2026)

**SAP auto-upload — Puppeteer DOM dump पर आधारित असली fixes (T64 zip में ये डिलीवर ही नहीं हुए थे):**

- `fillLogin()` अब **force-fill** करता है — browser autocomplete/stale session की junk value हमेशा overwrite (पुराना `!u.value` guard चुपचाप fail करा रहा था)। `change` events भी dispatch।
- **"Log On" button सीधे `document.getElementById('LOGON_BUTTON')`** से — Puppeteer dump ने पक्का किया कि SAP logon पर `input[type=submit]` कभी नहीं होता, button एक `<div role="button">` है। LS framework के "Press" के लिए पूरा mouse-sequence (mousedown→mouseup→click = `lsClick`)।
- **Form-submit fallback** — button-click चुप रहे तो `loginForm.submit()` (XSRF token form में hidden, साथ चलता है) — मात्र एक बार, attempt-cap के अंदर।
- **Login attempt-counter** (sessionStorage, cap 3) — force-fill के साथ wrong-password infinite loop रोक; login सफल होते ही reset।
- **`ensureUploadMode()`** — upload screen पर "Measuring Point Reading" + "Background" radios label-text से ढूँढकर `role=radio` ancestor पर click (page-reload/session-reset से गलत mode में upload होना रोक) — injectFile से पहले हर बार।
- नया stage label `UPLOAD_MODE` (📋 report में दिखेगा)।
- टेस्ट: `test_sap_webgui_auto.mjs` 57→79 groups — real-logon-shape mock DOM (junk autocomplete force-overwrite, attempt cap, radio ancestor-walk)। Stale T63-era prompt assertions (test_tier55) TIER64 position-rule semantics के अनुसार अपडेट। **32/32 सूट्स ALL GREEN।**

## Quick start

```bash
cd substation-energy-log
npm install
npm run dev        # local dev
npm run build      # production build to /dist
npm run preview    # preview the production build
```

## AppSavy Login — Tier-2.3 → TIER39 (09-Sep-2026)

**🔐 Captcha Login (मुख्य तरीका — APK/web दोनों में):**
1. Supply Position → "AppSavy Login" card (Settings में pointer है)
2. userID (mobile no) + password vault से **भरे मिलते हैं** — पहली बार ही
   टाइप करना पड़ता है, वह भी Supabase vault में सुरक्षित (सारे devices sync)
3. आप सिर्फ **captcha की image पढ़कर टाइप करें** → Login करें
4. Login पूरा APP के अंदर होता है (portal के exact protocol का replica —
   Login.vanilla.js से decode) — **कोई browser नहीं, कोई plugin नहीं, कोई
   OTP/SMS नहीं।** Session (xcode token + cookies) vault में save → 🚀 पुश तैयार
5. Session expire (~30 मिनट) हो जाए → 🚀 दबाइए — modal में यही captcha card
   inline आ जाता है; login होते ही push **अपने आप** आगे बढ़ जाता है
   (Settings में भी वही card मिलेगा)
6. Captcha गलत टाइप हो गई → server का message + **नई captcha image अपने आप**
   आ जाती है (कुछ दोबारा भरना नहीं पड़ता)

**📲 OTP वाला native तरीका (विकल्प — Reg_Token के लिए):** mobile → OTP भेजें →
SMS code + password → Login → device registration + CHECK_APPASAVYLOGINREGISTRATIONA
→ Reg_Token (months-long)। SMS देर से आती हो तो ऊपर वाला captcha तरीका लें।

**पुराना browser वाला semi-auto flow (Tier-2.3):** अब ज़रूरत नहीं — वही
"AppSavy app वाला" काम in-app captcha card करता है बिना @capgo/inappbrowser
plugin के। (कोड fallback के लिए मौजूद है।)

**रोज़ का इस्तेमाल:** किसी भी event पर 🚀 बटन दबाएँ → review → Confirm & Send.
Restoration endTime होने पर 30–90s के human-like delay के बाद अपने आप जाती है।

**Technical notes (04-Sep-2026 fixes):**
- `@capgo/inappbrowser@6.15.0` — Capacitor 6 compatible (पुराना `@capacitor/inappbrowser@4.0.3` Cap 8 माँगता था → `npm install` fail होता था)
- `@capacitor/preferences@6.x` — उसी वजह से downgrade
- AES double-PKCS#7-padding bug fix — यही हर "Error in authentication" की जड़ थी; अब CryptoJS-verified vectors से regression-tested
- Business POSTs अब portal जैसे exact headers भेजते हैं: `version: 1`, `ROLEID`, `Cookie`, `X-XSRF-TOKEN` + captured key/iv से encryption
- Vault में अब `token`, `aesKey`, `aesIv`, `iuvLogin`, `roleId`, `cookies` सब capture होते हैं
- Supabase SQL Editor में `supabase/system-config.sql` एक बार चलाएँ (नए fields के लिए re-run safe है)

**दोबारा login कब करना होगा?** जब session expire हो (AppSavy portal
खुद session invalid कर दे) — तब 🚀 दबाने पर app बता देगा, Settings से
फिर से "Login & Capture Session" करें।

## Wrap into an Android APK (Capacitor)

```bash
npm run build
npx cap add android
npm run cap:assets     # generates Android mipmap icons from resources/icon.png
npx cap sync android
npx cap open android   # opens Android Studio — Build > Build APK(s)
```

The user-supplied app icon lives at `resources/icon.png` (and is also bundled
as the PWA icon + favicon in `public/icon.png`). The developer photo is at
`public/developer-pic.png` and appears in the header profile chip, the slide-in
drawer, and the footer. The original log sheet scan is at
`public/logsheet-reference.jpg` and is shown on the Settings tab.

## In-App Update Notifier (no Play Store) — v1.3.97 browser-download flow

Since this is an internal app for 5–6 users, updates are notified **from
within the app** and downloaded **via the system browser**.
`src/components/AutoUpdater.jsx` + `src/lib/updater.js` check a self-hosted
`version.json` on startup (and on every app resume), show a modal when a
newer version is published, and open the `apkUrl` in the browser
(`@capacitor/browser` Custom Tabs on native Android). The operator taps
the completed download and installs via the standard Android package
installer.

**★ v1.3.97 (15-Nov-2026):** `REQUEST_INSTALL_PACKAGES` has been **removed**
from the AndroidManifest and the app no longer downloads/installs the APK
itself. "An app that installs apps" is the classic riskware heuristic that
Play Protect has flagged since v1.3.91 (VirusTotal scanned the APK 0/68
clean; a Google appeal was filed 11-Nov-2026 — see
`PLAY_PROTECT_REVIEW_1.3.91.md`). Same package name + same `kauriram.keystore`
signing key, so the new APK still updates in place over older versions.

### Setup on your build machine

```bash
npm install @capacitor/app@^6.0.3 @capacitor/browser@^6.0.6 --legacy-peer-deps
npx cap sync android
```

No special manifest permission is required anymore — the browser (Chrome)
already has install rights, so Android's standard sideload flow applies.

**1. AndroidManifest.xml** — nothing to add. (Until v1.3.96 this flow needed
`REQUEST_INSTALL_PACKAGES` above the `<application>` tag; v1.3.97 removed it —
Play Protect's "harmful app" riskware heuristic reacts to self-installing apps.)

Read/write external storage permissions are **not** needed for this flow (the
APK is written to the app's own cache dir and shared via a content URI), but
they are harmless if already present:

```xml
<!-- optional, Android ≤12 legacy devices only -->
<uses-permission android:name="android.permission.READ_EXTERNAL_STORAGE" android:maxSdkVersion="32" />
```

**2. `android/variables.gradle`** — nothing extra needed for the update flow
(the old `androidxDocumentFileVersion` note applied to the file-opener plugin,
which v1.3.97 no longer uses).

**3. Supabase Storage bucket** — create a **public** bucket named `updates`
(Storage → New bucket → Public). Upload:

- `version.json` — see [`supabase/version.json.example`](./supabase/version.json.example):

  ```json
  {
    "latestVersion": "1.2.0",
    "apkUrl": "https://<your-supabase-project>.supabase.co/storage/v1/object/public/updates/app-release.apk",
    "releaseNotes": "Bug fixes and speed improvements",
    "force": false
  }
  ```

- `app-release.apk` — your built APK.

`force: true` makes the modal non-dismissible (mandatory update);
`force: false` shows a "Later" button. The manifest URL defaults to the
bucket above and can be overridden with `VITE_UPDATE_MANIFEST_URL` in `.env`.

### Publishing a new release

1. Bump `versionName` in `android/app/build.gradle` (e.g. `"1.1.0"` → `"1.2.0"`) —
   `@capacitor/app` reads this as the installed version.
2. Build the APK as usual and upload it to the bucket as `app-release.apk`
   (overwrite).
3. Update `version.json` (`latestVersion`, `releaseNotes`, `force`) — the next
   time the operators open the app, the update modal appears.

### Update flow on the device (v1.3.97)

```
startup / resume → fetch version.json → newer than installed?
   → modal "New Update Available (vX.Y.Z)" + release notes
   → "ब्राउज़र में डाउनलोड करें" → APK downloads in the system browser
   → operator taps the completed download (notification / Downloads)
   → Android package installer ("Install" / "Update")
```

If Android blocks the install, the modal's help section points at the
**browser's** "Install unknown apps" grant (Settings → Apps → Chrome →
Install unknown apps — usually already allowed). Everything degrades
silently — the app works normally when the manifest is unreachable.

### अगर install fail हो — "App not installed" / Install failed (पुराने phones, जैसे Android 11)

**Symptom (05-Sep-2026 device report):** नया APK Android 11 phone पर install
नहीं होता, जबकि Android 16 पर थोड़ी देर बाद ठीक install हो जाता है। नए phone पर
समय लगना **normal** है — Android पूरे APK को verify + compile करता है; यह bug
नहीं है। कारण, संभावना-क्रम में:

1. **Signature mismatch — सबसे आम कारण.** जिस phone पर install fail हो रहा है
   उस पर पहले से पुराना version installed है जो **दूसरे keystore** से sign हुआ
   था। नया build नए/दूसरे computer पर बना है — debug keystore (`~/.android/debug.keystore`)
   हर machine का अपना होता है; या पहले वाला install release-build था और नया debug
   (या उलटा)। नए phone पर कोई पुराना version नहीं था, इसलिए वहाँ conflict नहीं हुआ।
   Android इसे generic **"App not installed"** दिखाता है।

   **इलाज (data बचाकर) — उस phone पर:**
   1. App खोलें → **Settings tab → Backup & Restore → ⬇ Export JSON**
      (backup फ़ाइल कहीं सुरक्षित रखें — uninstall सारा local data मिटा देता है)
   2. पुराना app **uninstall** करें
   3. नया APK install करें
   4. **Settings → Backup & Restore → ⬆ Import JSON** से सारा data वापस लाएँ

   **Permanent fix — हर build same keystore से (build machine पर एक बार):**

   ```bash
   keytool -genkey -v -keystore kauriram.keystore -alias kauriram \
     -keyalg RSA -keysize 2048 -validity 10000
   ```

   ```gradle
   // android/app/build.gradle → android { } के अंदर
   signingConfigs {
     kauriram {
       storeFile file("../../kauriram.keystore") // android/app/ से relative path
       storePassword "KauriramEnergy2026"
       keyAlias "kauriram"
       keyPassword "KauriramEnergy2026"
     }
   }
   buildTypes {
     debug   { signingConfig signingConfigs.kauriram }
     release { signingConfig signingConfigs.kauriram /* + minify… जो पहले से है */ }
   }
   ```

   **Keystore credentials (backup — कहीं और भी लिखकर रखें):**
   - फ़ाइल: `kauriram.keystore` · alias: `kauriram`
   - store/key password: `KauriramEnergy2026` (दोनों एक ही)
   - वैधता: 10000 दिन (~2054 तक) · RSA 2048
   - SHA-256 fingerprint ख़ुद निकालकर यहीँ लिख लें:
     `keytool -list -v -keystore kauriram.keystore | grep SHA256`
     (पहले दो bytes `C2:3D…` से शुरू होते हैं — पूरी line build वाली machine
     पर देखकर match करें)

   **Backup रखने का तरीका:** `kauriram.keystore` + ये credentials दो जगह सुरक्षित
   करें (जैसे email draft ख़ुद को + print)। यह file खो जाए तो कभी उसी signature
   का APK दोबारा नहीं बन सकता — हर phone पर uninstall→install→Import JSON करना
   पड़ेगा। जिस machine पर भी build करें, यही file copy करके use करें। फिर कभी
   यह problem नहीं आएगी।

2. **"Install unknown apps" permission.** v1.3.97 से ऐप खुद install नहीं करती —
   APK ब्राउज़र से डाउनलोड होता है, इसलिए उस **ब्राउज़र** (जैसे Chrome) को अनुमति
   चाहिए: Settings → Apps → Chrome → **Install unknown apps → Allow from this
   source ON** → फिर से Install। (USB/ADB या file-manager से करते समय वह source
   app की अनुमति चाहिए।) `REQUEST_INSTALL_PACKAGES` v1.3.97 में AndroidManifest से
   हटा दिया गया है — वापस न जोड़ें।

3. **Storage कम.** Install के लिए APK size का 2-3 गुना free space चाहिए —
   कम-से-कम ~300 MB खाली रखें।

4. **APK transfer corrupt.** Phone पर पहुँची फ़ाइल का size build वाली फ़ाइल से
   match करें — नहीं तो दोबारा भेजें (ZIP/Share-It compress कभी-कभी APK ख़राब
   कर देते हैं)।

5. **`npx cap add android` दोबारा चलाया हो.** Fresh `android/` folder पर पुराने
   manual changes वापस जोड़ना ज़रूरी है — वरना update/signing flow टूट जाता है:
   (a) `build.gradle` में `signingConfigs.kauriram` (same `kauriram.keystore`),
   (b) `versionName`/`versionCode` bump,
   (c) `AndroidManifest` में सिर्फ camera/media permissions —
   `REQUEST_INSTALL_PACKAGES` अब नहीं चाहिए (v1.3.97)।

6. **`minSdkVersion` चेक करें.** `android/variables.gradle` में `minSdkVersion`
   22 (Capacitor-6 default; 23 भी ठीक) होना चाहिए। अगर गलती से 31+ हो गया है तो
   Android 11 (API 30) install ही मना कर देता है — जबकि Android 16 पर चलेगा।

**Exact error देखने का तरीका (build machine से):** phone USB से जोड़कर —
`adb logcat -d | grep -iE "install|PackageManager" | tail -40`।
`INSTALL_FAILED_UPDATE_INCOMPATIBLE` = cause 1 · `INSTALL_FAILED_OLDER_SDK` =
cause 6 · `INSTALL_FAILED_NO_MATCHING_ABIS` = बहुत पुराना 32-bit phone।
Android Studio के Run से install कर रहे थे तो exact `INSTALL_FAILED_…` line
Run window की console में दिखती है।

**App के अंदर मदद:** नए builds में update-modal में हमेशा एक collapsible
**"Install नहीं हो रहा? — मदद"** section है — ऊपर की पूरी checklist operator
खुद follow कर सकता है (package installer result app को कभी नहीं मिलता, इसलिए
यह guidance modal में permanently available है)।

## अगर OCR scan 3-4 मिनट से ज़्यादा लटका रहे — Native HTTP bridge मरा हो (NPE)

**Symptom (07-Sep-2026 device report):** "OCR Camera लगातार चल रहा है, readings
extract नहीं कर रहा 3-4 मिनट से।" फोटो लेने के बाद loading ही घूमती रहती है,
कोई AI agent जवाब नहीं देता।

**Root cause:** APK बिना `@capacitor-community/http` native plugin के build हुआ
था (plugin install था पर `npx cap sync android` नहीं चला था, या fresh
`android/` folder पर plugin नहीं उतरा)। ऐसे APK में app का हर `Http.post`
(Gemini/MiMo API call) native bridge पर **हमेशा के लिए hang** हो जाता है —
कोई error नहीं, कोई timeout नहीं। चार racers × अपने-अपने timeout ladder =
3-4 मिनट बिना किसी reading के बिल्कुल ख़ाली निकल जाते हैं। Web build में यह
problem कभी नहीं होती (browser fetch का अपना timeout होता है) — इसलिए यह bug
सिर्फ़ APK पर दिखता है।

**निदान (10 सेकंड में — नए builds में):** Settings tab → नीचे
**🧪 Bridge Test चलाएँ** button। Probe report बता देगा:
- `✓ native Http plugin जवाब दे रहा है` → bridge ठीक है, देर AI/नेटवर्क की है
  (network check करें, 40s+ पर screen पर ख़ुद hint आ जाता है — Bridge Test की
  तरफ़ इशारा करता है)
- `✕ ...NPE / plugin missing` → यही मामला है — नीचे का fix करें

**Fix (data-safe — कोई uninstall/backup नहीं चाहिए):** बस APK दोबारा build
करें plugin के साथ:

```bash
npm install @capacitor-community/http   # पहले से installed है तो skip
npx cap sync android                    # plugin को android/ में उतारता है
# फिर वही release build: ./gradlew assembleRelease (या Studio से)
```

`android/app/capacitor.build.gradle` में
`project(':capacitor-community/http')` line दिखनी चाहिए — इसके बिना build
ही ग़लत है। सारा data (readings/remarks) phone के अंदर localforage में
सुरक्षित रहता है — नया APK same signature से **direct install-over** हो
जाता है, कुछ भी मिटता नहीं। (अगर signature अलग हो तो पहले ऊपर वाला
Export/Import तरीका अपनाएँ।)

**बचाव (कोड-साइड):** `src/lib/httpBridge.js` हर native Http call को 10
सेकंड की sanity-race में डालता है — hang का पता तुरंत चलता है, bridge
"broken" mark होता है और सारे आगे के calls सीधे web fetch पर गिर जाते हैं।
यानी plugin missing हो भी तो scan 3-4 मिनट नहीं जलाता।

**★ TIER38 (08-Sep-2026) — AppSavy के सारे requests का जड़-इलाज:**
`src/lib/appsavyHttp.js` अब shared **transport ladder** है —
(1) **`CapacitorHttp` (`@capacitor/core` का built-in)** — यह Capacitor 6
runtime के Android bridge के अंदर बना आता है, किसी plugin sync की
ज़रूरत नहीं, हर APK में हमेशा मौजूद; native OkHttp → CORS लागू नहीं,
(2) `@capacitor-community/http` (पुराने APKs, 10s sanity-race के साथ),
(3) web `fetch` (web preview / Node)। यही उस "✗ त्रुटि: Failed to fetch"
की असली जड़ थी — पुराना transport सिर्फ community plugin उपयोग करता था,
जो plugin sync न होने पर चुपचाप अपनी web-implementation (plain fetch)
चला देता था → WebView से appsavy.com का fetch CORS-blocked → login/push
सब fail। अब OTP login, push, native login, captcha login — चारों एक ही
ladder से चलते हैं।

**★ TIER39 (09-Sep-2026) — APK-only बग-क्लास का इलाज + निदान:**
TIER38 के ladder में तीन ऐसे बग मिले जो Node/web test में कभी नहीं
दिखते थे (इसीलिए "APK में काम नहीं कर रहा" बना रह गया) —
1. **Captcha image गार्बेज** — native `CapacitorHttp` `arraybuffer`
   का data **base64 STRING** लौटाता है (Android:
   `HttpRequestHandler.readStreamAsBase64`; अंत में `\n` तक)।
   `new Uint8Array(base64String)` से image कचरा बन जाती थी।
   Fix: ladder अब native base64 को असली bytes में decode करता है
   (`toArrayBufferData`) — हर rung का contract एक।
2. **Header case अधूरा** — native headers as-sent आते हैं (`Set-Cookie`,
   `Content-Type`), fetch lowercase — अब हर rung से lowercase ही।
3. **"Failed to fetch" मुखौटा** — native असली network-error दे तो भी
   आख़िरी fetch-rung का CORS TypeError उसे ढक देता था। अब device पर
   असली error सामने आता है (`pickTransportError`)।
4. **निदान एक tap में** — Settings → AppSavy → **🧪 Transport Test**:
   login-page + captcha image असली ladder से माँगकर बताता है request
   किस रास्ते गई (`via: capacitor-http` = build ठीक; `via: fetch` +
   Failed to fetch = **पुराना APK — नया build लें**)। 🚀 modal के error-box
   में भी `transport:` line आती है।

**"Failed to fetch" दिखे तो क्रम से यह करें:** (1) Settings → 🧪
Transport Test चलाएँ — via: capacitor-http आता है तो transport ठीक है
(दिखने वाली error असली network की होगी); (2) via: fetch आए तो APK पुराने
build का है — नये zip से दोबारा build करें (install-over से, data सुरक्षित);
(3) Transport Test पूरा fail हो तो internet/DNS जाँचें।

**★ TIER40 (13-Sep-2026) — नया रजिस्टर रो: 33/0.4 KV Station T/F (MF=0.001):**
मालिक ने फोटो भेजी — डेली एनर्जी रजिस्टर में **गोयल एडेबल के बाद** एक नई
पंक्ति जुड़ी है: **33/0.4 KV Station T/F, MF = 0.001** (स्टेशन का अपना
auxiliary ट्रांसफार्मर — 33 KV बस से बिजली लेकर 0.4 KV पर स्टेशन-लोड
देता है; रो English में लिखी है, पहली रीडिंग जोड़ी 6854 → 7365)।
जोड़ा गया:
1. **`src/config/feeders.js`** — `f_33_station_tf` रो (export, MF 0.001,
   BUS33_OUT बकेट) — Daily Energy, Monthly Energy, print, WhatsApp
   export और loss गणित (33 KV Bus Out [D], Station Export) सब इसी
   config से अपने-आप चलते हैं। क्रम रजिस्टर जैसा: गोयल एडेबल के तुरंत बाद।
2. **पुराने installs का migration** (`db.js`) — `2026-09-13-station-tf-
   feeder-added`: saved feeder config में रो जुड़ती है + हर stored day
   record में रो-स्लॉट (blank, MF 0.001) seed होता है। बिना reset के।
3. **चारों रास्ते self-heal** — cloud pull (sync.js), backup import,
   `getFeeders()` read-time — कोई भी पुराना config आए, रो अपने-आप लौटती
   है। Cloud mirror से पुराना config उतरे तब भी।
4. **OCR** — प्रॉम्प्ट में अब हर रो का हिंदी + English दोनों नाम ("नाम /
   English") दिखता है, ताकि English में लिखी रजिस्टर-पंक्ति (Station T/F)
   मॉडल से सटीक मेल खाए; MF=0.001 unique tie-breaker है।
   (प्रॉम्प्ट बजट 2700→4000, Zen 3600→4500 — अब भी verbose-regression
   से बहुत नीचे।)
5. **रीडिंग एंट्री** — रो जन्म से blank है; ऑपरेटर/OCR वही भरेगा
   (13-Sep के लिए: पूर्व 6854, वर्तमान 7365 — खपत 511 × 0.001 =
   0.511 यूनिट)। पिछले दिन की current रीडिंग अगले दिन auto-fill होती
   है, बाक़ी सब रो की तरह।
गार्ड: `scripts/test_station_tf_feeder.mjs` (66 checks — कॉन्फ़िग,
ensure-logic, migration, normalise, loss गणित, OCR प्रॉम्प्ट, चारों
wiring source-pins)। पूरा ऑडिट 25/25 सूट्स हरे।

## Fixed: "daily tripping isn't getting saved" (01-Sep-2026)

Three root causes, all fixed and regression-tested (`scripts/test_tripping_pipeline.mjs`):

1. **Auto-save date-switch race** (`SupplyPosition.jsx`) — the 800 ms debounced
   save read the *currently loaded* record at fire time. Entering tripping
   counts and switching the date (or leaving the page) before the debounce
   expired saved the **wrong day's** record and silently dropped the edits.
   A pending save is now flushed **immediately** whenever the date changes or
   the page unmounts, `loadDay` discards superseded async responses, and the
   timer itself carries a date guard.
2. **Startup push gap** (`sync.js` / `App.jsx`) — Supply Position + Tripping
   records were only pushed to the cloud on the `online` *event*, which never
   fires on a device that is already online at launch. Anything entered while
   offline stayed local-only and looked "not saved" after a reinstall or on
   the other devices. `autoPushSupplyTripping()` now mirrors both stores on
   **every** startup.
3. **Timestamp skew** (`tripping.js` / `supplyDb.js`) — cloud rows were always
   a few ms "newer" than local copies (push stamped `new Date()`, local kept
   `savedAt`), so every startup re-pulled identical data and re-ran the
   aggregation. Pushes now use the record's `savedAt` so equal means
   "already in sync".


## Optional cloud sync (Supabase)

1. Create a Supabase project.
2. Open the Supabase SQL editor and run [`supabase/schema.sql`](./supabase/schema.sql) once.
3. Copy `.env.example` to `.env` and fill in your `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`. (Defaults are already wired in `src/lib/supabase.js` if you'd rather not use env vars.)
4. Use **Settings → Cloud Sync → Push all to cloud / Pull from cloud**.

Until the tables exist, sync calls degrade silently — the app keeps working offline.

## OCR photo input (Camera & Gallery)

On the Android app, the `📷 OCR Photo` button opens an **in-app action
sheet with two explicit entry points**, each backed by the
[`@capacitor/camera`](https://capacitorjs.com/docs/apis/camera) plugin:

| Entry | Plugin source | What opens on the device |
|-------|---------------|--------------------------|
| 📷 **Camera — नई फोटो लें** | `CameraSource.Camera` | the rear camera (`ACTION_IMAGE_CAPTURE`) |
| 🖼️ **Gallery — हाल की फोटो चुनें** | `CameraSource.Photos` | the Android **Photo Picker** — a recent-photos grid, *not* the generic file manager |

This is why the plain `<input type="file">` is never used on the native
path: under Capacitor's WebView, a file input can only open either the
camera directly (with `capture`) or the system file manager (without
`capture`) — neither shows recent photos with a camera option.

The chosen image is downsampled to ≤2048 px, normalised to **portrait**
(see below), then routed through the crop modal +
`resizeImageToBase64(1024)` + OCR pipeline.

On the web / PWA the button falls back to the browser's standard file
picker (mobile Chrome and Safari already offer both camera and gallery).
If the plugin is unavailable on the device (APK built without
`npm run cap:sync`), the native path also degrades to the file input
with a toast explaining the rebuild, instead of dead-ending.

### Portrait-first photos for better AI reading

The log sheet is a portrait document, so photos are normalised before
OCR (`normalizeOrientationForOcr` in `src/lib/ocr.js`):

1. EXIF orientation is applied (the browser decodes the upright size).
2. **Landscape photos are auto-rotated 90° to portrait** — a sideways
   sheet reads terribly with every vision model.
3. The crop modal's **↻ Rotate 90°** button lets you fix the direction
   (two taps fix an upside-down photo) before the photo is sent.
4. Portrait photos pass through untouched; the resize step re-encodes
   through a canvas anyway, so every provider receives identical
   EXIF-free upright pixels.

The OCR prompt also tells the models to mentally upright a rotated page
before reading.

### Two separate OCR cameras (04-Sep-2026)

The app has **two purpose-built OCR cameras** so the AI never confuses
the two log sections:

| Camera | Where | Reads | Prompt |
|--------|-------|-------|--------|
| 📷 **OCR Photo** | Daily Entry | meter register numbers (prev/curr) | readings-only — one 4-way race, opens fast |
| 📷 **OCR Trip/B-D/S-D** | Supply Position | टिप्पणी/remarks fault events (trip O/C·E/F·O/C+E/F, B/D, S/D, roasting, cap-bank) | remarks-only, dedicated-camera context line |

The Supply Position camera parses the confirmed events straight into
the O/C · E/F · O/C+E/F · Major Downtime boxes (same opt-in confirm
modal), and a date flip mid-scan defers the events to the scanned day.
The Daily Entry scan no longer runs the remarks race at all — it comes
back noticeably faster.

Both races spread the 3 bundled Gemini API keys round-robin across
their 4 racers (`getRaceKeyPool` in `src/lib/ocr.js`) — token load is
shared, no single key is hammered, and every racer still rotates onto
the full key chain on a quota hit.

Both cameras share the SAME sequential fallback chain behind the
Tier-1 race (owner spec, 05-Sep-2026). Engaged only when the race
fails or returns invalid JSON:

| Tier | Reader | Cap | Notes |
|------|--------|-----|-------|
| 1 | 4 Gemini flash racers (3.8 anchor ∥ 3.7 ∥ 3.6 ∥ 3.5-lite) | 25/20/20/15s | per-row majority vote, 3-key spread |
| 2 | `gemini-3.1-pro` | strict 15s | 8192-token budget — thinking tokens can't truncate the JSON |
| 3 | Muse Spark 1.2 (OpenCode Zen) | 25s | last resort — only if the Google APIs fail completely; never a parallel racer (`MUSE_SPARK_IN_OCR_FLOW = true`) |
| 4 | MiMo 2.5 | 60-90s | absolute final emergency — slow beats no answer |

Prompts stay strictly per-camera — never mixed: the readings prompt
for Daily Entry, the remarks prompt for Supply Position. Each prompt
tells the model exactly which logsheet section it is looking at, so
the AI never confuses the two cameras.

### Major Downtime taxonomy: S/D · B/D+S/D · Roasting (05-Sep-2026)

Every feeder's Major Downtime toggle in Supply Position lists
**S/D · B/D+S/D · Roasting** (owner logic, reference photo 2.jpg):

- **S/D** — a shutdown can be taken on ANY running feeder
  (maintenance, CT/PT work, meter clearing…), so plain S/D is the
  primary, most common class.
- **B/D+S/D** — a feeder flagged B/D can NOT be tried before an
  S/D, proper patrolling and rectifying the fault, so a breakdown
  always completes via an S/D → `bd` events map to the combined
  class (`bdsd`); a bare "B/D" toggle no longer exists.
- **Roasting** — unchanged.

`normalizeBdType` in `src/lib/supplyDb.js` is the single source of
truth: legacy records saved with `bdType: 'bd'` normalize to
`'bdsd'` on read, and the default pre-selection is `'sd'`. The
remarks OCR patch follows the same mapping (`bd` → `bdsd`,
`sd` → `sd`, `roasting` → `roasting`; mixed-day priority
`bd > sd > roasting`).

### "(T)" = Transmission / Trans End (05-Sep-2026)

Operators suffix a JE's name with **(T)** when the event was handled
by the transmission side — e.g. *"AT-13:20 33KV Goyal Edibles Feeder
S/D taken by JE Amrendar Kr. Yadav (T)"*. The remarks prompt teaches
the models this grammar: (T) = TRANSMISSION side, the event refers
to the **Trans End**, and the verbatim "(T)" is preserved inside the
remark quote.

### Crop modal: whole photo always visible + photo retention

The crop screen fits the photo to **both** the available width and
height, so the ENTIRE sheet is on screen — the top edge is always
reachable by the selection handles (previously a tall portrait sheet
overflowed the modal and its top was physically uncroppable). Closing
the crop modal (**✕ बंद करें (फोटो सेव रहेगी)**) **keeps the captured
photo** — a strip below the toolbar offers *Crop करें* (reopen), *पूरी
फोटो → OCR* (send uncropped), or 🗑 discard. No re-shooting just
because you closed the crop screen.


### Bypassing the discontinued बाँसगाँव फीडर I register row

The physical register still prints a struck-out row *33 के०वी० बाँसगाँव
फीडर I* (no MF, no readings — the feeder is discontinued). The app
neither shows that row anywhere (daily entry, monthly report,
printouts, loss totals) nor lets the OCR fill it: the row was removed
from the feeder master, and the prompt explicitly commands the models
to **BYPASS** the struck-out register row and never map its digits to
the two live Bansgaon rows (तहसील MF=2, ग्रामीण MF=2).

### Barhua MF fix + one-time data migration (31-Aug-2026)

132 KV Barhua Kauriram's import/export MF is **480**. Older app builds
shipped a legacy default of **1**, so existing installs (and the cloud
mirror) can still carry the stale value — which made printouts show
MF 1 *and* computed units 480× too small. On boot,
`runConfigMigrations()` (in `src/lib/db.js`, tracked in the meta store
so it runs exactly once) now:

- removes the discontinued बाँसगाँव फीडर I from the saved feeder config
  and from **every stored day record**, and
- replaces the stale Barhua MF=1 with 480 (only the exact stale value —
  deliberate per-record MF overrides, e.g. after a meter change, are
  respected).

Cloud pulls (`pullAll`), backup restores (`importBackup`) and the
`normalise()` read path apply the same sanitisation, so old cloud/backup
data can never resurrect the bad rows.

**First build after adding the plugin** — the dependency ships in
`package.json`, so the normal `npm run cap:sync` (= `vite build && npx
cap sync android`) pulls the plugin's Android module into the native
project automatically. No Gradle changes are required. Run
`npm install` once on the build machine so `@capacitor/camera` lands in
`node_modules` before `cap:sync`.

**Optional Android manifest** (only needed if you target Android ≤12 or
notice gallery picks returning empty on some OEM ROMs; Android 13+ uses
the system Photo Picker and needs no permission) — add to
`android/app/src/main/AndroidManifest.xml`:

```xml
<uses-permission android:name="android.permission.READ_MEDIA_IMAGES" />
<uses-permission android:name="android.permission.READ_EXTERNAL_STORAGE" android:maxSdkVersion="32" />
```

Taking a photo via `ACTION_IMAGE_CAPTURE` does not require the
`CAMERA` permission (the system camera app already has it), so no
runtime permission prompt appears for the camera path.

## File map

```
substation-energy-log/
├── capacitor.config.json
├── index.html
├── package.json
├── postcss.config.js
├── tailwind.config.js
├── vite.config.js
├── .env.example
├── supabase/
│   ├── schema.sql
│   └── version.json.example      # copy into the public 'updates' Storage bucket
└── src/
    ├── main.jsx
    ├── App.jsx
    ├── index.css                 # Tailwind + @media print stylesheet
    ├── config/
    │   └── feeders.js            # Feeder master config (mirrors your log sheet)
    ├── lib/
    │   ├── dateUtils.js          # DD-MM-YYYY everywhere
    │   ├── db.js                 # IndexedDB layer + magic auto-fill
    │   ├── calc.js               # Loss formulas (daily + monthly)
    │   ├── supabase.js           # Optional Supabase client
    │   ├── updater.js            # Auto-updater logic (version compare, manifest, APK download)
    │   └── sync.js               # Offline-first push/pull
    └── components/
        ├── Header.jsx
        ├── Footer.jsx            # "Developed by Sandeep Kumar (ERP Code: 17400793)"
        ├── AutoUpdater.jsx        # In-App APK auto-update modal (no Play Store)
        ├── DailyEntry.jsx         # readings-only OCR camera + crop modal
        ├── ImageCropModal.jsx     # crop screen (whole photo visible, photo retained on close)
        ├── RemarksEventsPanel.jsx # ⚡ parsed trip/bd/sd event rows (shared by the Supply Position OCR modal)
        ├── SupplyPosition.jsx     # dedicated 📷 OCR Trip/B-D/S-D camera + remarks confirm modal
        ├── MonthlyReport.jsx
        ├── Settings.jsx           # Station, feeder master, backup, cloud sync
        ├── PrintDaily.jsx         # A4 landscape printout
        └── PrintMonthly.jsx       # A4 portrait printout
```

## Footer

Developed by **Sandeep Kumar** · ERP Code: **17400793**
