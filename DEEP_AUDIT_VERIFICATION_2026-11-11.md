# v1.3.89 Deep Audit — स्वतंत्र सत्यापन

जाँच: 11 नवम्बर 2026। उद्देश्य: दी गई audit PDF के दावों को वास्तविक source से मिलाना। यह सुधार लागू करने या production acceptance की रिपोर्ट नहीं है।

## निष्कर्ष

रिपोर्ट में कई वास्तविक और महत्वपूर्ण समस्याएँ हैं। इसे खारिज करना सही नहीं होगा। लेकिन इसकी हर प्रविष्टि को पुष्ट operational failure मानना भी सही नहीं है। इसमें वास्तविक bugs, कुछ शर्तों पर होने वाले जोखिम, maintenance suggestions और कुछ गलत/अधूरे दावे एक साथ गिने गए हैं।

रिपोर्ट की गिनती **96 findings = 0 Critical + 15 High + 34 Medium + 47 Low** है। इसलिए 96 को “96 गंभीर खराबियाँ” नहीं कहा जाना चाहिए। नीचे सभी 15 High findings का निर्णय और कुछ महत्वपूर्ण अन्य दावों का प्रतिपरीक्षण दिया है। शेष सभी Medium/Low findings को इस जाँच में अलग-अलग runtime पर प्रमाणित करने का दावा नहीं किया जा रहा।

सबसे पहले ERP की सफलता दर्ज करने का समय, अंतिम तापमान-जाँच की mapping, monthly period, AppSavy restoration का Outage ID और cloud conflict handling सुधारने योग्य हैं।

## किस source की जाँच हुई

- PDF: `C:\Users\Sandeep\Downloads\Kauriram-v1.3.89-Deep-Audit-Report (1).pdf` — 20 पेज।
- वर्तमान workspace का package version: **1.3.88**, Android versionCode **95**।
- PDF जिस **1.3.89** source पर आधारित है, वह ZIP Downloads में मिला। उसका SHA-256 रिपोर्ट से मिला:

  `73fdc98479e87529f6af5df523d3405d48dce5978505ef4ef78926cba5ef366f`

- ZIP: `C:\Users\Sandeep\Downloads\Kauriram-Codebase-v1.3.89.zip`, 18,625,894 bytes, 646 entries।
- अलग निकाली गई audit copy: `E:\Codebases\132KV Kaudiram\verification\audit-report-2026-11-11\v1.3.89`। वर्तमान app source पर इसे नहीं चढ़ाया गया।
- चयनित source/build/script comparison में **553 files समान**, **38 अलग या अनुपस्थित** मिले। इनमें bundled web assets भी शामिल हैं; यह 38 functional regressions की संख्या नहीं है।
- ERP template/upload, AppSavy, sync, sample-data और settings जैसे प्रमुख जाँचे गए logic वर्तमान workspace में भी समान हैं। PDF/theme और OCR की कुछ files अलग हैं; नीचे line numbers **1.3.89 audit copy** के हैं।

## सभी 15 High findings का निर्णय

