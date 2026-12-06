# v1.3.81 — 23 October 2026 — Android code88

## Daily Energy: Maximum Load of 33KV side

Daily Energy के नीचे नया कार्ड है। 63MVA T/F का MVA और 40MVA T/F का MVA मैनुअली भरने/बदलने के दो बॉक्स हैं, बीच में + है और नीचे उनका कुल अपने आप निकलता है। 40MVA पहले भरें तो उपयोगकर्ता के स्टेशन नियम से 63MVA=2× और कुल=3× होता है। 63MVA मैनुअली बदलने पर उसका manual flag सुरक्षित रहता है; बाद में 40MVA बदलने से manual 63MVA नहीं बदलता और कुल साधारण जोड़ है। उदाहरण: 18.2 + 8.9 = 27.1 MVA। 63MVA बॉक्स खाली करने पर फिर auto 2× लागू होगा। पुराने बिना flag के भरे 63MVA अंक manual माने जाते हैं। दोनों readings उसी अधिकतम कुल लोड वाले घंटे की होनी चाहिए; अलग-अलग समय के व्यक्तिगत maxima नहीं जोड़े जाते। समय भी भर सकते हैं। यह MVA का जोड़ है, MW का रूपांतरण नहीं। खाली/गलत अंक पर share बंद रहता है; वैध zero और तीन दशमलव तक संभाले जाते हैं।

यह जोड़ी चुनी गई दैनिक तारीख के record.maximumLoad33 में रहती है। सामान्य auto-save, cloud payload, backup और reload इसे रखते हैं। नई तारीख पर पिछली peak carry-forward नहीं होती; अगली तारीख की अपनी पहले से भरी peak सुरक्षित रहती है।

WhatsApp फोटो / JPG में सबसे ऊपर बड़ी बोल्ड तारीख, उसके नीचे संगठन/स्टेशन/division header, Maximum Load of 33KV side और केवल कुल (उदाहरण 27.1 MVA), peak समय व Developed by Sandeep Kumar (ERP:17400793) footer रहता है। अंतिम निर्देश अनुसार अलग-अलग ट्रांसफॉर्मरों के अंक/जोड़ फोटो में नहीं जाते; ऐप में दोनों editable inputs रहते हैं। Native share में केवल image/jpeg attachment जाता है; कोई EXTRA_TEXT नहीं। उपयोगकर्ता WhatsApp में recipient खुद चुनता है।

मुख्य फाइलें: src/components/MaximumLoad33Card.jsx, src/lib/maximumLoad33.js, DailyEntry.jsx, db.js, supplyExport.js, StationSharePlugin.java। मैनुअल Settings में अपडेट है।

## मासिक 33kV Max Load तथा Max/Min Voltage, तारीख/समय सहित

जाँचे हुए ERP इतिहास से सात फीडर/ट्रांसफॉर्मर का अधिकतम Amp और 132/33kV bus का maximum/minimum voltage Max/Min & Tripping में जुड़ता है। प्रत्येक अंक के साथ उसी स्रोत की तारीख और घंटा जुड़ता है। बराबर extrema पर सबसे पहली तारीख/घंटा रखा जाता है। 24:00 logsheet के उसी दिन का आखिरी slot है। अभी सिर्फ पूरे घंटे शामिल हैं; :30 readings का डेटा नहीं मिलाया जाता।

| रिपोर्ट | ERP points | इकाई |
|---|---|---|
| Goyal Edibles | P39/P40/P41 | A |
| Bansgaon Tehsil | P42/P43/P44 | A |
| Gajpur | P32/P33/P34 | A |
| Bansgaon Grameen | P54/P55/P56 | A |
| Unwal | P51/P52/P53 | A |
| 10MVA T/F 1st | P29/P30/P31, ERP I/C-10MVA | A |
| 10MVA T/F 2nd | P48/P49/P50, legacy ERP I/C-8MVA | A |
| 132kV bus | P13, observed P61/P62 और bus references | kV |
| 33kV bus | P28/P38 | kV |

