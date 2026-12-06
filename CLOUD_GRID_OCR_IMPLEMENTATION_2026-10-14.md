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

## नवीनतम एकीकृत स्थिति — v1.3.82 / code89 — 23 अक्टूबर 2026

इस release में report-date/display और ERP coverage सुधार हैं: MVA की तारीख/filename Daily Energy की चुनी तारीख से एक दिन पहले; बिना समय/Generated timestamp केवल कुल MVA। MVA और Supply header में छोटा local app icon और MVA का संतुलित text-size। कोई नया OCR/AI या SAP production upload नहीं। [RELEASE_1.3.82.md](RELEASE_1.3.82.md) में विवरण है।

इसके साथ ERP hourly grid के छूटे boxes का equipment/reading/point/reason सहित पूरा selected-hour विवरण और उसी input पर jump/fill feedback जोड़ा गया है। यह diagnostic केवल मौजूदा values देखता है; कोई OCR quota या नई reading inference नहीं लगती।

## पिछली एकीकृत स्थिति — v1.3.81 / code88 — 23 अक्टूबर 2026

[RELEASE_1.3.81.md](RELEASE_1.3.81.md) में अंतिम implementation और verification विवरण है। पहले के smart grids, native-pixel crops, hourly/half-hour separation, approved estimates, provider fallback, S/D/B/D और capacitor नियम इस release में बदले नहीं गए। नया live AI OCR batch इस monthly/MVA/SAP कार्य का हिस्सा नहीं था।

Reviewed ERP chunks से वर्तमान monthly Amp/voltage fields तारीख/समय सहित जुड़ते हैं; missing hours को शून्य नहीं माना जाता। Daily Energy का अलग total-MVA JPG सबसे ऊपर बोल्ड तारीख/नीचे station header के साथ है; मासिक रिपोर्ट में नया MVA कॉलम नहीं। SAP में native file callback और सही server-path detection से Android gallery/hidden-input stall हटाया गया है। अंतिम फोन केवल 005162713722563C; evidence और APK/source/channel/Desktop receipts verification/mobile-keys-1.3.81 में हैं।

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
# Mobile grid OCR — implementation और वास्तविक जाँच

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


## 1.3.60 — Shared cloud adapter, cache और station memory

14 अक्टूबर 2026 · **कार्यरत 1.3.60 / Android67**। अंतिम phone परिणाम और APK channel publication ऊपर हैं। [RELEASE_1.3.60.md](RELEASE_1.3.60.md) इस चरण का विस्तृत change/evidence record है। नीचे 1.3.59 alignment और 1.3.58 OCR/SAP के परिणाम ऐतिहासिक आधार हैं; नए build की सफलता का विकल्प नहीं।

### Request का नया रास्ता

Calibrated source boxes → compact versioned prompt → exact page-cache lookup → selected cloud provider → availability failure पर configured Groq/OpenRouter/Gemini क्रम → strict response parser → local range/pair/history checks → editable review। Gemini केवल3.8Flash; OpenRouter paid route नहीं। Offline manual विकल्प बना है। वास्तविक provider/model और fallback रिकॉर्ड होते हैं।

`ocrProviderPolicy.js` minute tokens, daily account quota और shared upstream error को अलग रखता है। Known Groq minute reset पर ≤60s, अन्य provider पर ≤20s का एक retry केवल 65s page deadline में wait और request का budget बचने पर; daily reset की प्रतीक्षा नहीं। अन्यथा cooldown/fallback। Cached cooldown हर page पर exhausted provider को फिर नहीं मारता। Abort/invalid JSON पर blind provider rotation नहीं। Header/reset hints बने रहते हैं; unknown retry समय केवल अगली जाँच है।

`ocrPageCache.js` SHA-256 में image bytes, prompt और selected provider शामिल करता है। Cache30दिन/200pages/600kcharacters तक है, raw photo/key persist नहीं करता। बदला crop, preprocessing या context नई key बनाता है। Targeted review retry cache bypass करता है; पहले successful pages partial result में सुरक्षित रहते हैं। Cached answer की correctness अब भी फोटो से जाँची जाती है।

### छोटे prompts और Daily पहचान

`ocrCompactPrompts.js` में `KAURIRAM/2` context और `[ID,text,confidence]` tuples repeated JSON text घटाते हैं। ERP hour/column/parameter identity code में रहती है; temperature/MW/MVA को model से guess नहीं कराते। Full chat history की जगह meter ID/name/direction/MF/decimal-place/prior-day-current का छोटा संदर्भ भेजते हैं। Character counts को exact token savings नहीं कहते; image token cost अलग है।