| ID | निर्णय | साक्ष्य और वास्तविक सीमा |
|---|---|---|
| ERP-01 | **पुष्ट bug** | `src/lib/erpTemplate.js:697,852` में अंतिम `reconcileErpTemps()` canonical नाम `OIL_TF1/WIND_TF1` खोजता है, जबकि export grid में `P24/P25` आदि हैं। वास्तविक builder में 07:00 के P24=70, P25=48 देने पर कोई temperature fix नहीं हुआ और 70.00 export हुआ। Canonical input पर वही helper correction करता है। यह अंतिम guard का bug है; इससे यह निष्कर्ष नहीं निकलता कि सभी पहले के OCR temperature checks बंद हैं। |
| ERP-02 | **पुष्ट bug; PDF से एक अतिरिक्त प्रभावित रास्ता मिला** | `src/components/ErpUpload.jsx:1522` में `markUploaded()` WebGUI खुलने से पहले चलता है। `:1545` पर TXT की सफल delivery/share पर भी वही marker लगता है। SAP ने reading स्वीकार की या नहीं, दोनों रास्ते उससे पहले समाप्त हो सकते हैं। `:1078` के hour filters बाद में इन्हीं markers से घंटे रोकते हैं। मुख्य auto-upload रास्ता `:1396` पर `r.ok` के बाद mark करता है; दोष सभी रास्तों में समान नहीं है। |
| RPT-01 | **पुष्ट bug** | `src/lib/pdf.js:798` closing date से रिपोर्ट का महीना और दिन लेता है। परीक्षण में opening 01-09-2026, closing 01-10-2026 देने पर शीर्षक October 2026 और 31 days निकले। `MonthlyReport.jsx:24,48,63` में period/coverage भी देखना होगा; केवल PDF heading बदलना पूरा समाधान नहीं है। |
| RPT-02 | **पुष्ट font/encoding कमी** | `src/lib/pdf.js:590,599,606` Hindi remarks को Helvetica में भेजता है; document की font list में Devanagari font नहीं मिला। कुछ header text Latin filtering से गुजरता है। यह PDF path की कमी है, हर canvas image की नहीं। इस run में phone पर हर PDF का दृश्य परीक्षण नहीं हुआ। हिंदी हटाने की रिपोर्ट की सलाह उचित समाधान नहीं है; Hindi font/shaping या verified text-rendering चाहिए। |
| OCR-01 | **Settings और व्यवहार में वास्तविक असंगति; ऐतिहासिक निर्देश ध्यान रखें** | `src/lib/ocr.js:2041` में loaded configuration के बावजूद model list में `gemini-3.8-flash` स्थिर है। इसलिए संबंधित editable setting का वादा पूरा नहीं होता। लेकिन logsheet के लिए केवल इसी model का उपयोग आपका पहले का स्पष्ट निर्देश था। सही सुधार setting और प्रभावी नीति का मेल है; बिना निर्णय दूसरे models सक्रिय करना सही नहीं होगा। अलग Daily/Remarks paths को भी एक जैसा मानना गलत है। |
| OCR-02 | **Serialization पुष्ट; इसे पूरा bug कहना अधूरा** | `geminiRequestPolicy.js:21` में lane model के नाम से बनती है। दो mocked requests का अधिकतम concurrency 1 निकला। Remarks के parallel/race संदेश से यह मेल नहीं खाता। उसी file के आरंभ में serialization को overload घटाने का जानबूझकर रखा गया उपाय बताया है। “हर scan हमेशा दोगुना समय लेता है” मापा नहीं गया। चार parallel calls चालू करना quota/overload फिर बढ़ा सकता है। स्पष्ट sequential fallback और कुल समय-सीमा बेहतर आरंभ होगा। |
| AS-02 | **पुष्ट missing guard; live server परिणाम अप्रमाणित** | `appsavyPush.js:1073` पर verification unavailable होने और save response में ID न मिलने पर `outageId` खाली रह सकती है। वास्तविक restoration time होने पर `:1127` से restoration भेजने से पहले अनिवार्य ID guard नहीं है; XML builder `:643` खाली ID स्वीकारता है। Portal उसे reject करता है या orphan बनाता है, यह live write करके नहीं जाँचा गया। सुरक्षित व्यवहार: verified ID मिलने तक restoration pending रहे। |
| AS-03 | **ZIP में credential/session literals मौजूद; वैधता और Git-history दावा अलग हैं** | `scripts/test_appsavy_captcha_login.mjs`, `save_browser_session.mjs:8` और `decrypt_portal_headers.mjs:18` में credential/session literals मिले। उनकी values इस रिपोर्ट में दोहराई नहीं गईं। कुछ test values mock भी हैं; सभी literals की वर्तमान live validity प्रमाणित नहीं की गई। इस workspace में Git history उपलब्ध न होने पर “Git में committed” स्वतंत्र रूप से सिद्ध नहीं है। ZIP distribution में ऐसे session artifacts न रखना उचित है। |
| CORE-02 | **SQL source में वास्तविक access-control जोखिम** | `supabase/schema.sql:26`, `supply-schema.sql:22`, `tripping-schema.sql:34` और master schema में anon को व्यापक `using (true)`/`with check (true)` policies मिलती हैं। ऐसी policies लागू होने पर station data का access बहुत खुला होगा। Production database की वर्तमान effective policies इस audit में नहीं पढ़ी गईं; इसलिए सभी live tables पर यही policy सक्रिय है कहना अभी प्रमाणित नहीं है। |
| DAT-01 | **पुष्ट conflict-risk** | `src/lib/sync.js:63` पूरे payload का unconditional upsert करता है। पुराने device की देर से हुई push नए cloud record को overwrite कर सकती है। Pull में `:155` पर whole-record timestamp comparison होता है। `savedAt` सुरक्षित रखने का पुराना सुधार मौजूद है, लेकिन वह server-side conflict prevention नहीं है। केवल Realtime subscription जोड़ना इस समस्या को नहीं सुलझाता। |
| DAT-02 | **पुष्ट conflict-risk; local manual guard मौजूद है** | `src/lib/tripping.js:191` newer remote payload से पूरा local record बदलता है। `supplyDb.js:338` पर local manual values बचाने का logic है, लेकिन दो phones के अलग edits के field-level merge/conditional write का विकल्प नहीं बनता। Report preview को save न करने का guard पहले से है; उसे गायब नहीं माना जाना चाहिए। |
| DAT-11 | **पुष्ट initialization-risk** | `App.jsx:102` के startup में cloud pull असफल होने पर भी `seedSampleIfEmpty()` चल सकती है। Isolated DB test में 01-08-2026 और 31-07-2026 की sample entries में नया savedAt आया, जिससे वे cloud push योग्य थीं। 02-08-2026 की तीसरी entry का savedAt null था। वास्तविक cloud dates से conflict का जोखिम है; हर launch पर overwrite होना सिद्ध नहीं है। |
| UI-01 | **रिपोर्ट का व्यापक overwrite दावा गलत; सीमित जोखिम बाकी** | Settings का sample button confirmation के बिना है, लेकिन `forceSeedSample()` भी `seedSampleIfEmpty()` का existing-anchor guard नहीं हटाता। परीक्षण में anchor day मौजूद होने पर पुनः seed से records नहीं बदले। यह “किसी भी phone में एक click पर तीन आज की dates overwrite” नहीं करता: dates स्थिर July/August 2026 की हैं और दो records push योग्य हैं। Missing-anchor स्थिति और production में demo button रखना फिर भी सुधारने योग्य है। |
| BLD-01 | **पुष्ट build portability कमी** | `android/gradle.properties:23` में एक विशेष Windows JDK path स्थिर है। Wrapper 8.2.1 और घोषित JDK 21 का supported-runtime मेल भी नहीं है। दूसरे computer पर reproducible build कठिन हो सकता है। इससे पहले बना/चल रहा APK खराब सिद्ध नहीं होता। Toolchain configuration ठीक करना चाहिए; blind upgrade नहीं। |
| BLD-03 | **Ignore configuration की कमी पुष्ट; नुकसान का दावा शर्तों पर** | `.gitignore` में `.env` का सामान्य exclusion नहीं है और पूरा `android` folder ignore है। लेकिन इस workspace में Git metadata नहीं मिला और source ZIP में Android folder मौजूद है। इसलिए “Android कहीं backup नहीं” या “secrets जरूर Git में committed” साबित नहीं है। आपके shared station keys bundle करने के पुराने निर्देश को accidental leak से अलग रखना चाहिए। |