दोनों ट्रांसफॉर्मरों का नाम-मिलान उपयोगकर्ता ने स्पष्ट रूप से पुष्ट किया है। यह मासिक Amp report है; ऊपर वाला दैनिक MVA जोड़ अलग कार्ड है। उपयोगकर्ता के अंतिम निर्देश के अनुसार मौजूदा मासिक रिपोर्ट में नया MVA कॉलम/फ़ील्ड नहीं जोड़ा गया है। दैनिक कुल MVA को feeder Amp में बदलकर नहीं भरा जाता।

नियम से बने ±1 companion phases से artificial extrema नहीं बनते। उपलब्ध वास्तविक observed/operator-approved phase को प्राथमिकता मिलती है। पुराने grids में canonical anchor इस्तेमाल होता है, पुराने generated companions नहीं। स्वीकार किए गए estimate से कोई मूल reading बनी हो तो provenance और छोटा अनुमानित चिह्न रहता है। बंद लाइन का zero, operating voltage का न्यूनतम नहीं है; zero Amp वैध लोड है। न पढ़ा/खाली अंक zero नहीं बनता।

ERP save में reviewedHours अब cumulative हैं: 01–08, 09–16 और 17–24 जैसे अलग समूह एक ही दिन में जुड़ते हैं। केवल चुने/स्वीकार किए घंटों के values save होते हैं; unselected raw OCR पहले से जाँचे घंटे नहीं बदलता। TXT export भी reviewed history सहेजता है, उसे SAP-success नहीं मानता।

हाथ से भरे पुराने Max/Min और नए manual edits सुरक्षित रहते हैं। अंक, तारीख या समय बदलने पर पूरी संबंधित entry manual होती है, जिससे किसी पुराने manual अंक के साथ नई auto तारीख नहीं जुड़ती। उसी फोन के source edit/delete से auto extrema फिर निकलते हैं। दूसरे फोन के आंशिक local history से पहले से सेव बेहतर bound छोटा नहीं होता। Metadata existing JSON max_load/voltage में रहता है; backend schema बदलने की जरूरत नहीं।

पहली तारीख के IST rollover और month preview में नया गणना भाग शामिल है। PDF/JPG और print में उपलब्ध ERP घंटों की coverage आती है। छूटे दिन, घंटे और किस feeder/voltage की reading अधूरी है, details में दिखते हैं। कोई अतिरिक्त AI call नहीं लगती। Tripping/capacitor aggregation Supply Position से ही आता है; पुराने S/D/B/D नियम नहीं बदले।

सीमा: केवल उपलब्ध reviewed whole-hour samples के extrema मिलते हैं; बीच का वास्तविक आधे घंटे वाला peak छूट सकता है। ERP raw hourly history स्थानीय है। मासिक report को save करने पर उसके अंक existing cloud sync से दूसरे फोन पर जाते हैं; दूसरे फोन पर पूरा raw ERP इतिहास अपने आप नहीं आता। पुराने manual monthly records जानबूझकर auto-overwrite नहीं होते।

मुख्य फाइलें: erpMonthSummary.js, erpStore.js, supplyMonthReport.js, TrippingReport.jsx, pdf.js, UserManual.jsx।

## SAP: दो login, विश्वसनीय logout और फ़ाइल तैयारी

क्रम: पहली authenticated SAP screen → /nex logout → SAP acknowledgement → fresh WebGUI GET/दूसरा login → ZPM_MEASPOINT_COUNT → Measuring Point / Background / Text(TAB Delimited) → F4 file selection → पुष्टि → Execute एक बार → result count verification।