`dailyOcrContext.js` saved selected-day तथा पिछले14दिन के records से precision संकेत निकालता है; operator0–6DP override कर सकता है। केवल ठीक पिछले दिन की current previous anchor है। Missing history unknown रहती है। Numeric storage trailing zeros खो सकती है। Strict literal decimal-place या prior-day mismatch reading रोकता है; कोई missing dot/digit history से नहीं बनाया जाता। Targeted retry में दो confident अलग अंक मिलें तो recheck-conflict कायम रहता है। Existing previous/current/written-difference checks साथ लागू हैं।तीन cached pages के 43/66 filled fields correctness का प्रमाण नहीं। Fresh targeted दो pages, 4.155s में Gola 1537132→1537137 तथा 512→517 conflicting readings blank/review में रहीं। Export 15028 repeat हुआ लेकिन फोटो 15078 है; agreement भी accuracy नहीं, manual review जरूरी है। Raw model reply से स्थायी नियम अपने-आप नहीं सीखते।

### Supply spelling और episode boundaries

Stable alias **UNVAL / Unwal / उनवल → unwal → Appsavy352** है। Tehsil346/Grameen343 और अलग10MVA variants अलग हैं; ambiguous नाम auto-map नहीं होते। Shared episode का `feederIds` array local code प्रत्येक feeder के event में बदलता है। Restoration/held पर episode बंद; अगला trip नया event। UFR trip और scheduled testing/rostering अलग प्रकार हैं।

Owner-confirmed12Oct उदाहरण: **17:40–17:45 (5),17:50–18:05 (15),18:10–18:30 (20):40min**। नवीन installed APK/Groq phone result2.824s में8literal timeRows और13events/warningsnone है:चारfeeders×तीनUFR तथा capacitor150min। बीच का18:05 अब सही मिला। प्रमाण `verification/mobile-keys-1.3.60/supply-groq-phone.json`। ये source-specific times हैं, production fallback constants नहीं।

`remarksPhoto.js` उसी फोटो के time gutter को बड़ा रखता है; उसे independent evidence न कहें। `remarksTimeGuard.js` explicit trip→अगली successful restoration pair करता है; unclear/missing times नहीं बनाता। S/D/B/D events unchanged रहते हैं; overlapping literal trip double-count रोकने के लिए review में रुकता है। सभी OCR draft events operator opt-in के बाद ही Apply हो सकते हैं।

### Missing temperature: owner-authorized estimate

नवीन user निर्देश पर `applyStationTemperatureEstimates` एक actual Oil/Winding anchor से **केवल खाली** counterpart बनाता है।63MVAgap3°C,40MVAgap4°C; Oil−gap=Winding और Winding+gap=Oil।40MVA Oil52→Winding48। Actual pair नहीं बदलता, uncertain/estimated anchor उपयोग नहीं होता, old derived value recalculates और estimates chain नहीं होते। Integer/range guards; `temperature-estimated`, source reference/delta और SAPRemarks में estimate बचता है। Pure तथा TXT end-to-end tests pass। पिछले 20-box mode के actual phone, एक cached page / 1.057s में 20/20 review fields थे: TF2 Winding 48 estimate (Oil 52 anchor), raw 467 सुरक्षित और upload flags unchanged। यह नीचे1.3.58 के historical no-temperature-estimation निर्णय को वर्तमान release में supersede करता है। ERPcached19/20 से20/20 में **एक estimate**,20actual OCR नहीं।

Cloud UI default अब reference B + Oil anchor है: 18 boxes/hour। Oil→Winding, Winding→Oil या दोनों actual चुनें। Both-temperature में 20; all phases में 42/44। Eight-hour lean manifest: 144 boxes / 3 pages (max 48), previous 20-mode: 160/4। Source-count/test evidence मौजूद है; final 18-box/eight-hour phone verification पूरी:3/3pages,158/160reviewfields,16temperatureestimates; दो अस्पष्ट readings खाली।

### Acceptance और evidence

Final phone tests में live request/cache hit, model/provider, elapsed time, unread/conflicted fields और actual timestamps अलग दर्ज हों। Supply middle interval/grouped feeders तथा previous 20-box temperature estimate की phone पुष्टि पूरी है; final 18-box/eight-hour phone proof और Daily unresolved manual review बाकी है। Daily filled count को accuracy न मानें। ERP review-only check में पहले से accepted24hours/1,344SAPdocuments दोबारा न भेजें। Final APK/public manifest/sourceZIP/Desktop audit के facts आने पर [RELEASE_1.3.60.md](RELEASE_1.3.60.md) और मुख्य report में final status भरा जाएगा।