## रिपोर्ट के अन्य महत्वपूर्ण दावों में संशोधन

| ID | स्वतंत्र निष्कर्ष |
|---|---|
| BLD-04 / BLD-09 | **“JS minify बंद है” गलत है।** Android `minifyEnabled false` Java/Kotlin R8 configuration है। Workspace में Vite 5.4.21 का resolved production configuration `build.minify = esbuild`, `cssMinify = true` निकला; audit copy में भी इसे बंद करने वाला override नहीं है। R8 चालू करने से Vite JavaScript minification नियंत्रित नहीं होती। Bundled API key minification के बाद भी प्राप्त की जा सकती है, लेकिन उसका कारण यह कथित minify setting नहीं है। |
| UI-03 | **OCR monitoring feature गायब नहीं है।** `DeveloperProfile.jsx` में unused imports/empty blocks हैं, लेकिन `Settings.jsx:452` में `OcrMonitor` और `OcrMonitor.jsx:18` में दोनों panels render होते हैं। Settings में रखना आपका निर्देश भी था। Cleanup उचित, feature-loss severity अनुचित। |
| RPT-18 | **Glass cache entry-count असीमित नहीं है।** `reportGlass.js:42` में 96 entries पर सबसे पुरानी entry हटती है। Byte budget और exported cache files की retention अलग सुधार हो सकते हैं। |
| ERP-08 | 12-column export को SAP के लिए 11-column text में बदलना `erpTemplate.js:767` का स्पष्ट intentional adapter है। इस format difference को अपने-आप bug न मानें। मौजूदा working SAP contract बदले बिना validation मजबूत की जा सकती है। |
| ERP-03 | `includeEmptyHours` की दोनों branches समान होने से option प्रभावहीन है। यह वास्तविक छोटा API/maintenance defect है; इसे नया OCR failure न गिनें। |
| SAP-03 | Expected count 0 होने पर verification कमजोर हो सकती है। Invalid input format पहले reject होना चाहिए। सामान्य SAP conversion 11-column है; हर upload गलत count से verified हो रहा है, ऐसा सिद्ध नहीं है। |
| AS-04 / AS-05 | localStorage queue durability और single-push के delay के बाद pending save होने का crash-window सुधारने योग्य हैं। Preferences में बदलने मात्र से app-data deletion या cross-device duplication हल नहीं होगा; phase persistence और reconciliation भी चाहिए। |
| AS-07 | `matchOpenOutage()` दो exact matches पर null देता है। Caller को “ambiguous existing entries” और “no entry exists” अलग रखना चाहिए, वरना duplicate Create का रास्ता खुलता है। यह source-level जोखिम है; production duplicate बनाया नहीं गया। |
| AS-08 | Create interval का local scheduler दो devices के समानांतर batches को serialize नहीं करता। यह cross-device coordination की अलग आवश्यकता है; किसी एक timestamp को साझा कर देना atomic locking का विकल्प नहीं है। |
| AS-10 | Native Preferences read सफल पर खाली होने और पिछली fallback localStorage write के बीच pending entries छूट सकती हैं। दोनों stores का migration/merge और write-error handling आवश्यक है। |
| DAT-06 | Cloud master metadata बिना record-level freshness compare overwrite होता है। इसे DAT-01 जैसे broader sync सुधार में साथ लेना चाहिए; अलग-अलग patches में conflicting policies न बनें। |
| CORE-03 | `force: "false"` string normalize होकर truthy रहती है। Isolated reproduction में यह पुष्ट हुआ। वास्तविक JSON boolean false इस case से अलग है। |
| RPT-03 | 3240×5760 canvas लगभग 18.7 MP / 74.6 MB raw RGBA है; intermediate canvases memory बढ़ाते हैं। यह mobile memory-risk है, पर घोषित 32 MP cap का उल्लंघन नहीं। हर phone की canvas सीमा 4096 बताना या crash निश्चित कहना बिना device evidence उचित नहीं है। |
| RPT-06 | Long content/custom feeder cases के pagination/overflow की जाँच उचित है। इस run में हर normal monthly report का A4 overflow सिद्ध नहीं किया गया। |

