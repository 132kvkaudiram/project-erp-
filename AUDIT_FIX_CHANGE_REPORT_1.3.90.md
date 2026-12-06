# Audit सुधार — v1.3.90, production follow-up v1.3.91

11 नवम्बर 2026। v1.3.89 प्रकाशित source आधार है। उसकी theme और export-quality सुरक्षित रखकर पुष्ट समस्याएँ ठीक की गई हैं। मूल audit की सभी 96 बातें सही नहीं मानी गईं; स्वतंत्र निष्कर्ष DEEP_AUDIT_VERIFICATION_2026-11-11.md और योजना IMPLEMENTATION_PLAN_1.3.90.md में हैं।

## लागू सुधार

| समस्या | किया गया बदलाव | मुख्य files |
|---|---|---|
| ERP तापमान guard गलत keys देखता था | P24/P25/P26/P27 और canonical keys दोनों पहचाने। वैध observed/manual/approved values सुरक्षित। गलत/खाली counterpart को केवल वास्तविक वैध साथी से station-rule estimate, TXT में स्रोत/अंतर। दोनों गलत हों तो review। | erpTemplate.js |
| TXT share/WebGUI open को uploaded मानना | केवल SAP-confirmed result/count पर नया receipt। पुराने ambiguous markers सुरक्षित review में; automatic resend नहीं। Invalid/zero-row input रुकता है। | erpUploadReceipts.js, ErpUpload.jsx, sapWebguiAuto.js |
| सितंबर report October/31 days होती थी | Screen, print, PDF/JPG, filename और coverage में एक period: 01 September to 01 October = September, 30 days। Leap/year boundaries जाँचीं। | dateUtils.js, MonthlyReport.jsx, PrintMonthly.jsx, pdf.js |
| हिंदी PDF remarks बिगड़ना | Hindi text को browser Devanagari shaping से 360 DPI पर render किया। Latin/numeric text vector रहती है। | pdfUnicodeText.js, pdf.js |
| Export failure छिपना/long report कटना | Native share cancellation/error स्पष्ट; fake WebView-download success नहीं। Tripping long-content pagination, repeated column headers, सामान्य report एक A4। | reportShareErrors.js, pdf.js, pdfToJpg.js, report components |
| Single AppSavy push में recovery gap | Single और bulk दोनों existing durable batch journal से; stage/linked Outage ID सुरक्षित, uncertain reply पर पहले lookup। Same-device Create gap ≥5s, Restoration अपने Create से ≥30s। Multiple matches पर review। | appsavyPush.js, appsavyBulkQueue.js; existing batch engine |
| Pending restoration fallback छूटती थी | Preferences/localStorage merge, revisioned envelopes, deletion-safe read, ID dedup/link-upgrade, serialized saves, both writes fail तो error। | appsavyPendingStore.js |
| पुराना phone नए cloud data पर लिख सकता था | Persistent baseline, field-wise 3-way merge, timestamp-conditional UPDATE। Same-field conflicts में दोनों copies Settings → डेटा मिलान; चयन से पहले दोनों revisions फिर check। | cloudRecordSync.js, CloudConflictsPanel.jsx, sync.js, supplyDb.js, tripping.js, db.js |
| Backup/local save/sample जोखिम | पुराने dated backup से नई edit नहीं मिटती; local-save error अलग; single-flight sync; production auto-demo/button हटे, samples cloud से बाहर। | backupMerge.js, db.js, remarksEventsStore.js, DailyEntry.jsx, App.jsx, sampleData.js |
| OCR settings बनाम actual policy | अधिकृत Gemini 3.8 और overload बचाने की sequential queue के अनुरूप labels/settings। प्रभावहीन race/model controls हटे। Existing fallback providers/keys और reading rules सुरक्षित। | Settings.jsx, remarksParser.js |
| अन्य पुष्ट छोटे bugs | Bitmap finally close, OCR timer closure, efficient cache byte count, updater string false normalization, dead Developer UI imports हटे। | ocr.js, OcrIssuesPanel.jsx, ocrPageCache.js, updater.js, DeveloperProfile.jsx |
| Build/config hygiene | Hardcoded JDK path हटाकर JDK17 discovery; Android source blanket-ignore हटाया; env/cache ignore; complete schema एक source से। Diagnostic session/password literals हटे। | build_android.ps1, gradle.properties, colors.xml, .gitignore, schema.sql, diagnostic scripts |
| छोटे buttons — नवीन अनुरोध | 44 AppSavy buttons ≥46×46px, clear Push/Edit labels, action wrapping/gaps। सामान्य मुख्य mobile buttons ≥48px ऊँचे। Screen-only CSS, report unchanged। | index.css, RemarksEventsPanel.jsx, AppSavy components |

## वास्तव में की गई जाँच