---

## 1.3.59: पहले photo को blank mesh से मिलाएँ

ERP photo अब पहले `ErpGridAlignModal` में full-screen खुलती है।64column/28row mesh, numbered perspective corners, photo-only scale/slide, separate1–6×view zoom/pan और enlarged rectified line editing हैं। `erpGridAlignment.js` का वही projective map SVG preview तथा bilinear pixel warp में लगता है। Photo pose को inverse करके corners original source pixels में बदलते हैं; viewport zoom output geometry नहीं बदलता।

Confirmed calibration में `manualGrid:true` है। OCR के समय `localGridCellRect` इन्हीं xs/ys boundaries को लौटाता है; auto tracing दोबारा नहीं होती। सारे providers shared calibrated crop उपयोग करते हैं। Photo alignment कोई model request नहीं करता। Exact phone evidence `verification/mobile-keys-1.3.59/grid-alignment-phone.json` और screenshot files में है; phone verification सफल है: exact line edits retained, touch/scale/pan/reopen तथा portrait/landscape footer checks passed; कोई OCR call/SAP resubmission नहीं। नीचे1.3.58की OCR/provider functionality का आधार विवरण है।

1.3.59/code66 APK फोन पर installed, update channel पर प्रकाशित और public hash verified है। APK, Android सहित लगभग 18.02 MB source ZIP और विस्तृत reports Desktop के `Kauriram-v1.3.59` folder में उपलब्ध हैं। अंतिम वितरण के प्रमाण `verification/mobile-keys-1.3.59/source-package-audit.json` तथा `desktop-delivery.json` हैं।

---

14 अक्टूबर 2026 · **1.3.58 / Android build 65**। यह दस्तावेज पुराने32-box/R-only/phase±2 विवरण को supersede करता है। पुराना विवरण verification/CLOUD_GRID_1.3.56_HISTORY.md में है।

## ERP grid और तस्वीर

केवल table crop करें: TIME से capacitor B, ऊपर01:00 से नीचे24:00।64physical columns और28time rows में half-hour rows भी हैं। Guides printed lines से मिलाकर पुष्टि करें। Local printed-rule tracing झुकी line के आसपास cell boundary चुनती है; source photo evidence सुरक्षित रहती है।

हर box का fixed ID जैसे h13_c15 है; feeder/time mapping code तय करता है। Prompt केवल literal raw/confidence माँगता है। Unknown/duplicate/missing IDs, weak/overwritten अंक और unsupported decimal review में खाली रहते हैं। TF1 WIND11/OIL16/MW17/MVA18 औरTF2 WIND20/OIL25/MW26/MVA27 अलग चिन्हित हैं। MVA source column SAP MW में नहीं जाता।

Reference mode में operator साफ R/Y/B चुनता है: **20boxes/hour**; सभी actual phases में44/hour। Multi-hour pages में उसी physical column की readings लम्बवत हैं। Max48boxes/page; चार घंटे reference में80boxes/2pages, सभी phases में176/4pages। Single-hour compact contact sheet है। Targeted retry केवल blank boxes/alternate phase/source view पढ़ता है।

Soft grayscale luminance0.299R+0.587G+0.114B; contrast128+(gray−128)*(1+contrast/100)। Default+20%, slider0–40%; original view उपलब्ध। Faint dots बचाने के लिए intermediate gray रखे हैं। Enlargement खोई ink नहीं बना सकती। बड़े labelled cells, white margin और source aspect ratio सुरक्षित हैं।

## Provider और समय सीमा

Gemini chain केवल authorized gemini-3.8-flash। सामान्य Daily/Supply में एक request और bounded sequential fallback; चार-key race हटाई। OpenRouter Dots free first/Gemma free fallback, max_price prompt/completion zero, reasoning none। Shared pool429 और account/auth errors अलग हैं। चुना provider बना रहता है।

Cloud grid210s कुल budget, प्रति request65s, cancellation और completed pages का partial result। पहली page failure को सफलता नहीं कहते। Cached scans ERP/Daily तथा cloud/offline के अलग keys में हैं; बिना API पुनः review खुलती है।

## Phase और स्टेशन checks

Reference mode के companion phases deterministic reference−1/+1 **estimates** हैं। Zero/off पर zero; unread anchor से कुछ नहीं भरता। Actual mode में पढ़े R/Y/B सुरक्षित; missing phase blank। APK provenance और SAP Remarks में Estimated from … phase (+/-1) रहता है।