## वास्तव में चलाए गए परीक्षण

1. `verification/audit-report-2026-11-11/reproduce.mjs` — **PASS**। Isolated imports और mocked storage/network; live fetch निषिद्ध। इससे ERP temperature guard, monthly month/day count, PDF font inventory, Gemini serialization, updater boolean, sample seeding और sample overwrite guard के observations निकले। ERP early marking के लिए source-order assertions हैं; वे phone पर SAP interaction का विकल्प नहीं हैं।
2. Audit copy का `scripts/test_v88_current_flags.mjs` — **PASS**, extensionless loader के साथ। Feeder-specific limits, उसी hour/feeder के R/Y/B retry selection, word-to-zero, 400 A TXT block और unclear trip flag review के assertions पास हुए।
3. Audit copy का `scripts/test_v88_phase_random.mjs` — **PASS**, extensionless loader के साथ। दोनों दिशाओं में random companion offsets, limits, zero, observed readings preservation और repeated save की stability के assertions पास हुए।
4. Vite resolved config — `esbuild` minification पुष्ट।
5. Source ZIP hash और selected source comparison पुष्ट।

इन isolated checks से production OCR accuracy, हर फोटो का सही grid, WhatsApp compression, live SAP acceptance या AppSavy server behaviour प्रमाणित नहीं होते। इस review में live ERP/AppSavy records नहीं लिखे गए और installed APK बदला नहीं गया।

