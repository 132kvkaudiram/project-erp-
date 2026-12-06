## नवीनतम स्थिति — v1.3.88 / code95 — 7 नवम्बर 2026

इस संस्करण में ERP feeder-current सीमाएँ (Goel 30, Tehsil 220, Unwal 280, Grameen 225, Gajpur 250 A), उसी घंटे/फीडर के तीनों बॉक्स की संदिग्ध OCR पर पुनः-जाँच, सभी 33 kV current के लिए 400 A का TXT/upload hard block, और स्पष्ट current-box शब्द/dash पर तीनों phase शून्य किए गए हैं। खाली/अस्पष्ट उत्तर शून्य नहीं बनता। अनुमानित companion phases का तय R−/Y+ पैटर्न हटाकर सीमित random values रखी गई हैं; वे सेव/रीव्यू/एक्सपोर्ट में स्थिर रहती हैं और वास्तविक readings नहीं बदलतीं।

अस्पष्ट trip flag अब feeder के नाम सहित चयन माँगता है; अनुमानित class लगाकर Apply/Push नहीं होता। SAP की सत्यापित सफलता के बाद Last Measuring Values के लिए 10 सेकंड countdown और “ERP पर सारी रीडिंग देखें” दिया है। AppSavy में compatible multi-feeder Create, 5 सेकंड minimum gap, अपनी ID से 30 सेकंड बाद sequential restoration, persistent journal तथा login/अस्पष्ट जवाब के बाद उसी चरण की reconciliation है। Form की global duration अलग हो तो Create अलग रहेगा।

17 मुख्य regression suites और 3 अतिरिक्त suites पास; production build/Gradle/signature पास। VIVO 10BD4K01930007X पर v1.3.88/code95 इंस्टॉल, controlled phone checks और installed APK hash verification पूरे। कोई test outage/measurement सरकारी सर्वर पर नहीं भेजा। Live SAP post-upload navigation और वास्तविक AppSavy batch acceptance का नया परीक्षण शेष है; controlled tests को live server confirmation न मानें।