- चुनी 20 regression suites **20 PASS / 0 FAIL**। यह पूरे historical 147-suite collection का claim नहीं है। Logs: verification/audit-fixes-1.3.90/regressions/।
- नए tests: temperature/receipt/month/updater; two-phone independent edits + conflicts + concurrent conditional-update race; pending migration/concurrency/quota failure।
- Existing tests: AppSavy batch recovery/timing, unclear trip flags/current limits, random phase spread, temperature provenance, SAP counts, daily current-only/paired/approval/decimal/pattern, supply names/cloud envelope/month, tripping pipeline और captcha। Tripping 28/28; captcha 67/67 assertions।
- Harness corrections: captcha dummy +91 input और expected number मिलाए; pure monthly-aggregation test की अनावश्यक cloud retries हटाईं। Assertions कमजोर नहीं किए।
- Browser: Hindi Daily, September Monthly और Tripping PDF render करके देखीं; तीन normal reports one-page। 35-feeder stress report 3 pages; capacitor monthly total एक बार।
- Web/Android builds passed। VIVO 10BD4K01930007X पर v1.3.90/code97 installed/read back। छह मुख्य screens खुलीं, observed JS exceptions 0।
- उसी phone WebView में isolated sample से Hindi/monthly PDF; Hindi PDF native cache में 920472 bytes। Render करके पढ़ी। Synthetic samples real energy/supply records में save नहीं किए।
- Installed APK Daily Export → JPG: **4210×2977**, **2265104 bytes**, Android chooser खुला। किसी recipient को नहीं भेजा। Cancel पर सही message। यह downstream WhatsApp compression/HD का प्रमाण नहीं।
- बड़े बटनों वाला APK फिर लगाया: VIVO 420px viewport पर सात sample actions सभी ≥46px, कोई overflow नहीं। Screenshot और measurements phone-button-check.json / phone-appsavy-large-buttons.png में।
- Private verified workspace backup और phone IndexedDB/preferences backup distribution से बाहर रखे। मौजूदा station data uninstall/clear नहीं किया गया।
- v1.3.90 published APK का पूरा public download SHA-256 मिला: 71dd63ae6fe8ed2aeabb26839f94ad41ebbdaf096a0e2de14900ce8ae2734355। बाद का production follow-up v1.3.91 अलग version है।

## ऑपरेटर के लिए

1. सभी station phones update करें; पुराने clients नया conflict protocol नहीं जानते।
2. Settings → डेटा मिलान में old local/cloud copies अलग दिखें तो दोनों देखकर सही प्रति चुनें। Missing baseline में silent overwrite नहीं। Independent fields स्वतः मिलते हैं।
3. पुराने ERP uploaded hours की SAP में पुष्टि करें; सिर्फ file share पर दुबारा successful marker नहीं लगता।
4. AppSavy pause/login/reload के बाद उसी journal से जारी करें। वास्तविक restoration time न हो तो open outage; accounting 24:00 को restoration नहीं माना जाता।
5. Export और Push का वही flow है, buttons अब बड़े हैं।

## अभी पूरे नहीं हुए / दावों की सीमा

- **Server RLS/authentication migration** लागू नहीं। Source में broad anon policies अलग वास्तविक जोखिम है; deployed effective policies स्वतंत्र रूप से सत्यापित नहीं। Station/device enrollment और server-admin migration के बिना client patch इसे secure नहीं करता।
- पुराने credential rotation/revocation और history cleanup नहीं हुआ। User-authorized shared station OCR keys नीति सुरक्षित; service-role credential APK/source ZIP में नहीं जोड़ी।
- AppSavy scheduler same-device है; दो phones के लिए global atomic lock नहीं। App-data clear/uninstall से local journal बचने की गारंटी नहीं।
- इस run में नया live SAP/AppSavy measurement/outage नहीं भेजा; government acceptance की नई पुष्टि नहीं। नए real AI-photo scans/quotas का benchmark भी नहीं किया।
- पुराने 54 historical test failures का पूरा triage नहीं; सिर्फ ऊपर की 20 suites verified। Android backup-policy और बड़े architecture changes अलग हैं।

## Build और delivery

`npm ci` → `npm run cap:sync` → `powershell -ExecutionPolicy Bypass -File scripts/build_android.ps1`। JDK17/Android SDK जरूरी; local.properties अपना SDK path। v1.3.91 से default **Release**, debugging बंद; diagnostic के लिए ही -BuildType Debug।

`node scripts/verify_v90_regressions.mjs` targeted checks चलाता है। Browser/phone helper paths स्थानीय test environment पर निर्भर हैं। Production package signer's SHA-256: bac635c24a3327d1e7c04f62fb585727e1195d8af781cfd73df82b20d15a8260।

Publish: private process environment में service-role key, फिर `node scripts/publish_release.mjs <apk-path> <version> <notes>`। पूरा remote APK hash मिलने के बाद manifest बदलता है। Source packaging `scripts/package_source.ps1`; Android included, caches/node_modules/server-admin credential excluded।

## बदली files, v1.3.89 से तुलना

Generated web assets अलग synchronized हैं। Working-tree-only पुराने files भी added दिख सकते हैं।