इस server पर /sap/public/icf/logoff ने Service cannot be reached दिखाया था। वास्तविक /nex के बाद फोन पर “You have been logged off” मिला। Reset अब कोशिश करते ही पूरा नहीं माना जाता; login/logoff acknowledgement जरूरी है। उसी URL/hash पर लौटना reload नहीं करता था, इसलिए लौटने में नया GET कराया जाता है। Timeout/असफल reset पर upload रुकता है। /nex का व्यवहार [SAP documentation](https://help.sap.com/docs/SAP_NETWEAVER_AS_ABAP_FOR_SOH_740/9737050ef01843f19572591b42128f1b/9b9efa42d7d448f68bf6a8baddccbc8f.html?locale=en-US) में भी वर्णित है; इस server पर अलग से जाँचा गया है।

फोन पर मिले सुधार:

- Layout viewport और visible viewport अलग थे; native focus/touch visualViewport के अनुसार है। Hidden command के दोनों wrappers reveal होते हैं। Native key से पहले field फिर verify होता है।
- Blank SAP DOM के बाद देर से login आने पर अगला tick उसे पहचानता है; उसे Easy Access समझकर अटकता नहीं।
- Field re-render के समय native key चूके तो bounded retry होता है; 25 सेकंड सिर्फ timeout की प्रतीक्षा नहीं होती। तीन असफल logout-key attempts पर सुरक्षित failure है।
- File dialog को upload form के radios/path से अलग handle किया गया है। फ़ाइल लगते ही तैयार confirm button चलता है; disabled/वास्तविक transfer के बीच double-click नहीं।
- Current-run selected file का flag page replacement में बना रहता है, जिससे वही फ़ाइल फिर लगाने का चक्कर नहीं होता। पुरानी run की फ़ाइल इससे स्वीकार नहीं होगी।
- Android WebChromeClient के असली file callback में तैयार TXT की cache URI दी जाती है। केवल DOM में files=DataTransfer देने से इस फोन में Android gallery खुली रह जाती थी; वह blocker ठीक है। Station-style space वाले TXT filenames स्वीकार होते हैं; slash/path traversal, non-TXT, खाली या 2MB से बड़े text अस्वीकार होते हैं। Staged callback केवल HTTPS dashboard.upptcl.org:8041/sap/ पर, आठ मिनट और अधिकतम दो chooser requests के लिए उपलब्ध है। Run cleanup cache हटाता है।
- SAP फ़ाइल server पर आने के बाद भी hidden file input रखता है। अब current-run का सही server path मिलने पर उसे प्राथमिकता मिलती है; empty hidden input से दोबारा file selection शुरू नहीं होता। Native callback के बाद duplicate change events नहीं भेजे जाते। Native confirmation Tap सिर्फ file-confirm IDs पर है; Execute पर यह सुविधा लागू नहीं।
- हर tick पर controls एक बार खोजे जाते हैं; repeated full-DOM scans घटे हैं। SAP loading visibility की वास्तविक CSS जाँच, Background mode और एक Execute वाला नियम कायम है।

SAP की page/network response latency और अंतिम server processing नियंत्रित नहीं की जा सकती। तैयार controls पर ऐप अनावश्यक अतिरिक्त fixed wait नहीं जोड़ता; login/render और radio-settle waits तथा failed-key bounded retries कायम हैं। अंतिम phone outcome नीचे है।

## शामिल पहले के सुधार

- Daily/Supply/ERP में एक photo entry, workflow के क्रम में controls; PDF/JPG या ERP TXT एक Export entry में। Settings में manual और OCR monitor।
- Supply में equipment के नाम और समय सहित अधूरी event warnings, plain SD/BD तथा Gajpur 11:02–11:32 screenshot fix।
- Reviewed Supply events existing supply_days JSON envelope में स्वतंत्र timestamp से sync; stale push newer event नहीं मिटाता, delete tombstone रहता है। Foreground/online retry और 60s refresh। सभी स्टेशन फोन पर नया APK चाहिए। Same-date concurrent edit अभी record timestamp last-wins है।
- Supply WhatsApp JPG-only; actual contact chooser तक पूर्व परीक्षण किया गया था, कोई recipient/message भेजा नहीं गया।
- पहले के OCR grid, temperature/phase, UFR, capacitor, quota/fallback और S/D/B/D नियम इस release में बदले नहीं। नया live OCR batch इस मासिक/MVA/SAP काम का हिस्सा नहीं था।

## Implementation और regression verification

1. Reviewed ERP chunks/provenance का pure monthly summary तथा merge लिखा; manual/foreign partial history सुरक्षित रखे।
2. Monthly preview/first-day snapshot/PDF/JPG में जोड़ा; coverage और equipment-specific missing readings दीं।
3. Daily MVA paired fields, exact decimal sum, persistence और JPG-only native sharing जोड़ा।
4. SAP reset/late-render/file-confirm/native focus bugs ठीक किए; Execute/result guards कायम रखे।
5. Tests: test_erp_month_summary, test_erp_month_store, test_maximum_load_33, test_supply_month_report, test_monthly_export, test_sap_session_reset, test_sap_delayed_login, test_sap_file_confirm, test_sap_webgui_auto, test_sap_live_logs, test_sap_hidden_command, test_sap_result_count, test_supply_cloud_events, test_literal_sd_screenshot। पुराना controller test काल्पनिक visible-file DOM/पुराने string patterns पर निर्भर था; उसे व्यवहार जाँचने के लिए अपडेट किया गया है—native staging पहले, exact bytes, station filename, failure callback, उसी run का Execute/count, cleanup और cancel/reset failures। DOM/reset/file callback की अलग regression जाँचें भी कायम हैं।

फोन, APK hash, channel तथा Desktop archive की अंतिम receipt verification/mobile-keys-1.3.81 में रहती है। सेवा-प्रशासक credential APK/source ZIP में शामिल नहीं है।

## अंतिम फोन और build verification

अंतिम APK v1.3.81/code88 चुने Realme 005162713722563C पर स्थापित है। APK 38,587,898 bytes; SHA-256 a481ab231dc3cc0e6dfab608f169f4345dd852b965e17ccdc323aebcd109b489। निर्मित web assets की 32 तुलना APK से समान हैं; source integrity 139 files/401 relative imports/0 issues है।

- वास्तविक SAP preparation test PASS: /nex को SAP का “You have been logged off” acknowledgement; फिर authenticated session, सही ZPM_MEASPOINT_COUNT, Measuring Point Reading/Background, space वाले station-style TXT filename और Text(TAB Delimited)। फ़ाइल server path /Z/temp/LOGSHEET KAURIRAM PREPARATION ONLY.txt मिला। Controls main frame में थे; content iframe नहीं माना गया।
- अंतिम run: file confirmation 37.7s, TAB चयन 39.5s, ready 44.3s (फ़ाइल चरण लगभग 6.6s)। पिछली समान सफल जाँच ready 31.6s थी। अंतर remote login/page latency है; 20–30s का Android gallery/hidden-input stall हट गया है। यह हर network पर समान अवधि का वादा नहीं है।
- TEST_READY guard ने Execute को बदला था। Measurement records written=0; इस परीक्षण से नई production reading upload की सफलता का दावा नहीं। पहले से मौजूद readings दोबारा नहीं भेजी गईं। Execute/result parsing/count safeguards के regression tests अलग पास हैं।
- Daily maximum card में पहले 40=8.9 → 63=17.8, total=26.7; manual 63=18.2 →27.1; फिर 40=9 → manual63=18.2 सुरक्षित और total27.2; वापस 8.9 →27.1। वास्तविक native JPEG और filename-only WhatsApp handoff जाँचे गए; कोई recipient/message नहीं भेजा। अंतिम फोटो में अलग transformer values नहीं हैं; 27.1 MVA और ऊपर बड़ी तारीख है। परीक्षण isolated in-memory card पर हुआ, saved day record नहीं बदला।
- Daily/Supply/Max-Min/Monthly के आठ actual native PDF/JPG export files और signatures पहले इसी v81 feature set पर पास हैं; one-photo entry, workflow order, Settings manual/OCR monitor और horizontal overflow की जाँच भी पास है।
- Supply cloud read-only comparison में 27 days और 3 event days मिले। 14-10=16, 22-10=2 और 23-10=1 events फोन/cloud में समान थे। WhatsApp केवल JPG attachment है।
- इस Realme के local ERP history में 0 saved sets मिले। Monthly UI में खाली coverage और पुराने manual max/min सुरक्षित दिखे। Full 31-day, leap-year, correction/deletion और manual/foreign-history cases fixtures से सत्यापित हैं; इस फोन के वास्तविक पूर्ण महीने का दावा नहीं। ERP मूल hourly history स्थानीय है, saved monthly report cloud-sync हो सकती है।

प्रमाण: clean-ui/report.json; 005162713722563C/sap-phone/report.json तथा prepared.png; maximum-load-33/report.json तथा maximum-load.jpg; monthly-erp/report.json; whatsapp-sync-report.json — सभी verification/mobile-keys-1.3.81 के भीतर। अंतिम channel full-download hash published-manifest.json में, Android सहित source ZIP का आकार/hash source-package-audit.json में और Desktop copy hashes desktop-delivery.json में रहते हैं।