विस्तृत implementation plan, फ़ाइलवार परिवर्तन, tests और सीमाएँ: **RELEASE_1.3.88.md**। Release receipts: **verification/mobile-keys-1.3.88/**।

---

## नवीनतम स्थिति — v1.3.87 / code94 — 24 अक्टूबर 2026

मासिक Max/Min & Tripping export में capacitor का पूरे महीने का running total केवल एक बार; daily list सिर्फ editor/calculation में। सभी load/voltage date/time बने रहते हैं। A4 typography, portrait print और unrelated Daily print page isolation ठीक किए। Monthly Energy तथा Tripping के PDF/JPG/print body में हल्का app-icon watermark।

सभी report JPG high resolution में अपने आप: A4 लगभग 300 DPI, Supply/MVA सीधे 2× canvas, JPEG .98। फोटो preview कायम। VIVO 10BD4K01930007X में WhatsApp default HD किया; दूसरे फोन में यह WhatsApp setting एक बार चुननी होगी। WhatsApp के अंतिम compression पर APK का नियंत्रण नहीं। Full-month/manual-total, दोनों themes, native export और one-page print proof: RELEASE_1.3.87.md और verification/mobile-keys-1.3.87/। कोई नया OCR/SAP upload या recipient message नहीं।

---

## नवीनतम स्थिति — v1.3.86 / code93 — 24 अक्टूबर 2026

sample.png के अनुसार glass header/logo, station-name plaque और रंगीन KPI लागू। Teal में navy/blue, केसरिया में matching warm palette; Total Loss हल्का केसरिया और सफेद text। Daily/Monthly table के Import/Received हरे और Export/Sent coral रंग में अलग। MVA संख्या के पीछे का colored panel दोनों themes से हटाया; watermark/पिछली तारीख/केवल कुल MVA कायम।

दोनों themes के PDF/JPG/print render, VIVO 10BD4K01930007X पर 10 screen checks, 9 native exports और print preview जाँचे। User ने इसी turn में VIVO चुना। Settings persistence कायम; calculations/OCR reading rules में बदलाव नहीं। विस्तृत implementation plan, files और proof: RELEASE_1.3.86.md। नई OCR/SAP transaction या recipient message इस design परीक्षण में नहीं की गई।

---

## नवीनतम स्थिति — v1.3.84 / code91 — 24 अक्टूबर 2026

सेटिंग्स → ऐप की थीम में केसरिया और पुरानी Teal चुन सकते हैं। रंग बिना reload बदलेगा; फोन पर पसंद localStorage + Android Preferences में सुरक्षित है। Teal चुनकर वास्तविक फोन force-stop/cold-start जाँच सफल रही। दूसरा फोन अपनी अलग पसंद रख सकता है।

Header, Daily table, बाकी मुख्य screens और नए PDF/JPG/print में वही थीम। दोनों themes में 10 phone screen checks और Daily/Monthly/Supply/MVA export/print परीक्षण pass; watermark, logo, तारीख और reading calculations कायम। इस appearance release में नई OCR/API/SAP transaction नहीं चलाई गई। विस्तृत बदलाव और प्रमाण: RELEASE_1.3.84.md। APK code91; Android सहित source ZIP और Desktop delivery receipts उसी version की verification directory में।

---

## नवीनतम स्थिति — v1.3.83 / code90 — 24 अक्टूबर 2026

अंतिम थीम: हल्का saffron header और सफेद text; Daily table सफेद/हल्की saffron rows; Monthly, Supply, MVA और print/export में मिलते रंग। Daily/Supply/MVA letterhead में बायाँ icon और नीचे low-opacity watermark थोड़ा अधिक स्पष्ट। Android print preview lifecycle ठीक किया गया।

Daily OCR में पिछली reading केवल “प्रीवियस reading भी पढ़ें” tick करने पर; default current-only। Supply results checked रहते हैं; user uncheck कर सकता है। तीनों OCR में handwriting prompts और original/grayscale evidence सुधरे; Daily suspicious boxes की अधिकतम दो साझा repair calls। गलत/conflicting readings review में रहती हैं।

फोन पर black-grid समस्या सच मिली: rotated source canvas transparent हो गया था। Exact CPU quarter-turn और blank/black pixel guard लगाया; उसी फोटो में फिर स्पष्ट grid और OCR जाँचा। ERP unselected-row shading हल्की की। Supply capacitor की literal close/open टिप्पणी को ON/OFF enum पर प्राथमिकता दी; समय अनुमान से नहीं बदलता।

विस्तृत implementation, file inventory, वास्तविक OCR की सीमाएँ, परीक्षण और वितरण: [RELEASE_1.3.83.md](RELEASE_1.3.83.md)। Daily test19/22 candidate values,3review; ERP12October07:00 test17/20,3review। इन्हें100% सही OCR नहीं कहा गया है। पुराने नीचे के sections में “पिछली+वर्तमान हमेशा पढ़ें” हो तो इस release का explicit checkbox नियम प्राथमिक है।

## नवीनतम Implementation — v1.3.82 / code89 — 23 अक्टूबर 2026

1. MVA image/filename में validated selected-date-minus-one; month/year/leap/historical cases जाँचें।
2. समय और generation timestamp हटाएँ; कार्ड पर सही रिपोर्ट दिनांक दिखाएँ।
3. Supply/MVA header में एक ही bundled app icon, overlap रहित जगह और संतुलित MVA typography रखें।
4. ERP में चुने घंटों के सभी missing equipment/point/reason की read-only सूची, cell jump और correction पर auto-update रखें; accepted/zero/constant नियम सुरक्षित रखें।
5. Phone JPG/filename/image-only handoff व ERP missing/focus परीक्षण, APK assets, channel hash और Android सहित source ZIP/Desktop verify करें।

फाइलें व प्रमाण: [RELEASE_1.3.82.md](RELEASE_1.3.82.md), verification/mobile-keys-1.3.82।

## पिछला Implementation — v1.3.81 / code88 — 23 अक्टूबर 2026

पूरा विवरण [RELEASE_1.3.81.md](RELEASE_1.3.81.md) में है। नीचे के पुराने संस्करणों के status ऐतिहासिक हैं।

1. ERP के operator-reviewed hour groups को cumulative रखें; raw unselected rows पुराने approved data नहीं बदलें।
2. मासिक मौजूदा Amp/voltage fields को provenance, तारीख/समय, coverage और manual-preservation के साथ जोड़ें। 10MVA/legacy 8MVA→1st/2nd mapping पुष्ट है। नया monthly MVA कॉलम नहीं।
3. Daily MVA pair auto-save/cloud/backup; 40→63 auto 2×, manual override; total-only JPG में ऊपर बड़ी तारीख और station header। अगले दिन peak carry नहीं करें।
4. SAP logout को acknowledgement मिलने तक पूर्ण न मानें; late login DOM, native focus, native TXT callback और stale hidden file-input loop ठीक करें। Execute केवल एक बार, current run/result count आवश्यक।
5. चुने फोन 005162713722563C पर APK जाँच; SAP test में Execute guard, business records दोबारा नहीं भेजें। वास्तविक JPEG/PDF, share handoff और monthly UI भी जाँचें।
6. Final build/assets hash, source ZIP ≤20MB (Android/wrapper सहित), public channel download hash और Desktop copy verify करें। Receipts verification/mobile-keys-1.3.81 में रखें।

## ऐतिहासिक अपडेट — v1.3.68 / code75 — 16 अक्टूबर 2026

यह स्थिति नीचे के ऐतिहासिक status से प्राथमिक है। ERP तथा Daily Previous+Present में smart printed-line grid, actual ink centering, बीच से टूटी boundary की जाँच, पूरे cell pixels और मूल/सीधी फोटो का बड़ा comparison लागू और फोन पर जाँचा गया। अस्पष्ट लाइनें चेतावनी में रहती हैं; बेहद सँकरे/गलत खाने confirmation तथा OCR entry दोनों पर रुकते हैं। Auto-grid reset उपलब्ध है।

ERP में पहले चुने1–8घंटे ही उजले/हरे, बाकी rows मंद; चुने घंटों पर6×focus और label; photo-selection के बाद घंटे दोबारा नहीं लिखने पड़ते। Daily में25printed rows/22meters का स्थायी mapping, दोनों readings साथ compare, Difference/MF ऐप की गणना हैं। मूल pixels से एक warp; full-edge crop; retry tiles native size पर—बार-बार resize से बचाव।

अंतिम फोन: Daily2original+2aligned previews,1weak boundary, reset2×22; ERP91/94lines,8selected hours, Oil/MW comparison; दोनों में narrow-cell रोक पास। Saved readings नहीं बदलीं, नए OCR API calls0, SAP transactions0। पहले के camera/recent-photo3sections, monthly PDF/CSV, UFR warning और scan restore सब शामिल हैं। Offline handwritten recognizer की पहले दर्ज सीमा बनी है।

विस्तृत implementation, हर बदली file, tests, limitations और final delivery receipts: [RELEASE_1.3.68.md](RELEASE_1.3.68.md), [ERP सुधार67](RELEASE_1.3.67.md), [मासिक/कैमरा66](RELEASE_1.3.66.md)। अंतिमAPK SHA-256: `19d2f782ec49754172ddf435dffaaa0bb26a3ee1e638d5654b09b83b7dcd6beb`। [अपडेट APK](https://<your-supabase-project>.supabase.co/storage/v1/object/public/updates/kauriram-v1.3.68.apk)। Android सहित source ZIP और reports Desktop के `Kauriram-v1.3.68` folder में हैं; ZIP आकार/hash की receipt `source-package-audit.json` में है।

## 1.3.66 का विस्तारित कार्य — मासिक रिकॉर्ड, UFR और फोटो चयन (16 अक्टूबर 2026)

यह v1.3.66 का ऐतिहासिक status है; final68स्थिति ऊपर देखें। Daily Previous + Present साथ पढ़े जाते हैं; पूरी जानकारी और file-wise बदलाव [RELEASE_1.3.66.md](RELEASE_1.3.66.md) में हैं।

- **मासिक रिपोर्ट:** Asia/Kolkata तारीख के अनुसार अगली पहली तारीख को ऐप खोलने/foreground पर पिछला पूरा महीना तैयार होता है। उपलब्ध Supply दिनों से read-only derived snapshot; missing/incomplete दिन साफ दिखते हैं। अधूरे local source के सामने पहले का saved monthly aggregate सुरक्षित है। Max/min, maximum load और manual overrides नहीं गढ़े/मिटाए जाते। PDF/JPG/print/text/CSV में coverage रहती है; CSV में सभी saved feeder-days और इसी फोन के reviewed events भी हैं।
- **UFR जाँच:** हर तारीख और start time पर तहसील, ग्रामीण (I/Ist), Unwal/UNVAL और गजपुर का मिलान। छूटे feeder का नाम और समय warning में; restoration अलग हो सकती है। कोई event या duration अपने आप नहीं जुड़ता; S/D/B/D नियम वही हैं।
- **पिछली scan:** full-resolution photo और evidence IndexedDB में; छोटा localStorage mirror। Storage failure साफ दिखती है; settings/business records सुरक्षित। Phone पर 13 events और photo फिर खुले; temporary Unwal removal से केवल 17:40 की warning आई और original list लौटने पर हटी।
- **फोन पर monthly export:** सितंबर 13/30 saved, 17 missing; 16 अक्टूबर तक अक्टूबर 6/31 saved, 10 expected days missing। APK से PDF/CSV बनीं। यह पूरा महीना दर्ज होने का दावा नहीं है। Reset/manual dirty guard, loading retry और print coverage audit में सुधारे गए।
- **Offline की वास्तविक सीमा:** baseline Daily 0/44, ERP 23/160। Larger 320×160 PNG tiles के बाद Daily 0/44 (3.538 sec), ERP 21/160 (9.417 sec; 2 temperature estimates सहित)। बेहतर grid से offline handwriting विश्वसनीय नहीं बनी। Daily cloud repeat के तीन cached pages 2.581 sec में 22/44 review values लाए; saved form entries नहीं बदलीं।
- **साझा photo chooser:** तीनों sections में ऊपर बड़ा camera icon/button, नीचे तीन columns में 18 recent-photo thumbnails, pagination और सभी फोटो विकल्प। Android runtime/Android 14 selected-photo अनुमति; चुनी thumbnail का मूल फोटो crop/grid को मिलता है, जरूरत पर HEIF→PNG। Browsing से OCR request नहीं होती। वास्तविक फोन पर तीनों sections पास: camera 95.2 CSS px, grid के ऊपर, overflow 0; ज्ञात फोटो Daily/Supply crop और ERP grid में खुली। Private thumbnails evidence में नहीं रखे गए।

Monthly calendar/coverage, UFR, scan-store tests पास हैं। Portrait PDF की अंतिम visual जाँच पास है; अंतिमAPK/update/Desktop receipts RELEASE_1.3.68.md में हैं।

## 1.3.66 — दोनों ऊर्जा कॉलम और स्पष्ट OCR फोटो (16 अक्टूबर 2026)

यह नया व्यवहार नीचे लिखे पुराने current-only निर्देशों को supersede करता है। **Daily Energy में Previous और Present दोनों कॉलम साथ चुनें और साथ पढ़ें।** 22 मीटरों के44 boxes,8/8/6मीटर के3भाग में; Difference/MF OCR नहीं। सेव Previous से mismatch तथा दशमलव की जाँच होगी, गणना ऐप करेगा।

Daily/ERP की curved mesh अब मूल फोटो से एक composed geometric sampling pass में बनती है। Intermediate crop/rotation lossless, final-size cloud boxes और faint-dot-preserving contrast/sharpen तीनों OCR workflows में image detail बचाते हैं। Supply remarks में पूरा text और enlarged time gutter रहता है। Mobile Daily preview360px तक सीमित है, भीतर scroll और full-screen zoom उपलब्ध हैं। Selected-provider quota पर healthy cloud backup बाकी page लेता है; completed values सुरक्षित रहती हैं।

पूरा implementation plan, हर बदली file, pixel/logic tests, फोन evidence, accuracy सीमाएँ और अंतिम delivery: [RELEASE_1.3.66.md](RELEASE_1.3.66.md)। 1.3.65 का pending काम इसी रिलीज़ में समाहित है।

## 1.3.64 — मुड़ी लाइनों पर पूरा ERP cell सुधार (16 अक्टूबर 2026)

ERP में traced line की बीच की वक्रता अब flattening में भी इस्तेमाल होती है। पहले चार कोनों से होने वाला warp बीच में मुड़ी सीमा छोड़ सकता था। अब चारों curved edges के साथ shared-boundary interpolation, अंदर folding की जाँच और cached edge samples हैं। ERP crop में हर तरफ की 2-pixel कटिंग हटी; सफेद margin tile के बाहर रहता है। नई regression जाँच में 8-pixel झुकी row का ऊपर/नीचे वाला ink अपनी ही row में रहता है। Daily crop और SAP upload logic इस सुधार में नहीं बदले। विस्तृत फाइलवार बदलाव, परीक्षण और अंतिम वितरण: [RELEASE_1.3.64.md](RELEASE_1.3.64.md)।
# Mobile OCR / WebGUI implementation plan

## 1.3.63 — 16 अक्टूबर 2026: ऑटो ग्रिड और Daily की अपनी गणना

मौजूदा 1.3.62 के बाद यह सुधार किया गया है। पूरी कार्य-योजना, बदली files, कारण, tests और accuracy सीमाएँ **RELEASE_1.3.63.md** में हैं।

- ERP: असली printed rows और columns ट्रेस कर हर छोटे खाने की photo सीधी होती है। चार कोनों के साथ भीतर की टेढ़ी लाइनें भी संभलती हैं। फोटो चुनते ही alignment; धुंधली सीमाएँ पीली; बड़ा preview और manual correction उपलब्ध। नई 10-10-2026 photo में 89/94 lines मिलीं।
- घंटों का toolbar ही OCR selection है। 1–8 घंटे एक बार में; दोबारा text box में टाइप नहीं। Daily/Supply/ERP में फोटो चुनने का एक मुख्य विकल्प। बाकी विकल्प जरूरत पर खुलते हैं।
- Daily: सभी पिछली readings भरी हों तो केवल Current का एक column। जिन मीटरों की Previous खाली हो उनके लिए Previous+Current के दो columns; Previous OCR सिर्फ missing meters की। Difference/MF OCR आवश्यक नहीं। ऐप अन्तर, units और loss अपने-आप निकालता है। फोटो में भी Previous अस्पष्ट हो तो review hold।
- मीटर के ज्ञात 0/1/2/3 decimal places prompt में; पिछले form/history से जाँच, अंक या dot गढ़े नहीं जाते। तारीख बदलने पर पिछला photo/grid reset। पहले से भरी Previous सुरक्षित।
- फोन: ERP के आठ घंटे/तीन pages पूरे; पहले fresh scan में quota wait सहित66.587sec, final cached check8.938sec। Daily1column/22Current jobs की वास्तविक scan पूरी; form entries नहीं बदलीं। दोनों scans में कुछ handwritten digits अभी review योग्य हैं; filled count accuracy नहीं। SAP में इस नई photo की entries जमा नहीं की गईं।
- Source: 1.3.62 Supply/AppSavy batch और S/D/B/D semantics सुरक्षित। अंतिम APK1.3.63/code70; hash `b09877aae7508eb61b10e094ed7fc89323b74c3b4728e26f63768e7024a83f62`। वितरण का अंतिम record नीचे/RELEASE file में है।


## 1.3.60 का अंतिम सत्यापन

14 अक्टूबर 2026। अंतिम APK फोन पर स्थापित है और update channel पर प्रकाशित है। Public download का SHA-256 स्थानीय APK से मिला: `7a3b64a1989c583cb414724b160926f76a5d1f6de3f9a6847241d4a1eba90c9d`। वही पूर्ववर्ती certificate/icon और Android code67 हैं।

- Supply की अंतिम APK scan: 2.824 सेकंड, 8 literal time rows, 13 घटनाएँ। तहसील/ग्रामीण/गजपुर/उनवल के लिए अलग 5+15+20=40 मिनट; capacitor150 मिनट। सामान्य trip/cap का समय ऐप जोड़ता है। पुराने S/D और B/D नियम तथा उनकी29/29 regressions सुरक्षित हैं।
- ERP के 07:00–14:00 आठ घंटे एक batch में पूरे: 3/3 हिस्से, 2 cached और एक नया;10.793 सेकंड।160में158reviewमान मिले, जिनमें16तापमान अनुमान हैं।08:00 CUR_GOEL और14:00 LOAD_TF1 अस्पष्ट होने से खाली हैं। यह158सत्यापित actual OCR readings का दावा नहीं। पहले accepted24hours/1344documents नहीं बदले और दोबारा SAP नहीं भेजे।
- Default एक B phase और Oil anchor में18sourceboxes/hour, आठ घंटे144boxes/3requests। Oil/Winding/both का विकल्प है।63MVA में3°C और40MVA में4°C से missing counterpart; फोटो का अंक और अनुमान अलग चिह्नित, SAP Remarks में provenance।
- Daily अंतिम targeted scan: 2भाग/3.770सेकंड, कोई APIerror नहीं। अलग पढ़ाइयों पर Gola current/difference रोके गए और दोनों variants दिखाई देते हैं। कुछ export अंक फिर भी गलत पढ़े गए (15028 बनाम फोटो15078)। इसलिए Daily में फोटो से अंतिम जाँच और सुधार आवश्यक हैं; बची गलतियों को सफलता नहीं माना गया।41–43filled का पुराना count accuracy नहीं है।
- Groq के47.7s minute-reset के बाद retry को केवल1–2s मिल रहा था; बचा page budget देने से recovery ठीक हुई। Regression test अब17s उपलब्ध रहने की पुष्टि करता है। Daily quota reset अलग है; free quota unlimited नहीं।

वितरण पूर्ण: Desktop `C:/Users/Sandeep/Desktop/Kauriram-v1.3.60` में APK, Android सहित **20MB से छोटा** source ZIP और चार विस्तृत MD reports उपलब्ध हैं। Archive में438files और9OCR env entries verified; service-role/build caches excluded। अंतिम hashes `source-package-audit.json` और `desktop-delivery.json` में हैं। USB परीक्षण की screen-awake setting वापस0की गई।


## वर्तमान चरण — 1.3.60 / Android 67

14 अक्टूबर 2026। लक्ष्य: रोज की scan में अनावश्यक calls घटाना, वास्तविक provider limits के बाद उपलब्ध cloud fallback, और meter/feeder की स्थायी पहचान से OCR review बेहतर करना। **Phone acceptance और APK channel publication पूरे; अंतिम facts ऊपर हैं।** विस्तृत file-by-file implementation और evidence सूची [RELEASE_1.3.60.md](RELEASE_1.3.60.md) में है। नीचे 1.3.59 और 1.3.58 की completed checklists ऐतिहासिक हैं।

| क्रम | काम | वर्तमान स्थिति |
|---|---|---|
| 1 | Groq adapter और configured provider क्रम | Source में लागू; selected provider → उपलब्ध Groq/OpenRouter/Gemini, केवल Gemini 3.8 Flash |
| 2 | Minute/daily/shared quota का भेद, bounded retry/cooldown | लागू; known Groq minute reset ≤60s / others ≤20s पर एक retry केवल page के 65s budget में; daily reset पर wait नहीं, abort सुरक्षित |
| 3 | Exact labelled-page cache और targeted retry | लागू; 30 दिन/200 pages/600k characters, successful pages पुनः उपयोग; बदला context/photo और explicit recheck नई scan |
| 4 | Compact versioned station prompts | लागू; local parameter mapping, tuples, grouped feeder IDs; raw OCR से automatic learning नहीं |
| 5 | Daily decimal/history | लागू; saved selected-day +14-day context, operator DP override, exact prior-day current check; mismatch पर hold, history से अंक नहीं भरते |
| 6 | Supply spelling और अलग trip episodes | फोन पर2.824s,8literal timeRows,13events,warningsnone; प्रत्येक4feeders पर5+15+20=40min। UNVAL→unwal→352 |
| 6a | Same-photo time gutter और overlap guard | लागू; trip→अगली restoration; S/D/B/D नहीं बदलते, double counting रोकते; सभी OCR drafts Apply के लिए operator opt-in |
| 6b | Owner-authorized missing temperature estimate | Pure/TXT tests pass; phone 1.057s / एक cached page, 20/20 में एक estimate: TF2 Oil52→Winding48, raw467 retained; upload flags unchanged |
| 6c | Lean ERP cloud default | Source: B phase + Oil anchor, 18 boxes/hour; 8 hours = 144 boxes / 3 pages; actual phone:3/3pages,158/160filled(16estimates),2cached,10.793s |
| 7 | वास्तविक phone Daily/Supply/ERP review-only जाँच | जारी; cached repeat और live request अलग evidence, filled ≠ correct; कोई duplicate SAP upload नहीं |
| 8 | Final APK/channel/source ZIP/Desktop | अंतिम build, signature/hash और publication/delivery audits की प्रतीक्षा |

Supply phone acceptance में अब17:40–17:45,17:50–18:05,18:10–18:30 अलग मिले और capacitor150min है। App इन timings को नई तारीख/फोटो में नहीं भरता। `remarksPhoto.js` का gutter उसी source का enlargement है; `remarksTimeGuard.js` literal pairing और S/D/B/D overlap guard रखता है। सभी draft events पर operator opt-in आवश्यक है।

नवीन owner निर्णय: खाली Oil/Winding counterpart के लिए actual anchor से63MVA±3°C/40MVA±4°C estimate; Oil52→Winding48 का40MVA उदाहरण। Existing actual values नहीं बदलतीं, estimates chain नहीं होते; source/anchor/delta सहित अनुमान का badge और SAPRemarks जरूरी। Pure और TXT tests पास; पिछले 20-box mode के actual phone proof में एक labelled estimate सहित 20/20 मिले। नए 18-box/eight-hour mode की phone जाँच बाकी है। ऐतिहासिक1.3.58 का “gap केवल warning” निर्णय वर्तमान estimate के लिए supersede हुआ।

ERP cloud default 18 boxes/hour (B phase + Oil anchor); Oil→Winding / Winding→Oil / both actual चयन। दोनों temperatures: 20; all phases: 42/44। आठ घंटे: 144 boxes / 3 pages बनाम 160/4।

Daily में strict literal DP/history और retry-conflict checks हैं। तीन cached pages में 43/66 filled accuracy नहीं। Fresh targeted दो pages, 4.155s में Gola 1537132/1537137 और difference 512/517 conflict blank रहे। Export 15028 repeat हुआ जबकि फोटो 15078: manual review जरूरी। ERP 20/20 में एक estimate अलग गिना गया। Local numeric records trailing zero खो सकते हैं, इसलिए operator precision override उपलब्ध है। API premium/free को unlimited न मानें; offline handwriting की वर्तमान सीमा स्पष्ट रहे। Source ZIP में Android जरूरी files और owner-authorized OCR env entries हों; service-role release-side ही रहे।

- [x] Supply phone literal timeline:2.824s,8rows,13events,5+15+20minutes; warningnone; कोईApply नहीं।
- [x] Previous 20-box phone estimate proof और Daily fresh targeted दो pages / 4.155s की conflict/accuracy सीमा दर्ज।
- [x] Final 18-box/eight-hour phone proof और Daily manual review स्थिति दर्ज; 1.3.58 के 24 accepted घंटे / 1,344 documents फिर न भेजें।
- [x] Final1.3.60/code67 APK build/install/assets/signature/hash सत्यापित।
- [x] Channel public hash/manifest और Android सहित <20MB source ZIP audit पूर्ण।
- [x] Desktop delivery/hash और अंतिम reports update; temporary device settings वापस।

---

## नया चरण — 1.3.59 upload-time alignment

1. Fixed64×28 station mesh को photo चुनते ही full-screen दिखाना।
2.2×initial display/1–6×zoom; photo-only translate/scale, view pan और four-corner alignment अलग रखना।
3. समान homography से overlay और source pixels warp; convex/bounds checks और local cancellation।
4. Rectified view में individual column/row lines मिलाना; confirmed arrays OCR को सीधे देना, बाद में auto-snap रोकना।
5. Pure geometry/pixel tests, actual phone touch/zoom/relative photo movement/handoff, no API/OCR/SAP mutation verification।
6. Version1.3.59/code66, signature/hash install check, channel publication और Android सहित <20MBsource ZIP/Desktop।

Geometry, integration, actual phone touch/zoom/handoff और landscape viewport जाँच पूर्ण।Final build/install/32assets भी verified।वर्तमान वितरण status और परिणाम `RELEASE_1.3.59.md` में; नीचे1.3.58का पूरा किया हुआ मूल plan है।

चरण 6 भी पूरा: 1.3.59 update channel/public APK hash verified; Desktop `C:\Users\Sandeep\Desktop\Kauriram-v1.3.59` में APK और Android सहित लगभग 18.02 MB source ZIP, reports तथा screenshots उपलब्ध। अंतिम source और Desktop hash verification क्रमशः `source-package-audit.json` और `desktop-delivery.json` में दर्ज है।

---

पूरा किया गया मूल चरण: **14-10-2026 IST · 1.3.58 / Android code 65**। इसके बाद **1.3.59 / code66** वितरित हुआ; वर्तमान 1.3.60 की स्थिति शीर्ष पर है। उद्देश्य: फोन APK से स्पष्ट OCR review, सही SAP TXT और **Push से accepted result तक automatic flow**; Daily Energy/Supply में अलग उपयुक्त reading rules। पुराने releases की घटनाएँ मुख्य change report के history भाग में हैं।

## लागू प्रक्रिया

1. **फोन का रास्ता ठीक करना:** Capacitor Proxy को async loaders से सीधे return करने का hang हटाना; native HTTP, body parsing, deadline, cancellation और वास्तविक quota/auth/network कारण अलग करना।
2. **Provider चुनना:** Gemini 3.8 Flash, zero-price OpenRouter और offline। Owner-ordered keys/shared station configuration का उपयोग; service-role credential release-side पर ही। सामान्य Daily/Supply Gemini scan में एक request, समानांतर चार-key race नहीं।
3. **ERP grid:** 64 physical columns / 28 time rows, column-wise labelled crops, soft grayscale, contrast, original-photo evidence और 48 boxes/page की सीमा। Reference mode 20 boxes/hour; optional all-phase mode 44 boxes/hour।
4. **सटीक mapping और review:** IDs स्थानीय code में निर्धारित; integer temperature/Amp/kV; photographed MW अलग; source unknown होने पर blank। Estimates पर explicit phase provenance, review/date checks और SAP remarks।
5. **Push automation:** mobile में दोनों hidden command wrappers खोलना, native focus/Enter/F4, सही transaction, actual browser upload, Text(TAB Delimited), Background, Execute केवल एक बार, visible loading और exact result count। Accepted hours को फिर नहीं भेजना।
6. **Daily:** previous/current/optional written difference की अलग long-number grid; खाली printed rows के लिए row weights; decimal/order/difference mismatch पर दोनों meter values review में।
7. **Supply:** multi-feeder trip/restoration का context, UFR/relay type, capacitor run और unresolved text वाला manual preview। पिछली सफल scan बिना नई API call फिर खोलना।
8. **Delivery:** एक अंतिम APK, वही signature/icon, public hash से update-channel verification; Android और जरूरी source के साथ <20 MB source ZIP; विस्तृत docs और Desktop copy। APK अलग artifact है।

## चरण और वास्तविक स्थिति

| चरण | स्थिति / प्रमाण |
|---|---|
| Native bridge, WebGUI open, bounded errors | लागू; Proxy regression और वास्तविक APK evidence |
| Ordered keys, shared OpenRouter, actual quota messages | लागू; Google API 429/403/503 को अलग रखा; नवीन Gemini phone request सफल |
| ERP cloud/offline grids, vertical columns, contrast | लागू; local mapping/range/confidence tests और phone previews |
| Reference phases तथा estimates की provenance | लागू; 20 बनाम 44 boxes/hour; 784-document batch में 336 estimates के remarks SAP ने स्वीकार किए |
| Push से पूरी SAP प्रक्रिया | वास्तविक फोन पर 06:00 की 56 documents batch 42.583s में और 784-document batch स्वतः सफल |
| 12 अक्टूबर accepted data | सभी 24 घंटे / 1,344 documents accepted; अंतिम 168 नए APK से automatic सफल |
| Daily cloud grid | वास्तविक Dots free phone scan 28.338s, 47/66 filled; 34 meter fields और 13 differences। Conflicts पर abstention; Apply नहीं किया |
| Daily offline | वास्तविक फोन 4.189s, 21/66 filled; handwritten numbers के लिए manual correction आवश्यक |
| Supply cloud | 13.028s में 13 source-matched events; preview सुरक्षित, Apply/Appsavy submit नहीं किया |
| Supply offline | 1.184s, 0 reliable events; raw/unparsed text सुरक्षित, invented event नहीं |
| Final build और publication | Final 1.3.58 build/install/32 assets verified; channel publication और Desktop delivery पूर्ण |

## स्वीकृति के नियम

- Scan error या timeout के बाद indefinite spinner नहीं। API ने 429 दिया हो तो उसका quota metric/limit उपलब्ध होने पर दिखे; धीमे नेटवर्क का आरोप नहीं।
- Model की confidence और filled count वास्तविक correctness का विकल्प नहीं। Unreadable/overwritten अंक manual review में रहें।
- Reference mode में केवल पढ़े/स्वीकृत phase से ±1 companion estimates; zero/off zero ही। Estimate को measured data न कहें।
- 132 kV voltage anchor ±1, current ±3 A; 33 kV current ±1 A। वास्तविक 33 kV voltage 31–36 में सुरक्षित।
- 63 MVA temperature 30–60°C, 40 MVA 30–68°C; integer-only। Oil/winding gap max लगभग 3/5°C warning है और मूल अंक नहीं बदलता। अन्य load/current ratios केवल plausibility review हैं।
- MVA की गणना में current और voltage की एक ही side आवश्यक; PF के बिना MW नहीं निकालना। SAP MW को MVA/temperature से न बदलें।
- सही source reading date और चुने fresh hours से 11-column TXT बने। Camera filename की date को measurement date न मानें।
- वर्तमान run के Execute और submitted row count से मेल खाते SAP created-document result पर ही accepted flags। Mixed/error/unknown result और पुराना success page स्वीकार नहीं।
- Final report में assisted diagnosis, unassisted upload, cloud transport success, manual correction और actual accepted documents अलग दर्ज हों।

## अंतिम कार्य सूची

- [x] उपयोगकर्ता के 9.3 MW / 50°C correction और मूल फोटो से बाकी तीन घंटों की review पूरी करें; accepted 21 घंटे दोहराए बिना mobile Push से 168 rows भेजें।
- [x] Final source में section-specific scan cache तथा quota message सहित APK build करें; install, assets/signature/version/hash जाँचें।
- [x] संबंधी targeted checks पूर्ण करें; Daily/Supply की कमजोर handwritten results को सही सीमा के साथ दर्ज करें।
- [x] Final APK update channel पर डालें, published hash जाँचें, source ZIP audit और Desktop delivery करें।
- [x] Release/report/plan में final counts और artifact facts भरें; USB परीक्षण की temporary stay-awake setting वापस रखें।

## पुनः build / जाँच

`npm run cap:sync` → Android Gradle assemble → `scripts/verify_mobile_apk.mjs`। Postinstall script native Enter/F4 patch फिर लगाती है। Targeted tests में SAP hidden command/result count/controller, ERP TXT/phase provenance, cloud grid IDs, station rules, transformer formula, Daily meter pairs, local remarks context और mobile recovery शामिल हैं।

Phone helpers source pixels फोन APK को देते हैं; processing, provider requests और SAP submission फोन में होते हैं। Local tests/parser replays को live model extraction न कहें। Public APK hash verify होने के बाद ही update manifest लिखता है। Source ZIP से service-role credential बाहर रहता है।

## अंतिम वितरण — 14 अक्टूबर 2026

फोन में 1.3.58 / code65; वही APK update channel पर प्रकाशित और phone manifest से सत्यापित। Desktop: `C:/Users/Sandeep/Desktop/Kauriram-v1.3.58/`। Android सहित source ZIP लगभग18MB, APK अलग38.43MB। APK SHA-256: `e9d61f5adb9ca3dd1840a4b4a3efb5350608af48bec85ce33b660e6ecd8bf302`। Source archive का अंतिम hash `source-package-audit.json`/`desktop-delivery.json` में है। सभी24घंटे/1,344SAPdocuments accepted; अंतिम168कीsuccess screenshot और TXT साथ हैं। फोन की temporary USB stay-awake setting0पर वापस है।

### 1.3.63 वितरण और अंतिम परिणाम

वितरण वाला APK फोन में1.3.63/code70 है और update channel पर प्रकाशित है। Public download hash अंतिम APK से समान: `b09877aae7508eb61b10e094ed7fc89323b74c3b4728e26f63768e7024a83f62`। अंतिम Daily cached check0.670sec/तीन pages/22 Current jobs; भरा count13/22 और manual photo review की जरूरत स्पष्ट है। Missing Previous के लिए दो-column adaptive path और per-meter decimal hints सक्रिय हैं। Interrupted ERP scan में पहली page का काम सुरक्षित और केवल बाकी boxes की request होने का controlled test पास। Desktop folder `C:/Users/Sandeep/Desktop/Kauriram-v1.3.63` में APK, Android सहित source ZIP और reports दिए गए हैं। ZIP का hash/आकार वितरण audit में है।

## 16 अक्टूबर 2026 — वैकल्पिक Gemini 3.8 grid selection की वास्तविक फोन जाँच

उपयोगकर्ता की शर्त: फोटो चुनने पर पहले स्थानीय automatic selection; उसी जगह Gemini 3.8 Flash से adjustment का विकल्प **केवल वास्तविक सटीकता लाभ मिलने पर**। इस शर्त के लिए वास्तविक Vivo V2219 के installed APK **v1.3.68 / build75** से चयन की सीमित जाँच पूरी की गई।

तीन bounded requests (primary, secondary, फिर अंतराल के बाद केवल primary) में Gemini ने हर बार **HTTP503 UNAVAILABLE / high demand** लौटाया। यह **429 quota error नहीं** है। कोई geometry proposal नहीं आया, इसलिए सटीकता का लाभ न सिद्ध हुआ, न खारिज। नया Gemini adjustment button या APK बदलाव जारी नहीं किया गया। मौजूदा auto selection और हाथ से adjustment बने हैं।

उसी फोटो पर स्थानीय detector फिर **91/94 boundaries** पहचानता है; 07:00–14:00 के selected hours में **2 review warnings** हैं। Mesh और curved topology valid हैं। अंक पढ़ने/नए SAP upload का परीक्षण इस evaluation में नहीं हुआ। Checked ERP upload-history flags और last scan snapshot अपरिवर्तित रहे।

पूर्ण प्रक्रिया, API समय, सीमाएँ और आगे स्वीकार करने की शर्तें: GEMINI_GRID_SELECTION_EVALUATION_2026-10-16.md। मूल v1.3.68 APK/update channel अपरिवर्तित है; नया source ZIP केवल reports, reproducible evaluation script और packaging support जोड़ता है।

## 17 अक्टूबर 2026 — Gemini selection retry का परिणाम

वास्तविक फोन APK v1.3.68/build75 से Gemini3.8 ने इस बार HTTP200,5329ms में जवाब दिया; एक API request में1358tokens। सुझाए corners से valid mesh नहीं बना। वही local row priors लगाने पर भी candidate असफल हुआ; ये अतिरिक्त controls cached response से चले और0APIcalls हुईं। Original photo पर right-edge row drift और bottom-left TIME cropping concern मिला। Existing auto grid91/94lines और2selected-hour warnings के साथ valid है। इसलिए precision benefit सिद्ध नहीं होने पर नया Gemini button/APK नहीं जारी किया।

Detailed evidence, storage-comparison caveat और implementation changes: GEMINI_GRID_SELECTION_RETRY_2026-10-17.md। Previous16October503 result historical है; आज का successful request अलग dated folder में सुरक्षित है।
## v1.3.69 — पूरा फोटो → Previous + Present ऑटो चयन (17 अक्टूबर 2026)

Daily Energy में अब फोटो चुनते ही पूरे register/logsheet में सिर्फ पिछली और वर्तमान reading के कॉलम ढूँढ़े जाते हैं। पहले दोनों कॉलम का crop हाथ से चुनना जरूरी था। अब फोन की offline printed-heading पहचान और टेबल की असली लाइनों से चयन होता है। इस चरण में कोई cloud API अनुरोध नहीं जाता।

25 printed rows को पहले के 22 मीटरों के क्रम में रखा जाता है। अन्तर, MF और Units के कॉलम बाहर रहते हैं। Final image मूल फोटो से एक sampling pass में बनती है; paired preview में मूल और सीधे किए हुए दोनों बॉक्स साथ देख सकते हैं। टेबल अधूरी या अस्पष्ट हो तो चार कोने हाथ से मिलाएँ। पूरे पेज को बिना पुष्टि दो reading कॉलम मानकर आगे बढ़ना रोका गया है।

अंतिम फोन APK v1.3.69 / code 76 में पूरे पेज का चयन 4,337 ms में हुआ। पूरी energy table और 90° घुमी फोटो भी सफल रहीं। नीचे से कटी table पर manual selection खुला। 29 में से 28 mesh boundaries पहचानीं; नीचे की एक कमजोर सीमा review में है। मीटर 1, 5 और 22 के मूल/सीधे किए दोनों बॉक्स देखकर अंकों के कटाव की जाँच की गई। कोई cloud request नहीं हुई और 22 saved readings नहीं बदलीं। इस selection परीक्षण में SAP upload नहीं किया गया।

साझे ERP screen की regression जाँच में 94 में से 91 lines और चुने हुए 8 घंटे सही रहे। उलटे शीर्षक, बारीक झुकाव, अधूरी/एक से अधिक टेबल, मीटर mapping और मूल pixels के परीक्षण पास हैं। पूरा implementation plan, file सूची, evidence और सीमाएँ RELEASE_1.3.69.md में हैं।

APK: 38,100,453 bytes; SHA-256 827b21e65c46f55d78944188be5afe8a322f91afd0cd8dcbf01f38171af9b452। सभी 32 embedded web assets समान हैं। Heading recognition की 8 सेकंड सीमा UI की प्रतीक्षा रोकती है; native प्रक्रिया पीछे पूरी हो सकती है, लेकिन देर से आया परिणाम लागू नहीं होता। अलग register layout पर manual adjustment आवश्यक हो सकता है। सभी handwriting readings सही होने का दावा नहीं किया गया है।

## वितरण — पूरा

v1.3.69 / code 76 फोन में इंस्टॉल है और station update channel पर प्रकाशित है। Public APK दोबारा डाउनलोड करके SHA-256 मिलाया गया; manifest अंतिम APK की ओर है। URL: https://<your-supabase-project>.supabase.co/storage/v1/object/public/updates/kauriram-v1.3.69.apk । Receipt: verification/mobile-keys-1.3.69/published-manifest.json।

अंतिम manual paired-crop, दो original + दो aligned previews, mobile overflow 0, narrow-cell रोक और 2×22 reset की फोन जाँच भी पास हुई। Evidence: daily-paired-alignment-phone.json और daily-smart-grid-phone.json।

Desktop वितरण: C:/Users/Sandeep/Desktop/Kauriram-v1.3.69 । इसमें APK, Android सहित source ZIP, implementation/change reports और verification receipts रखे जाते हैं। ZIP में आवश्यक source और user-authorized OCR configuration है; build caches और server service-role key नहीं हैं। Size/hash और required-files audit: verification/mobile-keys-1.3.69/source-package-audit.json। Desktop copy hashes: desktop-delivery.json।
## 17 अक्टूबर 2026 — v1.3.70 / code 77: ERP और Daily OCR सुधार

पूरा implementation और evidence RELEASE_1.3.70.md में दर्ज है। अंतिम OCR tile अब curved mesh + perspective mapping से सीधे मूल camera pixels लेता है; flattened preview को दोबारा बड़ा नहीं करता। Daily Previous/Present के 420px wide crops aspect के अनुसार compact paired page में हैं। Targeted retry में साथी reading का फोटो CONTEXT के रूप में बना रहता है।

गायब/null/invalid-format जवाब अधिकतम दो छोटे 16-box requests में स्वतः दोबारा पढ़े जाते हैं, उसी 210-second total deadline में। Provider quota fallback जारी है; सभी providers unavailable हों तो loop नहीं चलता। अधूरे cached answers दोबारा reused नहीं होते। JSON number raw अब चुपचाप null नहीं होता; raw type और decimal safeguards बने रहते हैं। UI attempted/responded/missing/unread/review/estimated counts अलग बताता है।

वास्तविक फोन baseline → revised: Daily 23/44 → 26/44 accepted; बाकी 18 decimal/order/history review में। ERP 154/160 → 156/160 populated, जिनमें 16 तापमान अनुमान हैं; चार currents पर station-ratio guard। सभी 44 Daily और 144 ERP source boxes के जवाब मिले, कोई missing/unattempted box नहीं। यह accepted count है, certified handwriting accuracy नहीं। Groq तथा OpenRouter के dots-3-note-preview:free से सफल responses आए। Saved readings या SAP data परीक्षण में बदले नहीं गए।

Pixel-level curved/manual/grouped-row, full-edge crops, bounded recovery, JSON parsing, paired Daily, partial resume, geometry/header, provider fallback और meter-context tests पास। Final APK फोन में install है: 38,063,316 bytes; SHA256 4b2b69868f261fc6730b69283a59b40b160e14a5bffcc064ffb6b891f7d01c22;32assets identical; वही station signer/icon। Verification directory: verification/mobile-keys-1.3.70/।

## वितरण — v1.3.70 पूरा

अंतिम APK फोन में install है। Update channel पर APK और manifest प्रकाशित हुए; public download का SHA256 स्थानीय APK से मिला। Receipt: verification/mobile-keys-1.3.70/published-manifest.json। APK: https://<your-supabase-project>.supabase.co/storage/v1/object/public/updates/kauriram-v1.3.70.apk ।

Desktop folder: C:/Users/Sandeep/Desktop/Kauriram-v1.3.70 । इसमें APK, Android सहित लगभग18.3MB source ZIP, reports और audit receipts हैं। Server service-role key ZIP/APK में नहीं है। Final phone verification: version1.3.70/code77, mobile overflow0, no busy spinner, Daily और ERP के तीन-तीन complete cached pages reused,0 missing/unattempted boxes।

फोटो में अस्पष्ट या नियम से टकराती readings अभी भी operator review मांगती हैं: Daily18, ERP4। गलत digits को ratio/history से स्वतः बदलना इस release में शामिल नहीं है।

## 18 अक्टूबर 2026 — v1.3.71 की संशोधित कार्ययोजना

इस version का scope: छोटे समूह में कठिन अंक फिर पढ़ना, मिले जवाबों को provider बदलने पर सुरक्षित रखना, बड़ी फोटो जल्दी खोलना, और कटी reading को उसी खाने की भरोसेमंद छपी outline तक कवर करना। विस्तृत per-file विवरण [RELEASE_1.3.71.md](RELEASE_1.3.71.md) में है। नीचे code/local tests और बची वास्तविक फोन/delivery जाँच अलग हैं।

### Code और स्थानीय जाँच — पूरी

- [x] ERP focused retry ≤12 pending boxes; Daily ≤4 paired meter rows, accepted companion केवल चित्र context। पूरे पेज का अनावश्यक दोबारा scan नहीं। Automatic recovery ≤2 requests / 210-second total deadline।
- [x] Cloud provider switch पर readings/manual corrections रखें। Blank retry पुराना value accepted न भरे; conflict में पहले दोनों अंक/models और बाद का attempt अलग रहें। Normal OpenRouter reasoning none, focused low; free-only price caps, cache-policy separation और focused cache bypass रखें।
- [x] उपयोगकर्ता की whole-hour-only पुष्टि लागू रखें। 18:30/19:30/20:30/21:30 के physical rows छोड़कर सही पूरे घंटे पढ़ें; midnight 24 सुरक्षित।
- [x] Verified printed border तक चारों ओर बाहर का crop बढ़ाएँ। अधिकतम 16 pixels / nearest physical spacing का 22%; long rule evidence अनिवार्य। Weak/interrupted lines, isolated digit strokes और wide ink पर अनुमान से expansion न करें। Grouped Daily और narrow peak rows सुरक्षित रखें।
- [x] Original cell outline और flat preview में OCR का वही rectangle दिखाएँ। Original-source single-pass sampling बनाए रखें; अतिरिक्त resize/blur न जोड़ें।
- [x] File input में object URL; camera URI/webPath; recent-photo native URL और version query; URL cleanup। Calibration में canvas का encode/decode round-trip हटाएँ; explicit size cap बनाए रखें।
- [x] `test_grid_outline_coverage.mjs` तथा सात geometry/crop/source/mesh/review/Daily/peak regressions पास। `test_grid_canvas_loading.mjs` में native-size canvas reuse और oversized input की एक bounded resize पास। Focused retry, partial resume, provider fallback, paired Daily, cache और prompt checks पास।

### अब तक वास्तविक फोन प्रमाण

- [x] 8,000,000-byte padded JPEG transport fixture पर चयन का समय 3,294.7 → 2,760.6 ms; output hash समान, 91/94 lines और overflow 0। यह उसी decoded photo की padding fixture है, अलग 8 MB camera resolution का benchmark नहीं। `large-photo-before.json` / `large-photo-after.json` में 0 OCR requests तथा business records unchanged हैं।
- [x] पहली focused ERP retry: 125 → 142/160 populated, 18 review, 15 temperature estimates, पहले accepted values सुरक्षित। `focused-first-summary.json` में Groq/OpenRouter Dots और errors=[] दर्ज हैं।
- [x] बाद की result capture की सीमा दर्ज: OpenRouter provider response deadline, छह missing responses, कोई अतिरिक्त accepted reading नहीं; 142/160 बने रहे। `focused-first-result.json` में प्रमाण है। अलग CDP harness timeout को model accuracy/कुंजी quota का प्रमाण न मानें।

### अंतिम कार्य-योजना और सत्यापन

- [x] पाँच photos की उपलब्ध Daily/ERP table जाँच; incomplete table, manual selection, provider gap और estimates अलग report।
- [x] Whole-box सीमा, sharp source crop, paired Previous/Present और peak-hour physical mapping।
- [x] Offline numeric scan retirement; local grid/printed detection और legacy review सुरक्षित।
- [x] User approval/manual precedence/explicit-zero; raw evidence और estimated phases की पहचान।
- [x] Short Gemini overload retry/cooldown, no automatic all-key probes, unfinished-page fallback।
- [x] Daily internal-dash suggestion with known decimal places; automatic acceptance नहीं।
- [x]119 source files static audit,23 regressions, final APK build32assets identical।
- [x] Final phone approval and actual Gemini scan; business records unchanged and previous scan restored।
- [x] v1.3.71 public APK/hash/manifest verification।
- Source ZIP/Desktop delivery और phone cleanup receipts: source-package-audit.json, desktop-delivery.json और phone-cleanup.json में final verification दर्ज होगी।

## अंतिम समीक्षा — 18 अक्टूबर 2026, v1.3.71 / code78

पाँचों दी गई photos पर उपलब्ध Daily/ERP tables की वास्तविक Android जाँच पूरी हुई। विस्तृत counts, dates, manual alignment, cached pages और limitations [PHOTO_TEST_REVIEW_2026-10-18.md](PHOTO_TEST_REVIEW_2026-10-18.md) में हैं। Full code-path review और बदली फाइलें [CODEBASE_OCR_REVIEW_2026-10-18.md](CODEBASE_OCR_REVIEW_2026-10-18.md) में हैं।

- P3/P4 ERP के चार-चार घंटे:72 actual OCR fields +8 temperature estimates। P5:59 actual +8 estimates;13 review/response gaps। P1/P2 की ERP table फोटो में अधूरी है।
- Daily accepted counts P1=10/44, P2=32/44, P3=31/44, P4=42/44, P5=34/44; बाकी कारण अलग report में हैं। P1 में32 previous-form mismatches हैं। P4 में2 cached pages reuse हुईं। इसे सभी अंक सही होने का दावा न समझें।
- अंतिम APK का Gemini3.8 live scan: P4 के01:00 के18 actual boxes,1 request,0 cache,7.251s,errors0;2 temperatures अनुमान। Evidence: photo-suite/final-gemini-erp/report.json।
- अंतिम Daily test में P2 के3 पुराने OpenRouter pages reuse हुए:0 नई API calls,32 accepted/44;9 internal-dash decimal suggestions अब review में दिखीं। शेष2 order/decimal और1 previous-required। चार कोने manually मिलाए गए। Evidence: photo-suite/final-daily-separator/report.json।
- अंतिम phone approval test: real saved ERP142/160 →153/160, केवल explicit accept के बाद; नया OCR नहीं। Manual correction सुरक्षित,111 approval annotations persisted,180 companion-phase estimates अलग। सात बिना सुझाव के अंक नहीं बनाए गए। Test के बाद पुरानी scan restored; सभी business-record hashes unchanged।

### अंतिम implementation

नई handwritten Offline numeric scan हटाई; local printed-header/grid detection और पुराने Offline records की review/manual correction बनी है। केवल नए provider विकल्प Gemini/OpenRouter/Groq हैं। इसी वजह से native plugin/legacy compatibility files रखी गईं।

Gemini पर automatic all-key countTokens probes हटे। Model requests serialize/deduplicate; overload पर अधिकतम एक छोटी backoff retry, फिर cooldown और अधूरे page का provider fallback। वास्तविक quota-reset hint और ऐप की अनुमानित अगली कोशिश अलग दिखाई जाती हैं। Google server capacity/free quota बढ़ाने का दावा नहीं।

User-approved numeric ? suggestions/estimates आगे जाती हैं और source/provenance बनी है। Explicit Current/MW dash/ON/OFF/S/D/B/D/TRIP=0; unread/cropped cell या temperature/kV पर यह rule नहीं। Manual corrections प्राथमिक हैं।

Daily में known decimal count से मेल खाता internal dash केवल सुझाव बनता है; raw evidence नहीं बदलता। Previous+Present paired columns, stored previous checks, whole-hour ERP mapping और single-pass original-pixel crops बने हैं।

119 source files/346 relative imports की static जाँच में0 issues।23 targeted regression suites पास। Evidence: source-audit.json तथा final-regressions.txt। अंतिम Android build सफल और32 web assets identical। फोन पर version1.3.71/build78 स्थापित और जाँचा गया।

### प्रकाशन और delivery artifacts

APK update channel पर प्रकाशित है; public download का hash स्थानीय APK से मिला और manifest compatibility सत्यापित हुई। APK 3,85,36,880 bytes; SHA256 `67cb14754118d866c9c128cad38eb7c7be12a54c087b48992b39b67cf51b8b50`। [प्रकाशित APK](https://<your-supabase-project>.supabase.co/storage/v1/object/public/updates/kauriram-v1.3.71.apk)।

Android सहित source ZIP: `releases/Kauriram-Codebase-v1.3.71.zip`। Desktop delivery directory: `C:/Users/Sandeep/Desktop/Kauriram-v1.3.71`। Package script20MB सीमा जाँचता है; source audit में required code/tests/reports/Android/OCR env और service-role credential का बाहर रहना सत्यापित होता है। Source package और Desktop copy की वास्तविक size/hash receipts क्रमशः `verification/mobile-keys-1.3.71/source-package-audit.json` और `verification/mobile-keys-1.3.71/desktop-delivery.json` में हैं; archive अपने भीतर अपना hash नहीं रखता।

इस testing batch में नए ऐतिहासिक SAP records नहीं भेजे गए। पूरी तरह कटे/overwritten boxes, तारीख mismatch और provider deadline के कारण बची readings को अनुमान से certified नहीं किया गया। Reviewed suggestions और station-rule estimates वास्तविक handwritten OCR से अलग पहचाने जाते हैं।

## 19 अक्टूबर 2026 — v1.3.72 अंतिम सुधार और सत्यापन

Daily Energy अब कटे दाएँ किनारे वाले register photo में भी छपी “पिछली/वर्तमान” headings और उनकी तीन वास्तविक vertical boundaries से दोनों reading columns चुन सकता है। सभी26 horizontal borders/25 physical rows के ink evidence की शर्त है;22 meter readings से physical खाली rows का mapping अलग बना है। Difference बाहर रहता है। Full-form signature पहले जैसा है; गलत/उल्टे headings,28-row ERP, missing border और multiple matching tables पर अनुमान से चयन नहीं होता। Source photo को extra resize/blur नहीं दिया गया।

वास्तविक फोन: P2 में manual corners की जरूरत समाप्त; heading-led selection 2938ms,29/29 grid lines। Full register P4 में selection 4209ms,29/29 lines; इस photo पर geometric signature इस्तेमाल हुआ। दोनों tests में0 cloud calls, business data unchanged। P2 native printed-heading probe में Previous/Present/Difference सही पहचाने गए। Evidence: final-heading-p2/report.json, final-heading-full-page/report.json, header-probe/printed-headings.json।

काटा पूरा अंक और उसके बगल के खाली कॉलम में लिखा नया अंक अब continuous original context में साथ देखे जाते हैं। दोनों reading columns, पड़ोसी rows, spare area और full-page overview मिलते हैं। Arrow/rewrite proposals source rectangle व कारण के साथ review में रहते हैं; केवल operator acceptance के बाद लागू होते हैं। एक meter का correction स्वीकारने से दूसरे meter के edited/approved values नहीं बदलते। Retry में नया cross-out evidence मिले तो पुराना cancelled digit सुझाव बनकर नहीं लौटता। फोटो/date/source mismatch में पुरानी scan और नए grid का retry merge रोक दिया गया है।

Meter history का pattern स्थानीय diagnostic है: पिछले14 दिनों की actual cumulative readings,≥3 observed daily increments, previous-date match, decimal-place checks, meter reset/gap guards। दूसरे meter से मेल या कई meters से मेल review में बताया जाता है; history से नया अंक या feeder reassignment स्वतः नहीं बनता। कोई extra API token नहीं।

Daily/ERP thumbnail में “बड़ा करें” overlay हटाया; tap, pinch, pan,+/−, reset और available original photo viewer रहे। अंतिम phone tests में overlay labels0, OCR calls0 और reading values unchanged। पूरी मूल photo नए scan के matching calibration से खुलती है; पुराने saved crops किसी दूसरे photo से नहीं जोड़े जाते।

अंतिम automatic-grid Daily OCR: 38/44 accepted fields; 6 review; 52233ms; recorded errors 0, native provider requests 3, cached pages 2। यह filled/accepted count है, सभी handwritten digits की ground-truth accuracy नहीं। Scan date26-09-2026 परीक्षण context है, photo date independently confirmed नहीं। Tap/full-photo zoom पास; business records unchanged और original scan restored। अस्पष्ट correction/arrow पर user review रहता है। Evidence: final-daily-scan-no-reasoning/report.json। पिछली run में38/44 fields मिली थीं; OpenRouter correction response token-limit से अधूरा था। इस छोटे bounded correction JSON के लिए अतिरिक्त reasoning allocation बंद किया गया, original readings सुरक्षित रहीं। पहले failure का प्रमाण final-daily-scan/report.json में अलग रखा है।

17 targeted regression suites पास; correction suite13 groups में source area, no autoaccept, manual/approved preservation और cancellation। Full/cropped original-photo detector tests भी पास। Static source audit 122files/362imports,0issues। Version1.3.72/code79 Android build सफल,32 web assets hash-identical; APK 38064091bytes, SHA256 89ea8d768e2ee0946f7d211f1b286b54b3cb4ebd437834779e16437c31985517।

APK update channel पर publish हुआ और downloaded public APK hash/manifest सत्यापित हैं: [v1.3.72 APK](https://<your-supabase-project>.supabase.co/storage/v1/object/public/updates/kauriram-v1.3.72.apk)। Android सहित updated source ZIP का target releases/Kauriram-Codebase-v1.3.72.zip; Desktop target C:/Users/Sandeep/Desktop/Kauriram-v1.3.72। वास्तविक source size/hash, Android inclusion, server credential exclusion और Desktop copy verification की receipts verification/mobile-keys-1.3.72/source-package-audit.json तथा verification/mobile-keys-1.3.72/desktop-delivery.json में रहेंगी। Archive अपने भीतर अपना hash नहीं रखता।

बदली मुख्य फाइलें: dailyTableDetection.js; dailyCorrectionOcr.js; dailyReadingPattern.js; dailyOcrContext.js; dailyGridOcr.js; ocrCompactPrompts.js; ocrGridRecovery.js; ZoomableImage.jsx; OcrEvidencePreview.jsx; ErpGridCellReview.jsx; OfflineOcrPanel.jsx; version/build files; corresponding correction/history/header/phone tests और package verification। विस्तृत विवरण [RELEASE_1.3.72.md](RELEASE_1.3.72.md)।

## 20 अक्टूबर 2026 — v1.3.73 / code80: किनारे का लाइव ज़ूम, Daily अनुमोदन और MiMo/Supply

### माँग और लागू व्यवहार

1. Daily का auto selection कमजोर फोटो में पूरा न हो तो चार कोने हाथ से मिलाएँ। अब corner पकड़ते/खींचते और line nudge करते समय उसी स्थान का अलग live magnifier खुलता है। इसमें चयन बिंदु बिल्कुल बीच में रहता है; मूल फोटो, grid line और hollow crosshair साथ दिखते हैं। Lens उँगली के विपरीत तरफ रहता है। मुख्य कोने के अंदर अंक/ठोस circle हटाकर छोटा point, ring और बाहर number दिया है;44px touch area है। Shared alignment होने से ERP में भी यही सुविधा है। यह केवल display है, OCR source पर resize/blur नहीं जोड़ता, API call नहीं करता।
2. Daily में नीचे “मैंने तारीख, भरे अंक और दिखे ? सुझाव…” स्वीकार करने पर बिना बदले संख्यात्मक suggestions भी accepted values बनते हैं। अलग हर तीर-check चलाना आवश्यक नहीं। Individual accept भी उपलब्ध है। Edited value और जानबूझकर खाली किए input प्राथमिक हैं; approved zero और literal decimal text सुरक्षित हैं। अस्पष्ट खाली source, nonnumeric text और Difference को नया reading नहीं बनाते। Raw photo, original status, कारण और operator approval time बने रहते हैं। Accepted readings मौजूदा Daily preview/Apply flow से register में जाती हैं; calculations ऐप करता है।
3. TokenHarbor MiMo V2.6 Flash Free जोड़ा। केवल mimo-v2.6-flash:free और https://tokenharbor.ai/v1/chat/completions; image input, strict complete JSON, bounded timeout और cancelled requests का समर्थन। Key .env/build allowlist में है, report में नहीं। Daily, ERP, Supply और Settings में विकल्प; selected provider पर quota/auth/overload आने पर उसी बचे page का उपलब्ध backup। TokenHarbor के paid model पर स्वतः नहीं जाता। Provider सूची के पुराने Daily/ERP guards भी सुधारे।
4. Supply में provider selector, सक्रिय provider/progress और रोकें बटन। Abort/unmount/नई scan के बाद पुराने request का देर से आया उत्तर लागू नहीं होता। Failed attempt पिछली सफल remarks scan को replace नहीं करता। पढ़े literal timeRows अब दिखते हैं, भले पूरा event न बना हो।
5. अलग दिन की कठिन टिप्पणी ने वास्तविक defect दिखाया: AI timeRows पढ़ रहा था पर S/D/B/D events छोड़ रहा था; कभी S/D लेने को restoration बना रहा था। ऐसे missing lifecycle पर उसी photo का सिर्फ एक bounded repair (≤45s, मूल90s budget के अंदर) होता है। साधारण OC/UFR/cap फोटो पर extra request नहीं। Fault aliases normalize होने के बाद filter लगती है। उपलब्ध literal rows पर S/D taken को वापसी मानना रोका गया। स्पष्ट restore न हो तो मौजूदा open B/D/S/D day-end rule, पहले trip से continuous lifecycle और type classification लागू हैं। Day-end वाला समय inferred rule के रूप में चिह्नित है। पुराने SD/BD नियम बदले नहीं गए।
6. उपयोगकर्ता की20अक्टूबर पुष्टि: पहली capacitor entry OFF/Open हो और पहले ON न हो तो दिन के00:00 से OFF तक run। यह सिर्फ capacitor है। स्पष्ट पहले ON हो तो उसी से गणना; पहले अस्पष्ट ON, low-confidence OFF या बाद का duplicate OFF इस नियम से नया run नहीं बनाते। startAssumedMidnight/carryInFromMidnight व literal OFF evidence रखा जाता है। Feeder restore को इस नियम से midnight start नहीं मिलता।

### वास्तविक फोन परिणाम

- Vivo V2219, Android package com.kauriram.energy, v1.3.73/code80 install। चारों corners को actual touch से खिसकाने में lens point/centre और वास्तविक corner समान; line nudge भी पास, horizontal overflow0। Evidence: magnifier/report.json व corner PNGs।
- Saved Daily scan में 22 review candidates; manual correction बचाते हुए 21→43/44 accepted fields। Untouched numeric suggestions register-preview handoff में शामिल; unread value नहीं बनाई। Apply/Save नहीं दबाया, original cache restored। यह approval व्यवहार का test है; गलत अंक स्वयं सही हो जाने का दावा नहीं। Evidence: daily-approval/report.json।
- 12अक्टूबर टिप्पणी: TokenHarbor HTTP200, 29911ms,13events। चार feeders पर UFR17:40–17:45=5,17:50–18:05=15,18:10–18:30=20;40मिनट प्रति feeder। Evidence: final-supply-tokenharbor/report.json।
- 19सितम्बर दूसरी photo: TokenHarbor HTTP200, 14027ms। Capacitor OFF05:00; station carry-in rule से00:00–05:00=300मिनट run। Evidence: final-supply-19-september/report.json।
- 26सितम्बर तीसरी photo: 34890ms, 2 actual calls,4review events। पहले defective run अलग report final-supply-26-september में है; सही rule guard के बाद verified-supply-26-september अंतिम प्रमाण है। Source photo में successful restoration नहीं लिखी; इसलिए ये day-end24:00 वाले station-rule records हैं:

| फीडर | प्रकार | शुरुआत | अंत | बंद मिनट |
|---|---|---|---|---:|
| Goyal Edibles | bd | 02:10 | 24:00 | 1310 |
| Bansgaon Tehsil | bdsd | 02:40 | 24:00 | 1280 |
| Bansgaon Grameen | bd | 05:50 | 24:00 | 1090 |
| Gajpur | bdsd | 05:57 | 24:00 | 1083 |

- ERP19सितम्बर15:00: MiMo का actual image request,14301ms;19/20 fields भरे,1review; इनमें2station temperature estimates हैं। Filled count स्वतंत्र digit-accuracy प्रमाण नहीं। Evidence: final-mimo-erp/report.json।
- Daily MiMo paired scan: 91973ms;41/44accepted,3review; cached pages0। 5 native requests में tokenharbor.ai, api.groq.com इस्तेमाल हुए; correction की जरूरत पर उपलब्ध backup भी चला। Evidence: final-mimo-daily/report.json।
- सभी Supply/photo tests में business-record hashes unchanged और पुराने scans restored। कोई SAP/Appsavy upload या register Save इस परीक्षण में नहीं किया।

### बदली फाइलें और जाँच

| फाइल | बदलाव |
|---|---|
| GridEdgeMagnifier.jsx, gridMagnifier.js, ErpGridAlignModal.jsx | Display-only corner/line magnifier; exact point, finger-safe placement, touch/nudge |
| dailyReadingApproval.js, OfflineOcrPanel.jsx | Explicit bulk/individual acceptance; manual-empty precedence; approval provenance |
| tokenHarborOcr.js, cloudVision.js, ocrProviderPolicy.js, ocrProviderSelection.js | Free-only image request, JSON/error parsing, provider fallback/reset |
| cloudGridOcr.js, dailyGridOcr.js, erpOcr.js | New provider allowed through actual grid scan paths |
| remarksParser.js, remarksComplexRepair.js, remarksTimeGuard.js | Missing complex lifecycle repair, SD-taken restoration guard, first-cap-OFF midnight rule |
| SupplyPosition.jsx, DailyEntry.jsx, Settings.jsx | Provider UI/labels, progress/cancel, literal timed entries |
| vite.config.js, .env, package_source.ps1, verify_source_zip.mjs | Explicit OCR key allowlist/package inclusion, admin secret exclusion |
| package.json/package-lock.json, ocr.js, android/app/build.gradle | Version1.3.73/code80 |

17 targeted suites पास; fault-class suite169/169। New tests: grid magnifier exact centre, Daily approval/manual precedence, TokenHarbor body+fallback, missing-SD repair/aliases/day-end, first-cap-OFF/low-confidence/repeated-OFF guards। Existing UFR, feeder aliases, paired Daily, partial resume, geometry, prompts और S/D/B/D checks पास। Static audit:127source files,373relative imports,0issues।

### Build और delivery

APK:38016333bytes,32web assets hash-identical, SHA256 a372cc927c20e311b5e2d7696b188e77fbb2d3046922cf14097448fe87767c5c। [प्रकाशित v1.3.73 APK](https://<your-supabase-project>.supabase.co/storage/v1/object/public/updates/kauriram-v1.3.73.apk)। Public download hash और update manifest match verified।

Android सहित source ZIP releases/Kauriram-Codebase-v1.3.73.zip; Desktop C:/Users/Sandeep/Desktop/Kauriram-v1.3.73। Exact size/hash व Android/env checks source-package-audit.json में; copied-file hash receipt desktop-delivery.json में; phone settings restoration phone-cleanup.json में। ये receipts verification/mobile-keys-1.3.73 में हैं। Archive अपना hash अपने भीतर नहीं रखता।

Provider reference: [TokenHarbor free model](https://tokenharbor.ai/models/mimo-v2.6-flash:free), [API documentation](https://tokenharbor.ai/docs/api/curl), [rate limits](https://tokenharbor.ai/docs/api/rate-limits)। Free availability/provider quotas लागू हैं; किसी service की स्थायी unlimited OCR guarantee नहीं दी गई है।

## 20 अक्टूबर 2026 — v1.3.74 / code81: TokenHarbor में DeepSeek Free fallback

### लागू बदलाव और क्रम

TokenHarbor के मौजूदा key/env पर दो image-capable free models की निश्चित allowlist है:

1. mimo-v2.6-flash:free — प्राथमिक।
2. deepseek-v4.1-flash:free — MiMo की model-specific quota/capacity, overload, unavailable model, timeout या अधूरे JSON response पर उसी image/prompt का fallback।

Daily Energy, Upload to ERP और Supply Position साझा cloudVision reader इस्तेमाल करते हैं; इसलिए यह model fallback तीनों में उपलब्ध है। अलग DeepSeek key या नया provider चुनना जरूरी नहीं। UI में TokenHarbor/MiMo वाला विकल्प ही चुनें। सफल result में वास्तविक model का नाम रहता है। यह v1.3.73 के single-model TokenHarbor विवरण को आगे बढ़ाता है।

कुल request deadline अधिकतम65सेकंड है; MiMo को अधिकतम30सेकंड देते हुए DeepSeek के लिए समय बचता है। असफल model कम-से-कम30सेकंड, या provider के बताये Retry-After तक, cooldown में रहता है; तब अगला pending page उसे दोबारा नहीं भेजता। अवधि बीतने पर फिर कोशिश हो सकती है। पहले पूरे पढ़े page दोबारा नहीं भेजते। Prompts/photo crops और station reading rules नहीं बदले, नए history tokens नहीं जोड़े।

स्पष्ट shared account/IP quota+reset या invalid/unauthorized key दोनों models को प्रभावित करते हैं; ऐसी स्थिति में उसी key से दूसरा model नहीं मारते, बाहर का मौजूदा Groq/Gemini/OpenRouter provider fallback काम सँभालता है। Paid model ID allowlist के बाहर है; अपने-आप paid endpoint/model इस्तेमाल नहीं होता। अस्पष्ट अंक का गलत होना सिर्फ model बदलने से निश्चित रूप से हल होने का दावा नहीं है; review और station validation बने हैं।

### वास्तविक APK परीक्षण

- Vivo V2219, package com.kauriram.energy; installed v1.3.74/code81।
- फोटो IMG_20260919_154914.jpg, date19सितम्बर2026, केवल14:00 ERP row; auto-selection लगभग4753ms, selection के लिए cloud request0।
- Test ने केवल पहली MiMo request पर नियंत्रित503 busy दिया। **वास्तविक MiMo quota खत्म होना इस test का कारण नहीं था।** उसके बाद फोन के native network से DeepSeek की असली image request हुई और HTTP200 मिला।
- OCR 7947ms में पूरा; 20/20 fields भरे। इनमें18 photo-extracted values और2 मौजूदा station-rule temperature estimates हैं। Field count को स्वतंत्र handwritten digit-accuracy प्रमाण न मानें।
- स्रोत और पूरी details: verification/mobile-keys-1.3.74/deepseek-fallback/report.json; nested erp-scan/report.json और grid/request-preview/result images।
- कोई SAP Push, register Apply या Save नहीं; business record hashes समान और पिछला saved scan restored।

### बदली फाइलें और सत्यापन

| फाइल | परिवर्तन |
|---|---|
| src/lib/tokenHarborOcr.js | Free-only model allowlist, injected reader factory, same-photo fallback, reserved deadline, model cooldown और shared-account guard |
| scripts/test_tokenharbor_ocr.mjs | MiMo503/429/timeout → DeepSeek, same image, cooldown expiry, paid ID rejection, auth/account stop, cancel और बचा deadline |
| scripts/mobile_tokenharbor_fallback_verify.mjs | फोन के actual APK में controlled MiMo busy + real DeepSeek photo scan; no business mutation checks |
| scripts/verify_source_zip.mjs | Phone fallback test delivery archive में अनिवार्य |
| scripts/finalize_v74_docs.mjs | Evidence/hash assertions के बाद यह detailed release record और plan/report update |
| package.json/package-lock.json, src/lib/ocr.js, android/app/build.gradle | v1.3.74/code81 |

TokenHarbor model tests, cross-provider fallback और omission/grid recovery tests पास। Provider test में completed pages, known-reset cooldown, cancellation और same-page backup भी पास। Source audit127files/373relative imports,0issues। v1.3.73 के17 suites और तीन Supply dates के actual phone proofs पिछले खंड में हैं।

### Build, चैनल और delivery

APK 38005511bytes; 32 web assets build से hash-identical। SHA256: ce91af02c40011c3ebae55bff1d0d0f13c3b9d84dfde9112b780b7226ef7164e। [प्रकाशित v1.3.74 APK](https://<your-supabase-project>.supabase.co/storage/v1/object/public/updates/kauriram-v1.3.74.apk)। Public APK download और update manifest का hash जाँचा गया। App update channel पर v1.3.74 उपलब्ध है।

Android सहित source: releases/Kauriram-Codebase-v1.3.74.zip; Desktop C:/Users/Sandeep/Desktop/Kauriram-v1.3.74। Final exact ZIP size/hash और10OCRenv checks source-package-audit.json, Desktop copied hashes desktop-delivery.json, phone setting restoration phone-cleanup.json में हैं; receipts verification/mobile-keys-1.3.74 में हैं। Service-role JWT source/APK में नहीं जोड़ा; वह केवल publication process में इस्तेमाल हुआ।

संदर्भ: [DeepSeek Free model/image input](https://tokenharbor.ai/models/deepseek-v4.1-flash:free), [MiMo Free model](https://tokenharbor.ai/models/mimo-v2.6-flash:free), [TokenHarbor limits](https://tokenharbor.ai/docs/api/rate-limits)। Free availability/account limits provider के अनुसार हैं; fallback shared quota को unlimited नहीं बनाता।

## 21 अक्टूबर 2026 — v1.3.75 स्वतंत्र ऑडिट और साफ मोबाइल स्क्रीन


- ERP/Daily printed-grid detection मजबूत; desk shadow और missing name-border संभले। Original image sampling बरकरार; unreliable180° auto feature शामिल नहीं।
- Supply handwritten aliases, groups, alarm, Cap/Bank और literal S/D return/cascade handling सुधरी। Assumed24:00 से AppSavy restoration नहीं जाती।
- Settings में searchable यूज़र मैनुअल और OCR status/logs; मुख्य screens और बटन उपयोग के क्रम में सरल।
- रिपोर्ट export PDF/JPG; Supply में direct WhatsApp भी।
- TokenHarbor: DeepSeek Free primary → MiMo Free fallback।

वास्तविक फोन पर अलग दिन,8-hour ERP batch, चारों रिपोर्ट के8 exports जाँचे। संदिग्ध readings और clipped photo का manual review आवश्यक है। पूरी जाँच/बदली फाइलें: ARGON_OCR_REVIEW_2026-10-21.md।

APK 38564044bytes; SHA256 996130a41f276b6bb770308d5306c4240a8222ef4908a81f269f5b79d73e68d8। चैनल प्रकाशित; source ZIP/Android Desktop folder Kauriram-v1.3.75 में।


चार मुख्य सुधार और उनकी सीमाएँ, नौ original photos की table, अलग दिनों के actual APK scan और 197+169 checks का विस्तृत record [ARGON_OCR_REVIEW_2026-10-21.md](ARGON_OCR_REVIEW_2026-10-21.md) में है।

Implementation क्रम पूरा: baseline → measured grid fixes → remarks/push guards → simple UI/manual/monitor → phone/live OCR → final APK/public hash → Android source/Desktop receipts। कोई fake SAP/AppSavy upload नहीं किया। Phone business hashes/cache और original awake setting सुरक्षित रहे।


## v1.3.76 — 23 October 2026


## Implemented
- Supply OCR warnings now show equipment names, times and the missing/unclear information. Literal unread remarks retain their equipment scope and quote. An unknown name is explicitly identified as unknown.
- Warnings remain visible even when no complete event could be produced. Unselected review events are listed by equipment and time.
- Daily Energy, Supply Position and Upload to ERP each have one photo entry. Camera/gallery/recent photos open inside that entry.
- Actions follow date/photo, alignment, OCR, review, reading table, save/export/upload. SAP login details start collapsed.
- One Export button opens PDF/JPG in Daily/Supply, or TAB-delimited .txt in ERP. Supply's direct WhatsApp button remains.
- ERP text export does not mark hours as uploaded.
- Every Auto-Upload refreshes the authenticated SAP session once: login if needed → logout → login again → upload. An already open upload form cannot bypass the refresh; a per-run flag prevents a logout loop. The previous stored OFF setting cannot disable this sequence.

## Office-phone video and SAP correction
The supplied VID-20261022-WA0103.mp4 shows Variant Name / Screen Assignment being mistaken for the upload form because it also contains “Select upload file”. Variant screens are now rejected. The driver resolves actual radio controls instead of clicking separate SAP hotspot labels. Live SAP uses sibling labels for Measuring Point Reading and Background; their stable SAP radio identities are supported. Open File temporarily replaces the form, so the driver continues through that page and recognizes its UpDownDialogChoose confirmation button.

## Verification and limits
- Local mobile-size UI: all three sections have one photo entry and one Export trigger, formats hidden until opened, correct stage order and no page overflow. Equipment warnings verified with zero complete events.
- Supply timing/UFR rules, unknown equipment warnings, SAP result-count guard and source integrity passed.
- VIVO 10BD4K01930007X: real SAP navigation, F4, file selection/confirmation and TAB format reached the guarded preparation-complete state. Execute was deliberately disabled; no measurement records were written or resent. User confirmed this VIVO already uploads successfully.
- The office phone from the video was not independently operated in this test. Its final SAP result must be checked after updating that phone. This release does not claim new OCR accuracy measurements or fresh multi-day OCR scans; the extraction/grid algorithms were retained from v1.3.75.

Version: 1.3.76 / Android code 83. All ADB actions explicitly targeted the VIVO serial above.

Actual VIVO export proof: 8 PDF/JPG files written and signature-checked; outgoing share intercepted. No Save/Push clicked during UI testing.

APK: 38080062 bytes; SHA256 a6a5179f10c36f6d1737813ab4f17719ede8f2bdef2b007dd53457e0522e591e; 32 bundled web assets match dist.

Proof: verification/mobile-keys-1.3.76/{browser-ui/report.json,clean-ui/report.json,sap-phone/report.json,sap-controls-test.json,apk-verification.json}.


## v1.3.77 — 23 October 2026


Includes the complete v1.3.76 UI/SAP changes below plus the screenshot correction:

- Recognize SD/BD without a slash, as well as S/D and B/D.
- Explicit high-confidence same-feeder SD taken → SD returned pairs form reviewed shutdown drafts locally. Gajpur 11:02–11:32 = 30 minutes is retained separately from Bansgaon Grameen OC 03:50–03:58 = 8 minutes.
- SD returned is excluded from ordinary trip pairing, removing the false “trip not found” warning.
- Ambiguous/missing endpoint, low confidence, preceding trip/BD lifecycle and duplicate checks remain guarded. No automatic approval or business upload was added.
- Screenshot regression and existing complex S/D/B/D, UFR and timing tests passed. This is a regression using the screenshot’s literal entries, not a fresh model scan of the original logsheet.



## v1.3.78 — 23 October 2026

Includes all v1.3.76 and v1.3.77 changes (see their reports): named incomplete Supply warnings, single photo/export controls, SAP exact controls/file-dialog confirmation, mandatory per-upload login→logout→login, and SD without slash / Gajpur 11:02–11:32 screenshot regression.

## Supply events across phones
Root cause: remarksEventsStore explicitly stored reviewed events LOCAL-ONLY. Only aggregated Supply feeder boxes were mirrored to Supabase. Waiting could never transfer that local list.

Reviewed event records now travel inside the existing supply_days JSON payload, with their own savedAt. No new database table is required. Save/Edit/Apply triggers a push; startup and reconnect retry old local lists. Visible apps refresh every 60 seconds and when returning to foreground. A cloud-imported event record notifies the open Supply screen. Event deletes carry an empty versioned list, preventing old lists from reappearing. Envelope merges preserve newer cloud Supply data and newer event lists against stale local pushes. Draft OCR that has not been approved is not synchronized.

Install v1.3.78 on all station phones. Earlier APKs do not understand the event envelope and cannot show synchronized event lists. Internet, same station and an approved/saved event are required. Offline changes retry at the next successful sync. Same-date simultaneous editing still follows record timestamps; this does not provide collaborative per-event conflict merging. Backend permissions/connectivity failures still require a successful retry.

## Validation
- Pure two-device cloud-envelope regression: newer Supply and event timestamps, stale/legacy local push, deletion propagation, no resurrection.
- Screenshot regression: Gajpur SD 11:02–11:32 =30min and Bansgaon OC 03:50–03:58 =8min remain separate; no false ordinary-trip warning for SD returned.
- Existing complex S/D/B/D and UFR/timing rules retained and tested.
- v1.3.77 installed VIVO QA: one photo entry per section, export formats PDF/JPG, 8 native export files signature-checked; no outgoing share or business Save/Push. The v1.3.78 sync change requires a second updated phone for final end-to-end confirmation; no second phone was operated, following the user's VIVO-only instruction.
- SAP preparation was checked on VIVO to file confirmation/TAB format with Execute disabled. Office-phone final upload and simultaneous multi-device SAP login remain to be confirmed on the affected device. No business measurement was resent.

Android versionCode 85. Target device: VIVO 10BD4K01930007X only.


## v1.3.79 — 23 October 2026

Supply WhatsApp now shares a JPG image only. The WhatsApp text generator, text deep link and clipboard handler have been removed from Supply Position. The native StationShare plugin sends ACTION_SEND image/jpeg with EXTRA_STREAM and URI read permission directly to WhatsApp (Business fallback, then image chooser if neither is installed). It never attaches EXTRA_TEXT. PDF/JPG exports remain under one Export button. Web uses file sharing or a JPG download. No message is automatically sent to a recipient.

Includes all v1.3.78 changes below. Final Android versionCode: 86.

## Included sync and earlier corrections

Includes all v1.3.76 and v1.3.77 changes (see their reports): named incomplete Supply warnings, single photo/export controls, SAP exact controls/file-dialog confirmation, mandatory per-upload login→logout→login, and SD without slash / Gajpur 11:02–11:32 screenshot regression.

## Supply events across phones
Root cause: remarksEventsStore explicitly stored reviewed events LOCAL-ONLY. Only aggregated Supply feeder boxes were mirrored to Supabase. Waiting could never transfer that local list.

Reviewed event records now travel inside the existing supply_days JSON payload, with their own savedAt. No new database table is required. Save/Edit/Apply triggers a push; startup and reconnect retry old local lists. Visible apps refresh every 60 seconds and when returning to foreground. A cloud-imported event record notifies the open Supply screen. Event deletes carry an empty versioned list, preventing old lists from reappearing. Envelope merges preserve newer cloud Supply data and newer event lists against stale local pushes. Draft OCR that has not been approved is not synchronized.

Install v1.3.78 on all station phones. Earlier APKs do not understand the event envelope and cannot show synchronized event lists. Internet, same station and an approved/saved event are required. Offline changes retry at the next successful sync. Same-date simultaneous editing still follows record timestamps; this does not provide collaborative per-event conflict merging. Backend permissions/connectivity failures still require a successful retry.

## Validation
- Pure two-device cloud-envelope regression: newer Supply and event timestamps, stale/legacy local push, deletion propagation, no resurrection.
- Screenshot regression: Gajpur SD 11:02–11:32 =30min and Bansgaon OC 03:50–03:58 =8min remain separate; no false ordinary-trip warning for SD returned.
- Existing complex S/D/B/D and UFR/timing rules retained and tested.
- v1.3.77 installed VIVO QA: one photo entry per section, export formats PDF/JPG, 8 native export files signature-checked; no outgoing share or business Save/Push. The v1.3.78 sync change requires a second updated phone for final end-to-end confirmation; no second phone was operated, following the user's VIVO-only instruction.
- SAP preparation was checked on VIVO to file confirmation/TAB format with Execute disabled. Office-phone final upload and simultaneous multi-device SAP login remain to be confirmed on the affected device. No business measurement was resent.

Android versionCode 85. Target device: VIVO 10BD4K01930007X only.