- `src/App.jsx` — modified
- `src/index.css` — modified
- `src/components/AppSavyBridgeModal.jsx` — modified
- `src/components/AppSavyBulkPushCard.jsx` — modified
- `src/components/AppSavyCaptchaCard.jsx` — modified
- `src/components/AppSavyPendingRestorations.jsx` — modified
- `src/components/AppSavySettings.jsx` — modified
- `src/components/AppSavyVerifyModal.jsx` — modified
- `src/components/CloudConflictsPanel.jsx` — added
- `src/components/DailyEntry.jsx` — modified
- `src/components/DeveloperProfile.jsx` — modified
- `src/components/ErpUpload.jsx` — modified
- `src/components/MonthlyReport.jsx` — modified
- `src/components/OcrIssuesPanel.jsx` — modified
- `src/components/PrintMonthly.jsx` — modified
- `src/components/RemarksEventsPanel.jsx` — modified
- `src/components/Settings.jsx` — modified
- `src/components/TrippingReport.jsx` — modified
- `src/lib/appsavyBulkQueue.js` — modified
- `src/lib/appsavyPendingStore.js` — modified
- `src/lib/appsavyPush.js` — modified
- `src/lib/backupMerge.js` — added
- `src/lib/cloudRecordSync.js` — added
- `src/lib/dateUtils.js` — modified
- `src/lib/db.js` — modified
- `src/lib/erpTemplate.js` — modified
- `src/lib/erpUploadReceipts.js` — added
- `src/lib/ocr.js` — modified
- `src/lib/ocrPageCache.js` — modified
- `src/lib/pdf.js` — modified
- `src/lib/pdfToJpg.js` — modified
- `src/lib/pdfUnicodeText.js` — added
- `src/lib/remarksEventsStore.js` — modified
- `src/lib/remarksParser.js` — modified
- `src/lib/reportShareErrors.js` — added
- `src/lib/sampleData.js` — modified
- `src/lib/sapWebguiAuto.js` — modified
- `src/lib/supplyDb.js` — modified
- `src/lib/sync.js` — modified
- `src/lib/tripping.js` — modified
- `src/lib/updater.js` — modified
- `scripts/.designer_13904.xml` — added
- `scripts/.designer_13905.xml` — added
- `scripts/.live_landing_https___www_appsavy_com_coreapps_UI_Form_FormId_13905.html` — added
- `scripts/.live_open_outages_raw.txt` — added
- `scripts/.live_portal_jar.json` — added
- `scripts/build_android.ps1` — added
- `scripts/decrypt_portal_headers.mjs` — modified
- `scripts/package_source.ps1` — modified
- `scripts/save_browser_session.mjs` — modified
- `scripts/test_appsavy_captcha_login.mjs` — modified
- `scripts/test_supply_month_report.mjs` — modified
- `scripts/test_tripping_pipeline.mjs` — modified
- `scripts/test_v90_audit.mjs` — added
- `scripts/test_v90_cloud.mjs` — added
- `scripts/test_v90_pending.mjs` — added
- `scripts/verify_v90_phone.mjs` — added
- `scripts/verify_v90_phone_buttons.mjs` — added
- `scripts/verify_v90_regressions.mjs` — added
- `scripts/verify_v90_reports.mjs` — added
- `scripts/fixtures/localforage-mock.js` — modified
- `supabase/schema.sql` — modified
- `android/gradle.properties` — modified
- `android/local.properties` — added
- `android/app/build.gradle` — modified
- `android/app/src/main/res/values/colors.xml` — added
- `package.json` — modified
- `package-lock.json` — modified
- `.gitignore` — modified


## अंतिम प्रत्यक्ष परीक्षण — Play Protect रोक अभी बनी है

VIVO 10BD4K01930007X पुनः जुड़ने के बाद v1.3.91 का hash-matched APK सामान्य Android Package installer से खोला। “App scan recommended” पर Google का “Scan app” चुना; परिणाम **Harmful app blocked / This app may be harmful** आया। More details ने कोई विशेष malware category नहीं बताई। **Install anyway नहीं चुना**, Play Protect बंद नहीं किया और blocked APK को ADB से जबरन install नहीं किया। फोन पर v1.3.90/code97 ही है। Debugging-off को detection का समाधान मानना गलत होगा।

यह genuine Google classification का प्रमाण है, लेकिन specific source cause या false-positive का प्रमाण नहीं। नया production release अभी user-install acceptance में fail है। Screenshots: verification/audit-fixes-1.3.90/play-protect-block-v91.png; structured result: play-protect-v91-result.json.

v1.3.91 public artifact/hash और manifest पहले प्रकाशित हुए थे। उसके बाद पुराने v1.3.90 manifest को वापस करने वाली command automatic approval review ने “blocked by policy” कहकर अस्वीकार की; rollback executed नहीं हुआ। अगला channel status independently पढ़कर delivery record में दिया जाएगा। इस बाधा को छिपाकर release fully verified नहीं कहा जा सकता।

अपील का draft PLAY_PROTECT_APPEAL_DRAFT_1.3.91.md में है। Google form में VirusTotal-uploaded APK hash/email की जरूरत है। Public VirusTotal upload या appeal submission नहीं की गई; अलग explicit owner authorization और email चाहिए, क्योंकि APK में owner-authorized station OCR keys bundled हैं। सामान्य Google Play Protect scan में APK Google को भेजना user के install/scan diagnostic के तहत किया गया।