v1.3.89 की अपनी release notes **93 pass / 54 fail** बताती हैं और failures के कई environment/stale-test कारण देती हैं। वह पुराने release का दावा है, इस audit में independently rerun किया हुआ full-suite result नहीं। 54 failures को बिना पृथक triage के न 54 production bugs माना जाए, न स्वतः harmless माना जाए।

Evidence files:

- `verification/audit-report-2026-11-11/reproduction-results.json`
- `verification/audit-report-2026-11-11/reproduce.mjs`
- `verification/audit-report-2026-11-11/source-comparison.json`
- `tmp/pdfs/audit-2026-11-11/report.txt`

## सुधार का उचित क्रम

1. **ERP completion state:** TXT generated, file delivered, upload submitted और SAP confirmed को अलग रखें। केवल authoritative SAP success पर completed hours दर्ज हों। पुराने early markers की migration/reset का भी प्रबंध हो।
2. **ERP final validation:** P-key और canonical mapping का एक साझा adapter; 63/40 MVA temperature नियम और existing provenance/approval व्यवहार उसी पर जाँचे जाएँ। अनुमानित और वास्तव में पढ़ी reading का अंतर बना रहे।
3. **Monthly period और Hindi PDF:** एक shared reporting period से header, days, coverage, filename और calculations बने; Hindi text हटाने के बजाय सही render हो।
4. **AppSavy transaction state:** verified Outage ID के बिना restoration रोके; pending phase server action के तुरंत बाद टिकाऊ रूप में सहेजे; ambiguous response पर duplicate Create के बजाय reconciliation हो।
5. **Cloud data protection:** version-checked writes/merge policy, manual-vs-derived values की precedence, demo-data isolation; deployed RLS का अलग read-only audit।
6. **OCR settings और performance:** effective model policy स्पष्ट, provider fallback resume सुरक्षित, queue/deadline संदेश सही। Overload बचाव हटाकर parallelism बढ़ाना अपने-आप सुधार नहीं है।
7. **Build और maintenance:** reproducible JDK/Gradle, packaging exclusions, unused UI code, bounded file retention, और failure-category के अनुसार test runner सुधार।

400 A guard, आपके zero-marker rules, persistent random phase estimates, proven SAP text format तथा original B/D/S/D lifecycle को इन fixes के साथ regression tests से सुरक्षित रखना चाहिए।

## तकनीकी संदर्भ

- Gradle 8.5 में Java 21 पर Gradle चलाने का आधिकारिक support: https://docs.gradle.org/8.5/release-notes.html
- Android R8 और resource optimization का scope: https://developer.android.com/topic/performance/app-optimization/enable-app-optimization
- Supabase RLS policies का व्यवहार: https://supabase.com/docs/guides/database/postgres/row-level-security

इस turn में app production source में कोई सुधार लागू नहीं किया गया। जोड़ा गया काम यह verification document, isolated test harness और local evidence है।