| नियम | व्यवहार |
|---|---|
|132kV voltage|123–146; साफ reference±1|
|132kV current|reference±3A|
|33kV voltage|फोटो में लिखे31–36; T/F voltages स्वतंत्र|
|33kV current|reference±1A|
|Temperature|Integer-only;63MVA30–60°C,40MVA30–68°C|
|Oil/winding gap|maxलगभग3/5°C warning; मूल reading रखकर review|
|Current/load तुलना|Amp63≈2×Amp40±3;MWratio≈2:1 review; literal अंक arithmetic से ठीक नहीं करते|
|MW/MVA|MVA=√3×same-side line kV×A/1000;MW=MVA×measured PF|

एक phase से MVA near-balanced-load estimate है। Amp/5 तथा MW+0.6–0.9 स्टेशन अनुमान अलग हैं।33/132side selector, PF खाली default और mismatch warning हैं। SAP photographed MW अनुमान से नहीं भरता।

## Daily Energy

Previous/current/optional written-difference के3columns (वैकल्पिक2) crop करें; MF बाहर।22logical meter rows, JackBusI/Tehsil/Unwal के बाद spare printed rows grouped हैं; feeder क्रम/operator guides की पुष्टि चाहिए।12integer और6decimal digits तक parser है; ERP का छोटा-current digit limit लागू नहीं।

Cloud pages8meter rows तक; labels PREVIOUS/CURRENT/WRITTEN DIFFERENCE। Difference literal फोटो से पढ़ते हैं। Previous>current, dropped-decimal संकेत या difference mismatch पर **दोनों meter values blank/suggestion**। Inferred decimal/model arithmetic source को replace नहीं करता। Offline/cloud shared meter-pair guard। Date match और review के बाद ही form transfer।

## Offline और Supply

Bundled ML Kit Latin/Devanagari और local digit CNN फोन में चलते हैं। Geometry, digit crop, confidence, Hindi normalization और pair/range rules स्थानीय हैं। अतिरिक्त offline prompts executable rules हैं; इससे handwriting recognizer cloud model नहीं बनता।

Supply grammar multi-feeder UFR trip, बाद की restoration, repeated intervals और capacitor on/off जोड़ती है; missing end time नहीं बनाती। Raw/unparsed text/photo review सुरक्षित। Reliable timed event न मिले तो स्पष्ट offline-reading failure संदेश; उसे blank logsheet नहीं कहते। Cached cloud preview पुनः खुलता है।

## वास्तविक फोन परिणाम

|जाँच|परिणाम|
|---|---|
|ERP Gemini7/10/12|44.982s;58/60boxes;owner review9.3MW/50°C corrections|
|ERP OpenRouter4-hour reference|27.967s;74/80;2pages;Dots free|
|Daily OpenRouter3-column|28.338s;34/44meter+13/22difference=47/66;manual review जरूरी|
|Daily offline|4.189s;10meter+11difference=21/66;weak values blank|
|Supply OpenRouter|13.028s;13source-matched events;cap150min;4feeders प्रत्येक40minUFR|
|Supply offline|1.184s;0reliable events;handwriting सीमा स्पष्ट|
|SAP अंतिम फोनPush|168documents created;12Octके24घंटे/1,344documents accepted|

Filled count accuracy नहीं है। Daily/Supply preview को business form/Appsavy पर Apply नहीं किया गया। ERP source-photo-reviewed anchors/owner corrections और labelled companion estimates भेजे गए।

## संबंधित फाइलें और validation

cloudGridOcr.js,gridCellGeometry.js,offlineGrid.js,dailyGridOcr.js,meterReadingRules.js,OfflineOcrPanel.jsx,erpStationRules.js,transformerPower.js,erpOcr.js,erpTemplate.js,ocr.js,alternativeOcr.js,ocrAvailability.js,remarksParser.js,DailyEntry.jsx,SupplyPosition.jsx। Detailed file-by-file reasons मुख्य change report में हैं।

Tests fixed IDs/half-hour mapping, weak/duplicate/conflicting response, long meters/decimals/difference mismatch, phase provenance/zero/unknown, station limits, units, parser context और bounded errors जाँचते हैं। Native/SAP tests अलग। Real evidence verification/mobile-keys-1.3.58/ में; mock/local replay live scan नहीं।

## प्राथमिक संदर्भ

[Gemini images](https://ai.google.dev/gemini-api/docs/image-understanding), [API rate limits](https://ai.google.dev/gemini-api/docs/rate-limits), [API billing](https://ai.google.dev/gemini-api/docs/billing), [OpenRouter free limits](https://openrouter.ai/docs/api/reference/limits)। Grid code external quota/billing या provider availability नहीं बदल सकता।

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


## 18 अक्टूबर 2026 — v1.3.71 / code 78: पूरे बॉक्स की सीमा और छोटी OCR retry

यह नवीन section पुराने version विवरणों के बाद लागू स्थिति बताता है। पूर्ण per-file बदलाव और सीमाएँ [RELEASE_1.3.71.md](RELEASE_1.3.71.md) में हैं।

ERP focused retry अब अधिकतम 12 pending boxes के compact समूह भेजती है। Daily में अधिकतम चार meter rows की Previous/Present जोड़ी रहती है; पहले accepted companion का चित्र context है, उससे फिर उत्तर नहीं माँगा जाता। सामान्य scan batching यथावत है। Automatic recovery अधिकतम दो requests और कुल 210-second deadline के भीतर है। Cloud provider बदलने पर पहले readings/manual corrections सुरक्षित हैं; अलग जवाबों का मूल evidence नहीं मिटता, और खाली retry पुराने अंक को फिर accepted नहीं बनाती। Focused OpenRouter request low reasoning इस्तेमाल करती है, सामान्य request none; model/reasoning/output budget cache identity में हैं और focused retry cached उत्तर bypass करती है। Free-only route price caps बने हैं।

उपयोगकर्ता की पुष्टि के अनुसार ERP में केवल पूरे घंटे active हैं। तालिका की 28 physical rows में 18:30, 19:30, 20:30 और 21:30 की जगह बनी है; इनके अंक पड़ोसी whole-hour row में नहीं मिलाए जाते। Whole-hour mapping का regression पास है।

### कटा हुआ अंक और छपी outline

Confirmed mesh में crop चारों ओर केवल उसी नजदीकी भरोसेमंद छपी सीमा की पूरी ink band तक बढ़ता है। कोई inset नहीं जुड़ा। बदलाव कभी crop को भीतर छोटा नहीं करता। Rule को cell में मजबूत और आसपास लंबा support चाहिए; isolated digit, बहुत मोटी ink, weak/interrupted line या पहचान के बिना manual grid पर अनुमान से क्षेत्र नहीं बढ़ता। सीमा अधिकतम 16 pixels या सबसे पास के physical spacing का 22%, जो कम हो, है। Grouped Daily spare rows और peak half-hour rows में भी यही physical सीमा है।

Original-photo की हरी outline और सीधे box का preview अब OCR की वही geometry दिखाते हैं। मूल pixels की single-pass sampling बनी है; अतिरिक्त resize/blur/recompression नहीं जुड़ा। फोटो में पहले से बाहर कटा अंक recover होने का दावा नहीं। बदली फाइलें: `gridCellGeometry.js`, `erpGridReview.js`, `ErpGridCellReview.jsx`। नया `test_grid_outline_coverage.mjs` और सात मौजूदा crop/mesh/review/Daily/peak tests पास हैं।

### बड़ी फोटो की गति और फोन प्रमाण

Browser photo को अब `blob:` URL, native camera को URI/webPath और recent gallery को सीधे converted native file URL से खोला जाता है। Reused native filename के साथ version जुड़ता है। Calibration में तैयार canvas फिर PNG/Base64 encode/decode नहीं होता। सामान्य canvas pixels बिना अतिरिक्त resampling reuse होते हैं; पुराने resolution/quality/orientation bounds बने हैं। `OfflineOcrPanel.jsx`, `recentPhotos.js`, `RecentPhotosPlugin.java`, `erpStripScan.js` और `ErpGridAlignModal.jsx` संबंधित फाइलें हैं।

एक फोन before/after transport test **3,294.7 → 2,760.6 ms** था; दोनों में 91/94 detected lines, तीन कमजोर boundaries और overflow 0। Output image hash एक ही था। Fixture मूल JPEG में trailing padding जोड़कर **8,000,000 bytes** की बनी थी, उसी decoded image के साथ; यह असली अलग 8 MB camera capture का benchmark नहीं है। Evidence: `verification/mobile-keys-1.3.71/large-photo-before.json`, `large-photo-after.json`। इस test में 0 OCR requests और business records unchanged थे।

फोन की पहली focused ERP retry में **125 → 142/160 populated**, **18 review**, **15 estimated temperature readings**; accepted values सुरक्षित रहीं। Groq और OpenRouter Dots ने जवाब दिए। Evidence: `focused-first-summary.json`। बाद की capture में provider response deadline error और छह missing responses के साथ 142/160 ही रहे (`focused-first-result.json`)। भरे count को certified accuracy या deadline error को निश्चित quota exhaustion नहीं माना गया। अलग CDP harness timeout live model सफलता का प्रमाण नहीं है।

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

