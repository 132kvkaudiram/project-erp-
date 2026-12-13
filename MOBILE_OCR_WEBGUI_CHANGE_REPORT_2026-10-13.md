## v1.4.8 · Upload to ERP की ग्रिड लाइनें और फोटो प्रीव्यू

- पास के दोनों ओर छपी रेखा की दिशा देखकर ऐप छोटे स्थानीय उतार-चढ़ाव को कम करता है। यह बदलाव तभी लागू होता है जब नया बिंदु उसी छपी स्याही के पास हो। कमजोर हिस्से अब भी ग्रिड समीक्षा में दिखते हैं।
- चुने घंटे की पंक्ति खोलते समय ज़ूम फोटो के पिक्सेल और फोन की स्क्रीन के घनत्व से तय होता है। ऑपरेटर + और − से अपना ज़ूम चुन सकता है।
- **मूल फोटो पर लाइनें देखें** में जाल को सीधे मूल फोटो के निर्देशांकों पर रखा जाता है। इस दृश्य में फोटो को सीधा करने या दोबारा JPEG बनाने की जरूरत नहीं पड़ती। सीधा किया हुआ दृश्य सीमाएँ समायोजित करने के लिए उपलब्ध है।
- ऑटो पहचान चलते समय अनुमानित टेबल की भीतरी रेखाएँ छिपी रहती हैं। तैयार हो जाने पर 64 कॉलम और 28 पंक्तियाँ दिखती हैं।
- पलटकर तुलना में तीन वास्तविक तस्वीरों पर रेखा के लगातार नमूनों के दूसरे अंतर का औसत 0.0903 से 0.0468, 0.0287 से 0.0172 और 0.0339 से 0.0198 पिक्सेल हुआ। माप अच्छी तरह पहचानी गई भीतरी रेखाओं का है। 17 नवंबर की तस्वीर में एक कमजोर सीमा अब भी समीक्षा माँगती है। यह ज्यामिति की जाँच है। नए मॉडल से अंक पढ़वाकर OCR शुद्धता का माप नहीं लिया गया।
- सभी 38 रिलीज़ जाँचें पास हुईं। मुड़ी हुई रेखाओं, लिखावट और साझा बॉर्डर वाले परीक्षण में दोनों दिशाओं की मूल वक्रता और खानों का क्रम जाँचा गया।
- VIVO पर 17 नवम्बर की फोटो में 17:00 चुनकर v1.4.8 की जाँच की। शुरुआती ज़ूम 2× था। मूल फोटो का जाल खोलकर 4× किया और फिर सीधी की हुई फोटो पर लौटे। दोनों दृश्य खुले। 94 में 93 रेखाएँ मिलीं, एक सीमा पीली रही। OCR शुरू किए बिना यह जाँच पूरी हुई। फोन में स्थापित APK का SHA-256 प्रकाशित फ़ाइल से मिला।

## v1.4.7 · 19 नवम्बर 2026 · Upload to ERP

- नए स्कैन में 11 करंट समूह और 132 kV बस वोल्टेज के लिए पहले Y का अपना बॉक्स चुना जाता है। एकल कॉलम वाले 33 kV वोल्टेज, तापमान और पावर के लिए उसी कॉलम की फोटो जाती है।
- Y खाली, अस्पष्ट, कम भरोसे का या सीमा के बाहर मिले तो उसी उपकरण और घंटे के तीनों मूल R/Y/B बॉक्स साथ पढ़े जाते हैं। ट्रांसफॉर्मर की संदिग्ध पावर या तापमान से भी उसी घंटे के संबंधित करंट की जाँच हो सकती है। दोबारा पढ़ने पर बचा टकराव समीक्षा में रहता है। ऑपरेटर के पिछले संशोधन सुरक्षित रहते हैं।
- पुराने और नए OCR रास्तों में Y को सही SAP माप-बिंदु से जोड़ा है। तीनों बॉक्स पढ़े जाने पर वास्तविक अलग-अलग अंक बने रहते हैं। एकल Y से बने साथी फेज़ ऐप में अनुमान के रूप में चिह्नित रहते हैं।
- पूरे पन्ने के स्थान पर संदिग्ध समूह पढ़ा जाता है। अधूरे स्कैन को फिर खोलने पर जिस समूह की पहली पढ़ाई हुई ही नहीं, वह Y से शुरू होता है। परिणाम के विवरण में कुल समय और AI के जवाब की प्रतीक्षा अलग दिखती है।
- परीक्षण में 12 समूहों के भौतिक Y कॉलम और उनकी R/Y/B दोबारा पढ़ाई, बीच से जारी स्कैन, SAP बिंदु और पुराने सहेजे फेज़ जाँचे। रिलीज़ जाँच 38/38 पास। पिछली मोबाइल तुलना में 17 नवम्बर 17:00 की फोटो के ग्रिड की 94 में 93 लाइनें मिलीं और v1.4.6 में 22 में 15 रीडिंग भरीं। यह संख्या हस्तलिखित अंक सही होने का प्रतिशत नहीं है।

### फ़ोन और रिलीज़ की जाँच

- v1.4.7 (build 115) अपडेट चैनल पर प्रकाशित है। VIVO `10BD4K01930007X` पर सामान्य अपडेट से स्थापित APK का SHA‑256 `680440d228e7d6d99f4c13a5d62f282fc272f210ef4eb7ff3879de64bef7f8df` है। प्रकाशित और स्थापित प्रति का मिलान हुआ। Play Protect ने स्कैन के बाद “This app looks safe” दिखाया।
- 17-11-2026 की `IMG_20261118_100042.jpg` में 17:00 की एक पंक्ति चुनी। ऐप ने 94 में से 93 ग्रिड लाइनें पहचानीं। 26 बॉक्सों के जवाब मिले। 22 में से 13 रीडिंग ऐप ने भरीं, जिनमें 2 अनुमानित थीं। 9 रीडिंग समीक्षा में रहीं।
- OCR के कुल 68 सेकंड में से 65 सेकंड AI की प्रतीक्षा में गए। Gemini 3.8 पर deadline आई और जवाब Coarena GPT-6 Luna से मिला। 132 kV बस के Y बॉक्स में फोटो पर 135 जैसा दिखा, जबकि मॉडल ने 132 लौटाया। इस उदाहरण में सीमा जाँच से गलत पढ़ाई पकड़ में नहीं आई।
- फ़ोन ने Supabase sync timeout भी दिखाया। इस सत्र में OCR का परिणाम देखा गया। 17:00 के SAP रिकॉर्ड पर कोई लेखन नहीं हुआ।

## v1.4.3 / code 111 · 16 नवम्बर 2026

14 नवम्बर की फोन प्रति में मीटर readings और Supabase प्रति में Max Load था। अब Daily Energy और Maximum Load के भरे हिस्से इसी तारीख में साथ मिलते हैं। जानबूझकर खाली कर सहेजे गए सेक्शन की पहचान अलग रहती है। [रिलीज़ और जाँच](RELEASE_1.4.3.md)।

## v1.4.2 / code 110 · 16 नवम्बर 2026

Daily Energy में पिछली readings से बनी खाली Current प्रति फोन की भरी entries पर टकराव पैदा कर रही थी। अब sync उन्हें मिलाता है। भरे हुए दो अलग अंक समीक्षा में रहते हैं, और मिलने पर पुरानी चेतावनी बंद होती है। 11 नवम्बर की B.B.L. Import वर्तमान reading रजिस्टर की पुष्टि के बाद Supabase में 983.979 की गई। [रिलीज़ और जाँच](RELEASE_1.4.2.md)।

## v1.4.1 / code 109 · 16 नवम्बर 2026

v1.3.101 के OCR सुधारों के साथ नया संस्करण v1.4.1 बनाया। Android build 109 है। इससे v1.3.101 पर मौजूद फोन को सामान्य अपडेट चैनल में नया संस्करण दिखेगा। [रिलीज़ विवरण](RELEASE_1.4.1.md)।

## v1.3.101 / code 108 · 16 नवम्बर 2026

Euron GPT-5.3 Instant और Coarena GPT-6 Luna चुनने और fallback में चलाने का विकल्प जुड़ा। ERP और Daily के OCR विकल्प तथा Settings में reader का क्रम और रोकने का कारण दिखता है। 12 अक्टूबर की असली लॉगशीट के नमूने पर दोनों ने हाथ से लिखे 72 और 8 पढ़े। VIVO पर तीन चुने घंटों की जाँच में दोनों ने गोयल का 10:00 वाला 8 A पढ़ा। पूरे पेज की शुद्धता अलग से मापनी होगी।

लॉगशीट का 0 साधारण अंडाकार है। ऐसी अंक reading पहले समीक्षा में जाती है। पुष्टि के लिए उसी बॉक्स का मूल और contrast वाला crop दोबारा पढ़ा जाता है। 0/8 असहमति और 00 जैसा दिखने वाला 06 करंट समीक्षा में रहता है। साफ लिखे ON, S/D, B/D, TRIP और डैश का शून्य नियम पहले की तरह लागू होता है। 37 regression suites पास हुईं। [परीक्षण और छह सुझावों का विवरण](RELEASE_1.3.101.md)।



## नवीनतम स्थिति — v1.3.100 / code107 — 16 नवम्बर 2026

ERP तथा Daily Energy के ग्रिड में पास की छपी लाइन से सीमा मिलाने का साक्ष्य-आधारित विकल्प जोड़ा गया है। गहरी परछाई/दो प्रतिस्पर्धी लाइनें मिलने पर सीमा नहीं बदलती। पीली या टूटी सीमाएँ बड़ी फोटो में जाँचकर स्पष्ट पुष्टि आवश्यक है। मूल कैमरा pixels पर एक ही बार sampling वाला मौजूदा तरीका कायम है।

प्रत्येक OCR भाग पूरा/विफल होने पर checkpoint बनता है। मूल तथा rectified PNG फोटो और ग्रिड IndexedDB में रहते हैं; ऐप दोबारा खोलकर उसी तारीख/घंटे का बचा OCR चल सकता है। गलत तारीख, नई फोटो तथा पुराने परिणाम आपस में नहीं मिलते। भरे/हाथ से सुधारे अंक targeted retry में सुरक्षित रहते हैं। Storage error स्क्रीन पर आता है; scan होने को सुरक्षित सेव होना नहीं माना जाता।

ERP में संदिग्ध अंक raw + enhanced फोटो से सीमित छोटे समूह में दोबारा पढ़े जाते हैं। दो पड़ोसी तापमानों का असामान्य उछाल भी समीक्षा माँगता है; सही अंक समय के पैटर्न से नहीं बनाया जाता। साफ दूसरी temperature reading उपलब्ध होने पर पुराना अधिकृत Oil/Winding अनुमान-नियम, पहचान सहित, लागू रहता है। Daily के decimal/history/correction-arrow नियम जारी हैं।

SAP का सफल upload receipt और Last Measuring Values में नवीनतम अंक दिखने की पुष्टि अलग है। अब outgoing file के measuring point, तारीख, समय और अंक से मिलान होता है। अधिकतम दो read-only Refresh; पुराने/अपूर्ण दिखने वाले परिणाम पर पुष्टि लंबित रहती है, upload दोबारा Execute नहीं होता। केवल तालिका headings मिलने को सफलता मानने की कमी हटाई गई है।

34 मुख्य regression suites तथा main-frame/iframe SAP browser cases पास हैं। वास्तविक VIVO पर 12 अक्टूबर की logsheet से आठ घंटे के 144 चुने बॉक्सों के उत्तर मिले; यह OCR शुद्धता का प्रतिशत नहीं है। फोटो/ग्रिड सहित scan को ऐप बंद करके वापस खोला और targeted retry चलाया गया। कुछ कटे अंक तथा अनुमानित तापमान अभी operator review के योग्य हैं। नई जाँच में कोई SAP reading या AppSavy outage नहीं भेजा गया। अंतिम APK, फोन और सार्वजनिक hash के प्रमाण release receipt में हैं।

विस्तृत फ़ाइलवार बदलाव, implementation और परीक्षण-सीमाएँ: `RELEASE_1.3.100.md`, `IMPLEMENTATION_PLAN_1.3.100.md`; प्रमाण: `verification/mobile-keys-1.3.100/`।

## पिछली स्थिति — v1.3.88 / code95 — 7 नवम्बर 2026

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

## नवीनतम स्थिति — v1.3.82 / code89 — 23 अक्टूबर 2026

MVA शेयर फोटो और filename में चुनी Daily Energy तारीख से एक दिन पहले की तारीख: 23→22 अक्टूबर। कार्ड पर रिपोर्ट दिनांक दिखता है। MVA का समय/generated timestamp हटाया; कुल MVA का आकार कम करके टेक्स्ट संतुलित किया। Supply Position और MVA फोटो में header के बाएँ ऐप का छोटा मौजूदा icon है। कुल-only share, manual/auto MVA नियम और monthly का मौजूदा format कायम है। विस्तृत फाइलें, योजना और verification: [RELEASE_1.3.82.md](RELEASE_1.3.82.md), receipts verification/mobile-keys-1.3.82।

Upload to ERP में “अधूरी readings” खोलकर हर चुने घंटे का equipment/phase/point/कारण दिखता है; टैप करने पर उसी cell पर पहुँचना और भरने पर सूची अपडेट होना जोड़ा गया। Valid zero/approved estimates तथा पुराने constants के नियम कायम हैं। Source grid बदले बिना यह सूची बनती है।

## पिछली स्थिति — v1.3.81 / code88 — 23 अक्टूबर 2026

यह अनुभाग नीचे के पुराने version-status से प्राथमिक है। विस्तृत बदलाव, फाइलें, योजना, परीक्षण और सीमाएँ [RELEASE_1.3.81.md](RELEASE_1.3.81.md) में हैं।

- Daily Energy में Maximum Load of 33KV side के दो editable MVA inputs। 40 पहले भरने पर 63=2×, कुल=3×; manual 63 सुरक्षित और कुल साधारण जोड़। WhatsApp/JPG फोटो में सिर्फ कुल, सबसे ऊपर बड़ी बोल्ड तारीख, फिर station header, peak समय और developer footer।
- मौजूदा मासिक रिपोर्ट में नया MVA कॉलम नहीं। जाँचे ERP इतिहास से उसके वर्तमान सात feeder maximum Amp और 132/33kV maximum/minimum voltage, तारीख व समय सहित भरते हैं। Manual values सुरक्षित; उपलब्ध/गायब घंटे और feeder-wise gaps स्पष्ट।
- SAP login→वास्तविक /nex logout acknowledgement→दोबारा login। Android native TXT callback से file selection, server-path को hidden input पर प्राथमिकता, delayed DOM login और bounded native-key retry। Background/TAB तथा एक Execute का नियम कायम।
- चुना फोन केवल 005162713722563C। SAP preparation की जाँच Execute से पहले रोकी जाती है; इसे नई measurement upload सफलता नहीं माना गया। Monthly logic/full-month/correction/manual regressions, फोन PDF/JPG और WhatsApp image handoff की receipts verification/mobile-keys-1.3.81 में हैं।
- Android सहित source archive अधिकतम 20MB; अंतिम APK/source hashes, update-channel और Desktop delivery की receipts इसी verification directory में हैं।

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
# Mobile OCR / SAP WebGUI — विस्तृत परिवर्तन रिपोर्ट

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


## 1.3.60 / Android 67 — Groq, quota recovery और station context

**वर्तमान कार्यरत source: 1.3.60 / code67, 14 अक्टूबर 2026। APK phone verification और channel publication पूरे; final facts ऊपर हैं।** नीचे 1.3.59/1.3.58 के वितरण और accepted SAP परिणाम पुराने releases के प्रमाण हैं। 12 अक्टूबर के पहले से स्वीकार **24 घंटे / 1,344 documents** को इस OCR जाँच में दोबारा नहीं भेजा जा रहा है।

इस चरण का विस्तृत implementation plan, file-by-file कारण, provider sources और अंतिम evidence index [RELEASE_1.3.60.md](RELEASE_1.3.60.md) में है। मौजूदा बदलाव:

- `alternativeOcr.js`, `ocrProviderPolicy.js` और `cloudVision.js`: Groq vision जोड़ा; चुने cloud provider के बाद उपलब्ध Groq/OpenRouter/Gemini का **क्रमबद्ध** fallback। Gemini route केवल authorized 3.8 Flash है। Abort या malformed OCR को नए provider की अनियंत्रित retries में नहीं बदलते। Offline manual विकल्प है।
- Quota में minute-token limit, daily account bucket और upstream shared-pool सीमा अलग हैं। वास्तविक Groq OTPM response में 1000 limit, used852/requested333 और retry11.1s था; यह daily quota समाप्त होने का प्रमाण नहीं। ज्ञात Groq minute reset पर अधिकतम60s और अन्य providers पर20s तक एक retry तभी, जब65s page budget में wait और request का समय बचता हो; daily reset की प्रतीक्षा नहीं। बाकी cooldown के बाद अगली scan फिर जाँचती है। अज्ञात reset को निश्चित reset-time नहीं कहते। कोई background quota-consuming polling नहीं।
- `ocrPageCache.js`: exact image + prompt + selected provider का SHA-256 cache; 30 दिन, अधिकतम 200 pages/600k characters। सफल pages बचते हैं; changed photo/context cache miss और targeted recheck cache bypass है। Cache में raw photo/API keys नहीं; cached OCR को सही reading का प्रमाण नहीं मानते।
- `ocrCompactPrompts.js`: छोटा versioned station context, grid tuples `[id,text,confidence]`, local mapping/validation और एक shared Supply episode के `feederIds` का स्थानीय expansion। पूरे पुराने chats हर call में नहीं भेजते। Character reduction token/price reduction का exact माप नहीं है; image tokens अलग हैं।
- `dailyOcrContext.js`: selected day तथा पिछले 14 दिन के saved meter records से decimal-place संकेत; operator override; केवल ठीक पिछले दिन की saved current को previous-reading जाँच का anchor। History से अंक/decimal अपने-आप नहीं भरते। Mismatch पर review; raw OCR से नियम अपने-आप नहीं सीखते।
- `supplyFeeders.js`, `appsavyPush.js`, `remarksParser.js`: spelling memory **UNVAL / Unwal / उनवल → `unwal` → Appsavy `352`**। Tehsil/Grameen और 10 MVA variants अलग रहते हैं; ambiguous bare name रोकते हैं। UFR trip को Scheduled Rostering में बदलना हटाया है।

### Supply — वास्तविक फोन पर सुधरा time flow

उपयोगकर्ता ने तीन अलग intervals की पुष्टि की: **17:40–17:45 = 5 मिनट; 17:50–18:05 = 15 मिनट; 18:10–18:30 = 20 मिनट; कुल 40 मिनट प्रति संबंधित feeder**। Held restoration पर पहला episode समाप्त और बाद का trip नया episode है। यह उसी 12 अक्टूबर की फोटो की confirmed जानकारी है; सभी भविष्य की scans के लिए hardcoded timings नहीं।

नवीन installed APK की वास्तविक Groq जाँच **2.824s**, **8 literal timeRows**, **13 events** और **कोई warning नहीं**: चार feeders के तीन UFR intervals 5+15+20=40 मिनट प्रत्येक, तथा capacitor17:30–20:00=150मिनट। पहले गलत पढ़ा बीच का18:10 अब18:05 मिला। प्रमाण: `verification/mobile-keys-1.3.60/supply-groq-phone.json`। यह इस फोटो का परिणाम है; सभी handwriting की correctness का दावा नहीं।

`remarksPhoto.js` पूरी remarks के साथ **उसी फोटो का time gutter** बड़ा दिखाता है; यह स्वतंत्र दूसरा साक्ष्य नहीं। `remarksTimeGuard.js` स्पष्ट literal trip→अगली held restoration जोड़ता है; missing/unclear time नहीं बनाता। Overlap filter पहले के S/D/B/D interpretation को बदले बिना उसी outage में trip की दोहरी counting रोकता है। सभी OCR draft events को Apply करने के लिए operator opt-in चाहिए; इस जाँच में business Apply/Appsavy या नया SAP upload नहीं हुआ।

### तापमान का नया स्पष्ट-अनुमान नियम और Daily hold

उपयोगकर्ता के **नवीन स्पष्ट निर्देश** पर अब एक वास्तविक Oil/Winding anchor से केवल खाली counterpart का estimate बन सकता है:63MVA gap3°C,40MVA gap4°C; Oil से Winding घटाकर, Winding से Oil जोड़कर। उदाहरण:40MVA Oil52→Winding48। दोनों actual मौजूद हों तो कोई overwrite नहीं; estimates से आगे estimates नहीं बनते। Integer/range checks लागू और `temperature-estimated` status/source/anchor/delta APK तथा SAP Remarks में सुरक्षित हैं। यह नीचे ऐतिहासिक1.3.58 के “gap केवल warning, कोई temperature estimate नहीं” निर्णय को वर्तमान release के लिए supersede करता है। Pure helper और end-to-end TXT provenance tests pass। वास्तविक installed APK के पिछले20-box mode में1cached page/1.057s पर20/20reviewfields मिले: TF2 Oil52सेWinding48 **estimated**, original raw467सुरक्षित। Accepted upload flags unchanged रहे। यह20actual OCR readings नहीं है।

ERP cloud default अब **एक B-phase + Oil anchor =18source boxes/hour** है। Operator Oil→Winding, Winding→Oil या दोनों वास्तविक चुन सकता है। दोनों temperature पढ़ने पर20boxes/hour; all-phase में42/44। आठ घंटे lean mode में144boxes/3pages(≤48/page), पुराने20-box mode में160boxes/4pages। यह source implementation/count proof है; नए18-box eight-hour mode की अंतिम phone जाँच ऊपर दर्ज है।

Daily में literal OCR decimal-place check और recheck-conflict hold जोड़ा है।3cached pages के43/66filled accuracy नहीं। नवीन targeted **fresh2pages/4.155s** में Gola current1537132→1537137 तथा difference512→517 की अलग readings मिलीं और conflict blank/review में रहा। एक export value15028दोबारा वैसी ही पढ़ी गई, जबकि फोटो15078है; repeated agreement भी correctness का प्रमाण नहीं। Daily की manual photo review अभी जरूरी है; पूरा dataset सही OCR होने का दावा नहीं।

**अंतिम acceptance:** ऊपर current phone और channel evidence देखें। Source ZIP/Desktop के hashes वितरण audit में हैं। Daily की accuracy सीमा स्पष्ट रखी गई है।

---

## 1.3.59 — upload के समय बड़ा जाल, photo slide और zoom

14 अक्टूबर 2026। User के नए निर्देश के अनुसार ERP में photo select होते ही full-screen alignment editor आता है।64columns/28rows वाला blank logsheet mesh पहले से बना है।2×initial photo/4×table view,1–6×view zoom, screen pan, grid के नीचे अलग photo scale/slide, four perspective corners, line-by-line adjustment और exact confirmed guides का OCR handoff जोड़ा गया है। पूरे feature, file-by-file कारण और verification status `RELEASE_1.3.59.md` में हैं। `1.3.58` के नीचे दिए accepted SAP records historical evidence हैं; इस UI जाँच में नया SAP upload नहीं होता।

Implementation क्रम: geometry और visible overlay एक transform → full-screen upload editor → exact calibration handoff → pixel/ordering regression → actual phone touch/zoom/handoff check → versioned APK/update/source archive।

- फोटो और जाल को मिलाते समय कोई Gemini/OpenRouter call नहीं; CPU-local image rectification।
- User-confirmed lines सुरक्षित: `manualGrid` होने पर बाद का local line tracing उन्हें नहीं बदलता।
- Mobile footer visible, scrollable enlarged photo area, coarse drag और fine arrows; zoom और photo-size अलग controls।
- नए crop पर पुराना result clear; Cancel से पिछले accepted ERP records नहीं बदलते।
- वास्तविक V2219 APK1.3.59/code66 की जाँच सफल: touch/photo scale/view pan/line edits/handoff/reopen।Portrait और915×412landscape viewport में controls visible।24accepted hours unchanged; कोई नया OCR call या SAP upload नहीं।
- Final APK32assets verified;SHA-256 `418cde1dfda519deefc3be8b5fdb4c8067ad964796f9096aee84e3d5909185d8`।Verification: `verification/mobile-keys-1.3.59/`।
- वितरण पूर्ण: 14 अक्टूबर 2026, 16:31 IST पर 1.3.59 channel manifest प्रकाशित; public download hash verified। Desktop `C:\Users\Sandeep\Desktop\Kauriram-v1.3.59` में APK, Android सहित लगभग 18.02 MB source ZIP, ये विस्तृत reports और phone grid screenshots हैं। Archive में 422 files और आवश्यक OCR env entries verified; service-role credential/build caches excluded। अंतिम hash/audit `source-package-audit.json` तथा Desktop copy verification `desktop-delivery.json` में हैं।

---

ऐतिहासिक रिलीज: **14 अक्टूबर 2026 (IST), 1.3.58 / Android versionCode 65**। नीचे उस रिलीज का OCR/SAP सत्यापन है; उसके बाद वितरित release **1.3.59 / code66** था; वर्तमान 1.3.60 की स्थिति शीर्ष पर है।

## 1.3.58 — मोबाइल OCR/SAP सुधार का सत्यापन

### वास्तविक SAP परिणाम

**12 अक्टूबर के सभी 24 घंटे / 1,344 measurement documents सफल।** अंतिम 07:00, 10:00 और 12:00 की 168 rows नए APK के Push से automatic सफल हुईं; SAP ने 14 Oct 15:23:15 IST पर 168 measurement documents created दिखाया। पहले 21 घंटे / 1,176 documents स्वीकार हुए थे। उपयोगकर्ता ने 07:00 TF2 MW **9.3**, पूछे गए 10:00/12:00 TF1 Oil **50°C** की पुष्टि की। पहले accepted घंटे दोबारा नहीं भेजे गए।

| Batch | फोन पर वास्तविक प्रमाण |
|---|---|
| 13–16 बजे, 224 documents | 1.3.53 `verification/mobile-keys-1.3.53/sap-accepted.json` |
| 11 बजे, 56 documents | 1.3.57; diagnosis में manual native Enter लगा था |
| 9 बजे, 56 documents | 1.3.58 candidate; diagnosis में hidden-wrapper live fix लगा था |
| 6 बजे, 56 documents | **पूरी तरह automatic**, Push से result **42.583s**; `hour-6-fully-automatic-run.log` |
| 14 घंटे, 784 documents | **पूरी तरह automatic**, 336 companion-phase estimates के Remarks भी स्वीकार; `hour-24-watch.json` |
| 7,10,12 बजे, 168 rows | Final installed APK, `remaining-reviewed-7-10-12-apk-import.json`, `hour-12-watch.json` |

ऊपर बिना prefix वाले evidence `verification/mobile-keys-1.3.58/` में हैं। Actual SAP result और current-run Execute/expected row count मेल खाने पर ही app success flag लगाता है। पुराने success page, अस्पष्ट message या mixed errors से पूरा batch सफल नहीं माना जाता।

### Push/WebGUI की असली रुकावट

Mobile viewport में SAP command field के **दो containers** छिपते थे: `ToolbarOkCode-r` और `ToolbarOkCode-tr`। Input DOM में होने पर भी उसका आकार zero था; native Enter गलत menu पर जा रहा था। दोनों containers की visibility ठीक करके native touch/focus, फिर Enter लगाया। Login के बाद कम-से-कम आठ सेकंड; सही T-code `ZPM_MEASPOINT_COUNT`; F4 से वास्तविक dynamic file picker, TXT transfer, Text(TAB Delimited), Background, **Execute एक बार**। F8 backup नहीं। Loading की CSS visibility जाँची जाती है। दोनों Push buttons यही controller चलाते हैं। Saved TXT/share विकल्प भी उपलब्ध हैं।

### नए OCR नियम और कॉल की बचत

- एक चुने साफ R/Y/B phase की reference grid **20 source boxes/hour**, सभी phases वाली grid **44/hour**। चार घंटे में 80 बनाम 176 boxes। अधिकतम 48 boxes/page; multi-hour page में उसी physical column की readings ऊपर से नीचे हैं।
- Companion phases केवल reference mode में deterministic ±1 अनुमान हैं; off/zero पर zero। Unknown anchor खाली। APK badge और SAP Remarks में **Estimated from … phase (+/-1)** लिखा जाता है। Measured और estimated readings का भेद सुरक्षित है।
- 132 kV voltage reference ±1, current ±3; 33 kV current ±1। 33 kV voltage का फोटो वाला 31–36 मान स्वतंत्र रूप से रखा जाता है, transformer voltages जबरन समान नहीं करते।
- T/F temperatures integer-only: 63 MVA 30–60°C, 40 MVA 30–68°C। Oil/winding अंतर max लगभग 3/5°C **review warning** है; मूल तापमान गणना से नहीं बनाया/बदला जाता। Load/current ratio भी review के लिए हैं।
- Source grid में WIND/OIL/MW/MVA अलग चिन्हित हैं। SAP load MW में photographed MW ही। MVA = √3 × same-side kV × A /1000; MW के लिए measured PF चाहिए। 33/132 side चयन स्पष्ट; Amp/5 तथा MW+0.6–0.9 स्टेशन अनुमान के रूप में दिखते हैं।
- हल्का grayscale और default +20% contrast, 0–40% नियंत्रण; original-photo evidence सुरक्षित। Conflicting/overwritten/dropped-decimal readings review में रहती हैं।
- Gemini Daily/Supply का चार-key parallel race हटाकर एक authorized 3.8 Flash request और क्रमबद्ध fallback। 429/403/503 अलग कारण; quota metric/limit उपलब्ध हो तो दिखता है। Google AI/Antigravity सदस्यता API billing tier नहीं है। **नवीन Gemini phone scan सफल थी**, इसलिए सभी keys को हमेशा quota-exhausted कहना गलत होगा।

### Daily Energy और Supply Position की वास्तविक जाँच

| फोन जाँच | परिणाम और सीमा |
|---|---|
| Gemini ERP 7/10/12 | 44.982s, 2 pages, 58/60 filled; Oil suggestions कमजोर, MW अलग पढ़ा; owner correction लिया |
| OpenRouter Daily | Dots free, 28.338s, 34/44 meter values +13/22 written differences =47/66 filled। Filled count accuracy नहीं; अस्पष्ट values समीक्षा में |
| Offline Daily | 4.189s, 21/66 =10 meter values +11 differences। इस handwriting पर पूर्ण automatic transcription नहीं |
| OpenRouter Supply | 13.028s, 13 source-matched events: capacitor 17:30–20:00=150min; चार feeders पर UFR intervals 5+15+20=40min प्रत्येक |
| Offline Supply | 1.184s, 0 भरोसे योग्य timed events; unparsed text सुरक्षित, स्पष्ट असफल-reading संदेश |

Daily में previous/current/written-difference के 3 columns (वैकल्पिक 2), लंबे meter numbers, printed spare-row grouping, backwards/difference/decimal checks हैं। Mismatch में दोनों meter values रोकी जाती हैं; model से difference निकालकर reading नहीं बनाते। Supply में multi-feeder names, UFR trip के बाद अलग restoration line, repeated intervals और capacitor on/off context पढ़ा जाता है। Daily/Supply previews business form/Appsavy में Apply नहीं किए गए। Offline पर अतिरिक्त prompts वास्तव में स्थानीय parsing/geometry/confidence rules हैं; वे handwriting model को cloud model नहीं बनाते।

### फ़ाइल-दर-फ़ाइल परिवर्तन

| फ़ाइल | बदलाव / कारण |
|---|---|
| `src/lib/sapWebguiAuto.js`, `scripts/patch_capgo_android.mjs` | दो hidden wrappers, native touch/focus Enter/F4, bounded stages, एक Execute, current result count verification |
| `src/components/ErpUpload.jsx` | दोनों Push buttons full auto; accepted hours exclusion; केवल selected hours के counts |
| `src/lib/cloudGridOcr.js`, `src/lib/gridCellGeometry.js` | Vertical labelled lanes, strict IDs, local printed-boundary tracing, grayscale/contrast, bounded partial/cancel/targeted retry |
| `src/lib/offlineGrid.js`, `src/config/offlineOcrRules.js`, `src/lib/digitCnn.js` | Local ML Kit + bundled digit model, reference/full phase grid, source evidence, meter row grouping, weak-number abstention |
| `src/components/OfflineOcrPanel.jsx` | Provider/grid/date/review/preview/contrast controls, phase estimates, power comparison, Daily 3 columns, section-specific cached scan restoration |
| `src/lib/dailyGridOcr.js`, `src/lib/meterReadingRules.js` | Long literal readings, 8 rows/page, written-difference cross-check, same guards for offline/cloud |
| `src/components/DailyEntry.jsx`, `src/lib/ocr.js` | Correct reading-date handoff, strict normalization, single Gemini request and bounded fallback |
| `src/lib/alternativeOcr.js`, `src/lib/ocrAvailability.js` | Actual free Dots first/Gemma fallback, max-price zero, honest shared-provider/API quota errors |
| `src/config/erpStationRules.js`, `src/lib/transformerPower.js` | Latest voltage/temperature/gap/ratio rules; physical same-side MVA/PF formula; source MW kept separate |
| `src/lib/erpOcr.js`, `src/lib/erpTemplate.js` | Preserve observed phases, bypass legacy random rewrite, estimates in 11-column SAP Remarks |
| `src/lib/remarksParser.js`, `src/components/SupplyPosition.jsx` | Single Gemini, multi-feeder UFR/restoration parser, cached preview, honest offline zero-event message |
| `scripts/mobile_*verify.mjs`, `scripts/mobile_upload_remaining_reviewed.mjs`, `scripts/prepare_reviewed_remaining_anchors.mjs` | Real APK verification, source/owner review, fresh-hour guard; no PC-side API OCR or SAP submission |
| Regression scripts | SAP hidden-field/result count/controller; phases/IDs/station/units; Daily meter pairs; remarks context; provider recovery |
| package/lock, Android config, app version references | Versioned Android app, existing icon/signing key; final version manifest is authoritative |
| Release/plan/grid docs, package/verify/publish scripts | Detailed evidence, source ZIP including Android, service-role excluded from client/archive, public artifact hash verification |

### Verification और अंतिम artifacts

Native build successful; APK के सभी **32 bundled web assets** current dist से समान। Final APK **38,427,718 bytes**, SHA-256 `e9d61f5adb9ca3dd1840a4b4a3efb5350608af48bec85ce33b660e6ecd8bf302`। फोन में install सफल। Regression: SAP controller 80 groups, ERP format 77 groups, remarks fault 169, edge cases 129, short remarks 87, mobile recovery 17 checks; additional grid/phase/station/power/Daily/local-remarks tests pass। Existing Vite chunk/eval/Node-crypto warning और Gradle deprecation warnings बने हैं; build failure नहीं।

**वितरण पूरा:** Update channel पर 1.3.58 प्रकाशित है; सार्वजनिक APK hash और फोन से प्राप्त manifest दोनों समान हैं। Desktop `C:/Users/Sandeep/Desktop/Kauriram-v1.3.58/` में APK, Android सहित लगभग18MBsource ZIP, ये दस्तावेज, अंतिम168कीTXT और SAPsuccess screenshot रखे हैं। अंतिम आकार/hash `published-manifest.json`, `source-package-audit.json` और `desktop-delivery.json` में दर्ज हैं। फोन की अस्थायी USBstay-awake setting0पर वापस की। API/admin secrets रिपोर्ट में नहीं हैं। Source ZIP में owner-requested shared OCR environment है; Supabase service-role केवल local release upload में उपयोग होती है।

---

## पुराने releases का विवरण — historical record
यह रिपोर्ट 1.3.47 वाली स्थिति को supersede करती है। पुरानी रिपोर्ट का सुरक्षित archive `verification/CHANGE_REPORT_v1.3.47_ARCHIVE.md` है। किसी test fixture/mock response को वास्तविक OCR या successful SAP submission नहीं माना गया है।

## पूर्व release 1.3.55 तक की स्थिति

- तीनों स्क्रीन में **Gemini 3.8 Flash / OpenRouter Free / Offline OCR** का चुनाव लागू है। चुनाव फोन में बना रहता है। चुने provider से ही scan चलता है।
- फोन के वास्तविक APK में Gemini से फोटो के **12-10-2026, 13–16 बजे** के 88 canonical values मिले; उनसे 224 SAP rows बने। 9–12 बजे की Gemini scan 503 के कारण अधूरी रही।
- OpenRouter के वास्तविक phone request में reasoning बंद करने पर **HTTP 200, finish_reason=stop**, लगभग **16.15 सेकंड** में OCR JSON मिला। यह JSON पूरी तरह सही नहीं था: तारीख और कुछ readings गलत थीं। इसे SAP में upload नहीं किया गया।
- बिना इंटरनेट phone test में bundled ML Kit चला। छोटे हस्तलिखित cells के लिए केवल text recognition अपर्याप्त मिला; इसलिए अलग स्थानीय handwritten digit CNN और box processing जोड़े गए।
- SAP login, browser, native Enter/F4, dynamic file input और server file transfer वास्तविक फोन में चले। 12-column file के साथ दो वास्तविक attempts अस्वीकृत हुए: पहले future date, फिर missing measurement reading। वे successful uploads नहीं हैं।
- Station की पहले सफल रही 11-column text format से **फोन पर 224 measurement documents बने, zero errors**। सफल submission APK 1.3.53 से हुआ। Final 1.3.55 में navigation command, completed log counter/loading detection, phase vote और dash-marker का अंतिम सुधार शामिल है। वही readings दोबारा submit नहीं की गईं।
- अंतिम 1.3.55 फोन में install है। WebGUI app button से SAP Logon **1.409s** में खुला। Offline scan **2.450s** में खत्म हुआ: 20 canonical fields में 9 review के लिए भरे, 11 खाली/सुधार योग्य, **zero external requests**। इसे पूरी logsheet की सफल automatic extraction नहीं माना गया है।

## 1. मूल मोबाइल दोष और उपचार

### Native plugin Proxy की Promise समस्या

Capacitor plugins JavaScript Proxy हैं। उन्हें किसी async loader से सीधे return करने पर Promise assimilation `.then` property पढ़ती थी। Native bridge इसे `InAppBrowser.then()` जैसी nonexistent native method मानता था। परिणाम: WebGUI/HTTP के असली काम से पहले hang या not-implemented error।

`ocr.js`, `sapWebgui.js`, `sapWebguiAuto.js`, `appsavyAutoLogin.js` के loaders अब plain wrapper `{plugin}` / `{http}` return करते हैं। Native Proxy regression test ने वास्तविक Proxy जैसे mock पर zero native `.then()` calls सत्यापित कीं।

अन्य सुधार:

- ERP में `aiJam` declaration से पहले state update होने का TDZ दोष हटाया।
- Native POST और body read दोनों कुल deadline/abort के भीतर। Native HTTP text response को स्पष्ट रूप से parse करते हैं।
- Connect timeout अलग, total request timeout अलग। timeout timer cleanup और cancellation guard लागू।
- Quota/permission/model/overload/transport errors अलग दिखते हैं; HTTP 429 को धीमे नेटवर्क की त्रुटि नहीं कहते।
- Spinner error/abort के बाद खुला नहीं छोड़ते। SAP log को toolbar के “Execute” शब्द से success नहीं माना जाता।

## 2. Gemini keys, quota और usage

User के आखिरी निर्देश के अनुसार:

| भूमिका | कॉन्फ़िगरेशन |
|---|---|
| Primary | `GEMINI_PRIMARY_KEY` |
| Secondary | `GEMINI_SECONDARY_KEY` |
| Fallback 1–4 | `GEMINI_PREMIUM_KEY_2`, `GEMINI_PREMIUM_KEY_3`, `GEMINI_GENERAL_KEY_4`, `GEMINI_GENERAL_KEY_5` |
| OpenCode extra | `OPENCODE_API_KEY_ADDITIONAL` |
| Shared station OpenRouter | `OPENROUTER_API_KEY` |

Raw keys रिपोर्ट में नहीं लिखी गई हैं। Owner-authorized OCR keys frontend env allowlist से APK में bundle होती हैं। OpenRouter key साझा station configuration में है; अलग-अलग फोन में key भरना अनिवार्य नहीं। Supabase service-role key frontend allowlist में नहीं है और केवल release uploader के लिए `.env` में रहती है।

Primary/Secondary ही active race starts हैं; बाकी keys fallback हैं। Parallel workers एक ही key/model/photo/prompt पर पहुँचें तो shared in-flight request duplicate generation रोकती है।

### वास्तविक audit

पुरानी पाँच Google keys के phone-native audit में: तीन 429 free-tier quota, एक 403 project access denied, एक 503 high demand मिला। 429 response का quota metric `generate_content_free_tier_requests`, quota ID `GenerateRequestsPerDayPerProjectPerModel-FreeTier`, limit value **20** थी। यह response project/model API quota का प्रमाण है; इससे यह नहीं सिद्ध होता कि किस व्यक्ति ने quota इस्तेमाल किया। नई Secondary से वास्तविक OCR chunk सफल हुआ।

Google AI / Antigravity membership और Gemini API paid project billing अलग चीजें हैं। API quota project पर लागू होता है; उसी project की नई key unlimited quota नहीं देती। Code paid tier सक्रिय नहीं कर सकता।

स्वतः की जाने वाली connection/preflight जाँच अब `countTokens` है, generateContent “Reply OK” नहीं। स्पष्ट manual key audits को automatic scan checks से अलग रखा है।

Terminal availability cache fingerprint पर persist होती है; raw keys cache/report में नहीं। Cache expiry/retry time के बाद keys फिर उपलब्ध हो सकती हैं। Google के वास्तविक retry संदेश को केवल वही बताते हैं जो response में था।

## 3. OpenRouter की वास्तविक समस्या और सुधार

Read-only account audit: HTTP 200, free-tier account, उस समय usage और daily usage **0**; API key limit remaining **100** था। यह key credit cap है, purchased balance का प्रमाण नहीं।

Phone request 1: `openrouter/free` ने Dots model चुना, लगभग **94.48s** के बाद HTTP 200 मिला, पर अंतिम content null और finish_reason `length` था। पूरा generation budget reasoning में चला गया था। इस response को usable OCR नहीं माना गया।

Phone request 2: Gemma free route ने **429 upstream_provider_shared_pool** दिया। यह upstream मुफ्त provider की साझा सीमा थी; इसे user की व्यक्तिगत key का quota खत्म होना नहीं कहा गया।

Phone request 3: Dots free vision route पर `reasoning.effort=none`, `exclude=true` के साथ **16.15s** में पूरा OCR JSON मिला।

Final implementation:

- स्पष्ट free vision route; reasoning बंद।
- `provider.max_price` prompt/completion दोनों zero — paid model route नहीं।
- सीमित deadline के अंदर दूसरी free vision route उपलब्ध; account auth/quota failures पर blind retries नहीं।
- Shared upstream 429 और account-level failure का अलग संदेश।
- केवल अंतिम message content parse होता है; reasoning को OCR answer नहीं मानते।
- Truncated/empty JSON असफल माना जाता है। Actual model provenance report में रहता है।
- Daily Energy, Supply Position और ERP चुने OpenRouter provider पर सीधे चलते हैं; Google preflight/calls नहीं।

Free models की availability, shared pool और handwriting accuracy बदल सकते हैं। सफल transport/JSON extraction को correct measurements का प्रमाण नहीं माना गया है।

अंतिम UI जाँच में Supply Position scan **33.798s** में रुका: Dots route **502 / upstream 401**, Gemma **429**। Daily Energy final APK scan **17.141s** में रुका: Dots **502 / upstream 403**, Gemma **429**। दोनों में वास्तविक error preview आया, usable extraction नहीं हुई और कोई reading/event Apply नहीं किया गया। Spinner अनिश्चितकाल नहीं चला। Supply का test APK 1.3.54 पर था; उसका evidence अगले package-version folder `verification/mobile-keys-1.3.55/` में है। Daily test actual 1.3.55 पर था। Free-provider uptime की यह बाहरी सीमा इस release से समाप्त होने का दावा नहीं है।

## 4. Offline OCR: अलग निर्देश, image processing और digit model

Offline model सामान्य cloud chat agent की तरह arbitrary prompts execute नहीं करता। Owner के “extra prompts केवल offline के लिए” निर्देश को अलग **offline instructions + executable validation profile** में लागू किया है: `src/config/offlineOcrRules.js`। इससे Gemini/OpenRouter prompts नहीं बदलते और कोई cloud call नहीं होती। ये निर्देश offline panel में पढ़े भी जा सकते हैं।

### चरण

1. Photo crop: केवल सही table/remarks region।
2. Printed rule lines की स्थानीय पहचान; paper/shadow का threshold अलग।
3. Guide calibration: vertical/horizontal lines खींचकर ठीक की जा सकती हैं। Operator की calibration confirmation के बिना scan शुरू नहीं होता।
4. हर cell अलग crop, आसपास की grid line हटाने के लिए inset, बड़ा और centered image।
5. Bundled ML Kit Latin/Devanagari text recognition; missing numeric cells पर local handwritten digit CNN।
6. Handwritten digits की connected-component segmentation, wide components की सावधानी से splitting, decimal dot preservation, normalized 28×28 digit input।
7. Source coordinates से वापस उसी feeder/row/hour में mapping।
8. R/Y/B comparison, range check, confidence guard और decimal/order review।
9. Operator को फोटो और editable reading साथ दिखती है। खाली/untrusted reading अपने-आप zero नहीं बनती। जाँच के बाद ही form में transfer होता है।

### वास्तविक phone findings

ML Kit अकेले छोटे handwritten boxes में बहुत कम उपयोगी readings दे पाया। पहले digit pass में beige photo boundary अतिरिक्त अंक बन रही थी। White mosaic margin को threshold estimation से हटाकर ink/paper contrast अलग किया। उसी phone के actual cropped boxes पर स्थानीय model ने `79`, `137`, `49`, `34`, `53` जैसे values सही निकाले। कुछ दूसरे boxes और decimal अभी गलत/कम भरोसे वाले थे। इन्हें confirmed data नहीं माना गया।

कम confidence, R/Y/B conflict और range failure पर entry खाली रहती है और केवल suggestion दिखता है। सुरक्षित automatic cloud fallback offline चयन में नहीं चलता।

अंतिम 1.3.55 real phone test में Wi-Fi और mobile data बंद थे। 13:00 row के **44 physical boxes → 20 canonical fields**, समय **2450 ms**। **9 fields filled, 11 blank/review**, `networkRequests: 0`। Filled values में CUR_GOLA 79, WIND_TF1 49, V33_TF1 34, CUR_TF1 53, OIL_TF1 52, WIND_TF2 49, V33_TF2 34, CUR_UNVAL 60, CUR_CAP 0 थे। यह operator द्वारा confirmed पूरा dataset नहीं है। दो current-phase cells में स्पष्ट dash markers की agreement से CUR_CAP zero सुझाया; अन्य measurement types के dash को zero नहीं बनाते। Phase conflict और `112` जैसे संभावित missing-decimal/range failures खाली रहे। Review checkbox unchecked और transfer button disabled था। कोई offline result SAP को नहीं भेजा गया। Test के बाद Wi-Fi वापस on, mobile-data की पहले की off स्थिति और सामान्य screen-sleep setting बहाल की गई।

### Daily Energy

- Previous/current के दो reading columns की crop/calibration।
- Feeder + आयात/निर्यात/reference क्रम स्क्रीन पर उपलब्ध।
- हर digit box की photo evidence और manual correction।
- Decimal drop या current < previous पर reading रोककर review।
- Reviewed result उसी existing Daily Energy preview में जाता है; automatic save/upload नहीं।

### Supply Position

- Offline Hindi/English raw text recognition और local feeder/time/relay parser।
- केवल स्पष्ट feeder, start time और supported fault type का draft।
- अस्पष्ट text `unparsed` में सुरक्षित; unknown line को clean/no-event प्रमाण नहीं माना जाता।
- Offline events low-confidence शुरू होते हैं; शामिल करने के लिए manual review चाहिए।
- Raw recognized text और original photo preview में उपलब्ध; existing event editor से सुधार/add किया जा सकता है।

### Upload to ERP

- Station sheet के 64 physical leaf columns और 28 rows का template; half-hour rows भी geometry में शामिल हैं।
- 1–8 चुने घंटे प्रति offline batch।
- B/R/Y cells अलग पढ़े जाते हैं; agreement/conflict evidence बनी रहती है।
- Reviewed canonical values existing ERP point expansion से form में जुड़ती हैं। Blank boxes export में fabricated reading नहीं बनते।

### Local model और सीमा

ONNX MNIST-8 official model (~26 KB weights) को fixed, audited Conv/ReLU/MaxPool/MatMul architecture के JavaScript CPU execution में रखा है। Model और JSON APK के assets में bundled हैं; पहली scan के लिए model download नहीं चाहिए। Local calculation official ONNX sample class से match हुई। **MNIST accuracy को इस logsheet की accuracy नहीं कहा गया है।** Photo handwriting, joined digits, poor lighting और crooked grids पर manual review आवश्यक है।

## 5. SAP WebGUI / mobile upload

- Content main frame में मिला; empty overlay iframes को application canvas नहीं माना।
- Valid transaction `ZPM_MEASPOINT_COUNT` है। Invalid `ZPM_UPLOAD` migration संभाली गई।
- Native plugin loader hang हटाया; WebGUI के वास्तविक app button से SAP login खुला।
- T-Code Enter के लिए actual InAppBrowser WebView target को focus कर Android key dispatch। SAP के intermittent first attempt के लिए bounded retry।
- Menu fallback में innermost exact text को double-click; broad ancestor पर निर्भरता हटाई।
- Native F4 के बाद SAP का dynamic `input[type=file]`; DataTransfer से फोन में बनी `.txt`, confirm, server `/Z/temp/...` path।
- Measuring Point Reading, Text TAB Delimited, Background; Execute एक बार। Backup F8 नहीं।
- Hidden loading element को visible नहीं मानते; CSS dimensions/display/visibility/opacity जाँच।
- Actual result log text और `title="Error"` वाले red icons पढ़ते हैं। “Enter a measurement reading” भी failure है।
- Toolbar “Execute EmphasizedEnterx” success नहीं है। Unconfirmed/mixed/error response uploaded flags नहीं लगाता।

### File format diagnosis

पहला वास्तविक 224-row attempt: slash DD/MM date को SAP ने future समझा। उसके बाद MM/DD किया। दूसरा attempt: 12-column spreadsheet-style file में सभी 224 rows “Enter a measurement reading” से rejected हुईं। Original reading column populated था; यह OCR खाली होने की समस्या नहीं थी।

1.3.52 में SAP UI flows के लिए station की पुरानी successful text file के अनुसार compatibility representation जोड़ी:

- 11 columns; spreadsheet वाला Measurement Range Unit हटता है।
- MM-DD-YYYY date।
- `1.00.00 PM` जैसे AM/PM time।
- Numeric readings बिना अनावश्यक trailing `.00` के।
- Measured numeric value बदली नहीं जाती; reference/spreadsheet 12-column default parser/round-trip अलग सुरक्षित है।

Final live result: **14-10-2026, 06:51:56 IST**, SAP Display logs में **224 entries**, counters **0 abort / 0 error / 0 warning / 224 information**, और वास्तविक “Measurement document … created” messages मिले। उदाहरण: **763705961, 763705963, 763705964**; status में **763706670** भी बना। IDs को contiguous range नहीं माना गया।

यह submission 1.3.53 phone APK में हुआ; intermittent navigation के दौरान phone के native bridge diagnostics से सहायता दी गई थी। File creation, file transfer और Execute फोन APK में ही हुए। Final 1.3.55 का पूरा unattended SAP resubmission नहीं किया: वही accepted measurements दोबारा बनाने से बचाया गया। Final version पर WebGUI open, installed version, offline scan/review guard और accepted-hours preservation की जाँच अलग हुई।

पुराने UI ने visible log lines की गिनती लगभग 17 दिखाई; वास्तविक total 224 था। नया parser चार SAP counters से total लेता है और completed Display logs को stale loading placeholder से पहले पहचानता है। Corrected parser को वास्तविक phone DOM पर चलाकर `ok=true, err=0, rec=224` सत्यापित किया गया। Recovery bridge में केवल इसी factual result को भेजा गया, कोई नया Execute नहीं हुआ। Confirmed phone flags **[13,14,15,16]** हैं।

Artifacts: `verification/mobile-keys-1.3.53/sap-accepted.json`, `sap-accepted.png`, `sap-confirmed-app-state.json`।

All-rejected attempts के केवल 13–16 hours के गलत historical uploaded flags हटाए गए थे; successful submission के बाद ये flags सुरक्षित हैं। दूसरे dates/hours के flags नहीं हटाए।

## 6. बदली/जोड़ी गई फाइलें

| फ़ाइल | बदलाव |
|---|---|
| `src/lib/ocr.js` | Native loader wrapper, HTTP deadline, ordered keys, countTokens preflight, in-flight dedupe, explicit provider dispatch, version |
| `src/lib/ocrAvailability.js` | Error aggregation, fingerprinted persistent availability, expiry/retry, cancel/deadline |
| `src/lib/alternativeOcr.js` | Free vision requests, shared station key, reasoning disabled, bounded fallback, offline native bridge |
| `src/lib/offlineGrid.js` | Physical grid, calibration, crops/mosaics, RYB mapping, daily two-column readings, review guards |
| `src/lib/digitCnn.js` | Local fixed CNN, ink threshold, segmentation, decimal/components, confidence |
| `src/config/offlineOcrRules.js` | Offline-only instructions और executable abstention rules |
| `src/lib/erpOcr.js` | Provider dispatch, OpenRouter canonical extraction/actual model, original Gemini error handling |
| `src/lib/remarksParser.js` | Provider dispatch, offline local draft parser, unparsed/raw evidence, review flags |
| `src/lib/erpTemplate.js` | Correct date wire, explicit station-compatible text conversion |
| `src/lib/sapWebgui.js` | Native loader/open handling |
| `src/lib/sapWebguiAuto.js` | Native keys, bounded navigation retry, exact menu leaf, real result/error detection |
| `src/lib/appsavyAutoLogin.js` | Native Proxy wrapper regression fix |
| `src/lib/updater.js` | Canonical + legacy manifest aliases |
| `src/components/OfflineOcrPanel.jsx` | Three-provider chooser, crop/calibration, photo-backed review, instructions, manual transfer |
| `src/components/DailyEntry.jsx` | Provider choice sync, offline reviewed result → existing preview, camera routing |
| `src/components/SupplyPosition.jsx` | Provider-specific scan, offline image size/raw preview |
| `src/components/ErpUpload.jsx` | TDZ fix, provider-aware preflight/camera, reviewed offline import, SAP wire export |
| `src/App.jsx` | Per-screen provider/offline panel |
| `vite.config.js` | Explicit OCR env allowlist; service role excluded |
| `.env` | Owner-authorized keys and release-side credential; raw secrets omitted here |
| `android/app/src/main/java/com/kauriram/energy/OfflineOcrPlugin.java` | Bundled Latin/Devanagari recognition, boxes/confidence, background executor/cleanup |
| `android/app/src/main/java/com/kauriram/energy/MainActivity.java` | Offline plugin registration before Bridge creation |
| `android/app/build.gradle` | Model dependencies, ARM ABIs, versionCode/name, station signing |
| `android/variables.gradle` | minSdk 23 for bundled model support |
| `package.json`, `package-lock.json` | Release version, reproducible native patch postinstall |
| `public/offline-digit/*` | Bundled model weights, source hash/license information |
| Android launcher assets | Existing station icon regenerated with Capacitor assets |
| `scripts/patch_capgo_android.mjs` | Reproducible native Enter/F4 extension; WebView focus / screen awake during upload |
| `scripts/configure_owner_keys.mjs` | Ordered station env key configuration |
| `scripts/publish_release.mjs`, `scripts/upload_update.mjs` | Service-role release uploader, canonical manifest, stdin credential, public APK hash validation |
| `scripts/verify_mobile_apk.mjs` | Dynamic version, APK/dist byte comparison and SHA256 |
| `scripts/package_source.ps1` | Essential source + Android ZIP, build/cache exclusion, 20 MB limit, service-role exclusion |
| `scripts/verify_source_zip.mjs` | ZIP contents, Android/build essentials, ordered OCR env entries, size/hash और server credential absence की जाँच |
| `scripts/bump_release.mjs` | Synchronized package/Android/app version |
| `scripts/prepare_digit_model.mjs` | Official model download/conversion, source hash and weights |
| `scripts/test_offline_grid.mjs`, `test_digit_model.mjs`, `test_ocr_choices.mjs`, `test_sap_live_logs.mjs` | Offline geometry/guards/model, provider isolation, actual SAP error regression |
| `scripts/test_mobile_ocr_recovery.mjs`, `test_native_proxy_loaders.mjs`, `test_erp_upload.mjs` | Native timeout/key/quota/date/round-trip regression coverage |
| `scripts/mobile_*.mjs`, `audit_openrouter.mjs` | Phone-only UI/native requests, screenshots, scan/key/SAP diagnostics; account audit is separately labelled read-only PC metadata |
| Plan / release notes / this report | Implementation, validation and remaining limitations |

## 7. Validation

- ERP template/extraction/round-trip suite: **77 passed** on the revised date implementation.
- Mobile request/key/permission recovery: **16 functional checks** passed.
- SAP driver/controller suite: **80 groups passed** before final compatibility addition; final run stored with release artifacts.
- Native Proxy regression: passed, zero native then() calls.
- Explicit provider choice: all three flows issue only the selected provider's requests; offline path has no cross-provider request.
- Geometry/phase/abstention/date/wire guards: passed.
- Official MNIST sample: local fixed CNN class matches official expected class (2).
- Actual SAP missing-reading/red-icon fixture: rejected as failure; toolbar text cannot succeed.

Artifacts are in versioned `verification/mobile-keys-1.3.48/` through `1.3.55/` and the versioned build logs. Intermediate APKs are not claimed as the final release. Final APK/source verification and channel publication are recorded below.

## 8. प्राथमिक स्रोत

- [Gemini API billing](https://ai.google.dev/gemini-api/docs/billing/) और [project rate limits](https://ai.google.dev/gemini-api/docs/rate-limits) — API billing vs subscription, project limits।
- [ML Kit Android Text Recognition](https://developers.google.com/ml-kit/vision/text-recognition/v2/android) — bundled Latin/Devanagari recognizers।
- [ONNX MNIST model card](https://github.com/onnx/models/tree/main/validated/vision/classification/mnist) — official architecture, preprocessing, model license।
- [OpenRouter Free Router](https://openrouter.ai/openrouter/free), [Dots free vision model](https://openrouter.ai/dots-studio/dots-3-note-preview:free), [reasoning controls](https://github.com/OpenRouterTeam/docs/blob/main/guides/best-practices/reasoning-tokens.mdx) — free vision routing और thinking budget।

## 9. Final verification

**SAP submission प्रमाणित: 224 documents, zero errors।** उपलब्ध OCR 12 अक्टूबर 2026 के 13–16 बजे का है। पूरी photo/पूरे दिन का automatic OCR complete नहीं है।

| अंतिम जाँच | परिणाम |
|---|---|
| APK | `releases/Kauriram-Energy-v1.3.55.apk` — **37,927,175 bytes** |
| SHA-256 | `d262c0bbd51aa95d5564fe766b92fe382612328825f248f19035fb05e64c53fa` |
| Android | `com.kauriram.energy`, version 1.3.55, build 62, minSdk 23, ARM64 + ARMv7, station icon |
| Signature | पुराने station certificate से match: SHA-256 `bac635c24a3327d1e7c04f62fb585727e1195d8af781cfd73df82b20d15a8260` |
| Bundled web assets | 32 files, final dist और APK के bytes identical |
| Installed phone | V2219 Android 16 पर App.getInfo ने version 1.3.55 / build 62 की पुष्टि की |
| WebGUI | वास्तविक app button → SAP Logon, 1409ms |
| Offline | 2450ms, 9/20 fields filled, 11 review, zero external requests; transfer disabled |
| Successful hours | final phone state में 12-10-2026 के `[13,14,15,16]` सुरक्षित |
| Update channel | **Published + public APK SHA-256 verified**, manifest latestVersion 1.3.55; canonical और पुराने aliases compatible |
| Source package | `Kauriram-Codebase-v1.3.55.zip`, Android सहित, 20 MB से कम सीमा; actual size/hash अलग `delivery-verification.json` में |
| Desktop delivery | `C:\Users\Sandeep\Desktop\Kauriram-v1.3.55` में APK, source ZIP, report, plan, release notes, uploaded TXT और SAP proof |

APK public link: [Kauriram 1.3.55](https://<your-supabase-project>.supabase.co/storage/v1/object/public/updates/kauriram-v1.3.55.apk)। पुराने compatible APK में app खोलने पर update checker नया version दिखा सकता है; Android installer की सामान्य user confirmation जरूरी रहती है।

Evidence: `verification/mobile-keys-1.3.55/apk-verification.json`, `apk-signature.log`, `published-manifest.json`, `webgui-result.json`, `offline-erp-result.json`, `final-device-state.json`, `daily-scan.json`, `supply-scan.json`; SAP proof और phone-generated uploaded `.txt`: `verification/mobile-keys-1.3.53/sap-accepted.*`, `phone-sap-accepted.txt`।

Source ZIP में आवश्यक source, Android project/Gradle wrapper, station signing file, bundled digit model और owner-authorized OCR `.env` configuration हैं। `node_modules`, Android build/Gradle caches, local SDK path और Supabase service-role credential शामिल नहीं। Rebuild के लिए dependencies/Android SDK download अलग होंगे। Release uploader को service-role credential स्थानीय environment में देना होगा।

शेष व्यावहारिक सीमाएँ: Google project billing/access/quota code से बढ़ता नहीं; OpenRouter free upstream कभी 502/429 दे सकता है; handwriting के लिए offline review जरूरी है। Daily Energy और Supply Position की पूरी सफल live extraction का प्रमाण उपलब्ध नहीं है। ये सीमाएँ real phone results के साथ दर्ज हैं, सफल upload के साथ मिलाकर नहीं दिखाई गई हैं।

## 10. नया 1.3.56 — cloud grid, grayscale और station rules

Owner के 14 अक्टूबर के निर्देश पर Upload to ERP में calibrated grid अब **Gemini 3.8 Flash और OpenRouter Free** पर भी लागू है। पूरा image छोटा करके एक साथ पढ़ने की जगह 32 तक बड़े, labelled physical boxes का page जाता है। Hour/column identity local code तय करता है; उत्तर के feeder/column अनुमान पर निर्भरता घटती है। 13:00 के 44 physical boxes के लिए 2 logical pages। Unknown ID ignore, duplicate/missing ID unread; ambiguous या खाली pixel से zero नहीं गढ़ते।

Default grayscale +20% soft contrast, 0–40% control, original color mode और actual request preview। Hard threshold से gray/faint ink या decimal नहीं मिटाते। Original source evidence सुरक्षित रहती है। केवल संदिग्ध fields को दूसरे view से दोबारा पढ़ सकते हैं। अलग readings पर automatic agreement/repair नहीं; manual review।

नई cloud confidence minimum 0.90। अंतिम owner निर्देश के अनुसार 132 kV voltage/current में सबसे साफ/high-confidence phase reference है; उसके आसपास ±2 का वास्तविक अंतर सामान्य। पहले का fixed R-reference supersede हुआ। बड़ा अंतर review; 33 kV current disagreement strict review में। R/Y/B की actual readings अलग सुरक्षित हैं।

Owner के station plausibility rules cloud और offline ERP grids में:

| Reading | जाँच |
|---|---|
| 63 MVA oil/winding | 30–60°C |
| 40 MVA oil/winding | 30–68°C |
| Transformer load | लगभग 2:1; configurable sanity tolerance 1.6–2.4; बाहर दोनों fields review |
| Transformer AMP | `abs(CUR_TF1 − 2×CUR_TF2) ≤ 3 A`; बाहर दोनों fields review |
| 132 kV | 123–146 inclusive |
| 33 kV | सामान्य 32–36; 31–<32 विशेष low-voltage warning के साथ स्वीकार; बाहर review |
| 132 kV R/Y/B | Clearest phase reference; voltage/current में ±2 अंतर सामान्य, actual phase values अलग सुरक्षित |

ये operator के normal-operation review rules हैं; universal equipment limits का दावा नहीं। कोई अंक काटकर/जोड़कर, load divide करके या guessed decimal लगाकर इन सीमाओं में फिट नहीं किया जाता। Existing SAP load unit MW सुरक्षित है; इसे MVA में convert नहीं किया। Manual correction/photo confirmation उपलब्ध है। Reading date और ERP Log Date अलग हों तो reviewed import रोका जाता है। Grid स्वयं SAP Execute नहीं करती।

पहले से मौजूद oil/winding gap review नई grid में भी: 63 MVA अधिकतम 3°C, 40 MVA 5°C। हर phase के फोटो के नीचे अलग editable value है। Unknown phase blank रहती है। Reviewed grid rows पर पुराना random phase spread, word-voting और forced load-doubling bypass है; repeated normalization और SAP TXT round-trip ने actual values को unchanged सत्यापित किया। Common bus line-voltage points reference से derived हैं; bus R/Y/B अलग recorded values हैं।

पहले 1.3.56 candidate के वास्तविक phone tests में Gemini **151.271s / 20 fields filled**, OpenRouter Dots free **28.052s / 19 filled** मिले। Filled count accuracy नहीं है। Captured raw replies पर नवीन guards का **local replay** अलग है; fresh model scan नहीं। Candidate A evidence `verification/mobile-keys-1.3.56/candidate-a/` में है। Candidate B (final phase/gap rules से पहले) OpenRouter 15.884s / 19 fields; preview coloredPixels=0।

Detailed per-file implementation: `CLOUD_GRID_OCR_IMPLEMENTATION_2026-10-14.md`। नए modules: `src/lib/cloudGridOcr.js`, `src/config/erpStationRules.js`; shared grid/panel/ERP import, original-image orientation provider dispatch और offline rules बदले। New regression scripts `test_cloud_grid.mjs`, `test_station_ocr_rules.mjs`; real phone UI `mobile_cloud_grid_verify.mjs`; captured reply replay अलग script में। Version package/lock/app/Android में 1.3.56 / code 63 है।

Regression: cloud ID/geometry/decimal/blank/phase/recheck checks, station exact boundaries/ratios, existing offline/provider checks pass। ERP suite **77 passed**। Native Proxy test उसके documented mock loader के साथ pass; बिना loader का direct run valid mocked test नहीं था। किसी mocked run को live extraction नहीं माना गया।

### अंतिम 1.3.56 APK की वास्तविक phone जाँच

- Installed app: `com.kauriram.energy`, **1.3.56 / build 63**, V2219 Android 16।
- Original photo का 12-10-2026 13:00 calibrated grid, OpenRouter free Dots route: **15.285s**, 2 completed pages, **17/20 canonical fields filled**, 3 review में, no request error।
- 132 kV phase voltage **R137 / Y138 / B138**: ±2 tolerance में मान्य और अलग phase inputs में सुरक्षित। Transformer AMP **53 / 26 A**, load **11.2 / 5.6** जाँच pass।
- गलत/अस्पष्ट winding reading `40` vs oil `52` का gap guard और feeder `27/87/27` conflict ने automatic acceptance रोकी।
- Targeted original-color retry: **4.029s**, **एक request page**, 18/20 canonical fields filled। `WIND_TF2` में view disagreement और `CUR_BASGAON` में phase conflict शेष; दोनों खाली/सुझाव/manual review में। Full day या all values correct होने का दावा नहीं।
- Actual request preview **1200×1456**, **coloredPixels=0**; original source crops color में सुरक्षित।
- Review checkbox unchecked, transfer disabled; कोई Apply/SAP Execute नहीं। पहले सफल 12 अक्टूबर के hours `[13,14,15,16]` अपरिवर्तित। Phone की temporary stay-awake setting 0 बहाल; Wi-Fi on।

APK: **37,946,779 bytes**, SHA-256 `2ab945e5fd594717d74bf418f3e81c2ddadcab919ffd1b1e7bbeb498db04b3b6`। Same station signer SHA-256 `bac635c24a3327d1e7c04f62fb585727e1195d8af781cfd73df82b20d15a8260`। **32 dist/APK assets byte-identical**।

Evidence: `verification/mobile-keys-1.3.56/cloud-grid-openrouter-phone.json/png`, `cloud-grid-openrouter-preview.jpg`, `cloud-grid-openrouter-retry-phone.json/png`, `cloud-grid-guard-replay.json`, `apk-verification.json`, `apk-signature.log`। Final publication और source delivery status अगले block में है।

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



## 11 November 2026 — audit corrections and larger phone buttons

v1.3.90 audit fixes verified on VIVO 10BD4K01930007X; 20 targeted suites passed. v1.3.91 production Release follow-up disables debugging. Detailed changes, evidence, operations and remaining server/live-test limits: **AUDIT_FIX_CHANGE_REPORT_1.3.90.md**. Build: npm ci, npm run cap:sync, then powershell -ExecutionPolicy Bypass -File scripts/build_android.ps1 (JDK17, Release default).

### v1.3.91 / 98 — production build follow-up

After the owner reported Play Protect blocking, inspected the merged permission list and changed distribution from Debug to signed Release; debugging is disabled, same signer/package retained. Release build passed. Play Protect verdict is NOT proven fixed, no protection disabled. The VIVO disconnected before the final production installation check. See RELEASE_1.3.91.md and PLAY_PROTECT_REVIEW_1.3.91.md.


## अंतिम प्रत्यक्ष परीक्षण — Play Protect रोक अभी बनी है

VIVO 10BD4K01930007X पुनः जुड़ने के बाद v1.3.91 का hash-matched APK सामान्य Android Package installer से खोला। “App scan recommended” पर Google का “Scan app” चुना; परिणाम **Harmful app blocked / This app may be harmful** आया। More details ने कोई विशेष malware category नहीं बताई। **Install anyway नहीं चुना**, Play Protect बंद नहीं किया और blocked APK को ADB से जबरन install नहीं किया। फोन पर v1.3.90/code97 ही है। Debugging-off को detection का समाधान मानना गलत होगा।

यह genuine Google classification का प्रमाण है, लेकिन specific source cause या false-positive का प्रमाण नहीं। नया production release अभी user-install acceptance में fail है। Screenshots: verification/audit-fixes-1.3.90/play-protect-block-v91.png; structured result: play-protect-v91-result.json.

v1.3.91 public artifact/hash और manifest पहले प्रकाशित हुए थे। उसके बाद पुराने v1.3.90 manifest को वापस करने वाली command automatic approval review ने “blocked by policy” कहकर अस्वीकार की; rollback executed नहीं हुआ। अगला channel status independently पढ़कर delivery record में दिया जाएगा। इस बाधा को छिपाकर release fully verified नहीं कहा जा सकता।

अपील का draft PLAY_PROTECT_APPEAL_DRAFT_1.3.91.md में है। Google form में VirusTotal-uploaded APK hash/email की जरूरत है। Public VirusTotal upload या appeal submission नहीं की गई; अलग explicit owner authorization और email चाहिए, क्योंकि APK में owner-authorized station OCR keys bundled हैं। सामान्य Google Play Protect scan में APK Google को भेजना user के install/scan diagnostic के तहत किया गया।


### v1.3.94 अंतिम delivery ·14 नवंबर2026

- Final signed APK35 MB (34,956,552 bytes), code101; SHA-256 `1bed9ad8007c6b407a0d423b02b2a665e8ada4b240a11b6c8c1772ed162a02cb`।
- Update channel manifest और पूर्ण public download hash मिलान सफल।
- VIVO पर install/run, camera preview4096×3072, compact sync errors, gallery-to-ERP grid91/94 boundaries और तारीख14→13→12→13→14 जाँची। परीक्षण के बाद USB अलग हुआ; installed APK pull-back hash अलग से पूरा नहीं हुआ।
- रिकॉर्ड बैकअप94Daily/31Supply/4Tripping/8Remarks वास्तविक DocumentsJSON से जाँचा।
- अंतिम नई तारीख fix: ERP local midnight की UTC serialization हटाई; dateUtils.addIsoDays स्थानीय कैलेंडर का एक दिन बदलता है।
- इस चरण में नया paid/free AI OCR call, SAP upload या AppSavy write नहीं। Play Protect clearance प्रमाणित नहीं।
- Source baseline v1.3.91 से79 source/test/build files बदलीं (42modified/37new)।

### v1.3.95 follow-up ·15 नवंबर2026

- SAP Auto-Upload के बाद पहले केवल “Last Measuring Values” selection form खुलता था। `src/lib/sapLastValues.js` अब selection form को पहचानकर एक बार सुरक्षित `Execute` करता है और Date of Measurement + Time of Measurement + Measurement Reading वाली वास्तविक ALV table आने तक जाँचता है। Upload form, login/error page और hidden loading overlay पर यह action नहीं चलता।
- VIVO `10BD4K01930007X` पर 13-11-2026 के 09:00–16:00 घंटे का mobile OCR review पूरा हुआ: operator correction के बाद 448/448 readings भरीं; SAP ने 448 measurement documents created लौटाए; 13.11.2026 16:00 की latest row SAP table में दिखी।
- 15:00 63 MVA MW का अस्पष्ट अंक operator ने 6.8 किया; 12:00 40 MVA MW के फोटो अंक को 8.9 से 3.9 सुधारा। इन corrections को बिना पुष्टि SAP में नहीं भेजा गया।
- Header और सभी print/JPG/PDF canvas exports में line-wise plaques हटाकर shared glossy header surface की गई; saffron और teal branding verification दोनों पास।
- Tests: `npm run build`, `test_v88_sap_last_values.mjs`, `verify_report_branding.mjs saffron`, `verify_report_branding.mjs teal` पास।

### v1.3.96 SAP Remarks सुरक्षा fix ·15 नवंबर 2026

- SAP upload के लिए `buildErpText(..., {sapLegacy:true})` अब `Remarks ( If any)` को हमेशा खाली बनाता है। अनुमानित phase/temperature, zero-marker और operator-approval context केवल स्थानीय review में रहता है; SAP TXT में कोई internal OCR remark नहीं जाता।
- `test_sap_blank_remarks.mjs` जोड़ा गया और reference-phase, temperature-provenance तथा v90 audit regressions को नए contract के अनुसार अपडेट किया गया।
- 13-11-2026 17:00–22:00 के पहले से बने 334 SAP documents को duplicate से बचने के लिए resend नहीं किया गया; उस पुराने upload के remarks इस app build से retroactively नहीं बदलते।

### v1.3.99 release hardening ·16 नवंबर 2026

- OCR provider chain, compact prompts, quota fallback और station `.env` key entries को v1.3.98 के समान रखा गया; कोई नया OCR provider call या model downgrade नहीं किया गया।
- Supply Position का explicit Save अब local `saveSupplyDay()` के बाद केवल एक awaited `pushSupplyDay()` करता है। पुराने fire-and-forget + awaited दोहरे push को हटाया गया, जिससे दूसरे फोन पर duplicate/racing sync और misleading green status का जोखिम घटता है।
- Android `allowBackup=false` किया गया; app का in-app backup/restore workflow बना रहा।
- Version metadata 1.3.99 / code 106 aligned; focused release assertions 8/8, explicit-save 52/52, updater 57/57 और OCR/grid/camera, Daily Energy, Supply/Monthly/MVA, SAP तथा AppSavy targeted suites पास।
- Signed APK VIVO `10BD4K01930007X` पर install/readback के बाद launch हुआ; public update manifest और APK hash स्थानीय artifact से मिले।

### v1.4.6 · 19 नवंबर 2026 — box-level selective OCR और power guards

- VIVO पर 17-11-2026 के 17:00–24:00 वाली वास्तविक फोटो में grid 94 में 93 printed lines पर lock हुआ। v1.4.5 scan में targeted retry के बाद 176 में 108 readings सुरक्षित स्वीकार हुईं और 68 अस्पष्ट/conflicting readings review में रुकीं। इन्हें ERP table या SAP में transfer नहीं किया गया।
- Focused second-read evidence अब original और grayscale box को अगल-बगल बड़े आकार में देता है। इससे लंबा कम-resolution strip हटता है और केवल suspect boxes provider को दोबारा भेजे जाते हैं।
- Current, voltage, temperature और power fields के लिए अलग confidence floor है। साफ, सीमा के भीतर phase को केवल generic 0.85 confidence के कारण तीनों phase में दोबारा नहीं पढ़ा जाता; 8/0, 7/2, 3/8, blank, decimal और range conflict की रोक बनी है।
- Transformer MW को उसी transformer/hour के Amp ÷ 5 और MVA को Amp ÷ 4.89 से cross-check किया जाता है। बड़ा अंतर photo candidate को बदलता नहीं; वह review में रुकता है और formula केवल suggestion दिखाता है। Positive whole-number MW स्पष्ट operator approval के बिना SAP TXT में नहीं जा सकता।
- Coarena के incomplete response को ठीक करने के लिए response budget 8192 और no-reasoning mode लगाया। Live probe में जवाब मिला, पर decimals भरोसेमंद नहीं थे; इसलिए वह formula/photo guards के बिना ground truth नहीं है। Euron daily allowance वाला HTTP 403 अब invalid key नहीं, quota और अगला UTC reset दिखाता है।
- 38/38 release regressions तथा focused crop, provider, Daily accuracy, transformer power और ERP decimal tests पास। Android build 114 / app v1.4.6। External provider overload/quota फिर भी scan time को प्रभावित कर सकता है; release हर handwritten digit की automatic certainty का दावा नहीं करती।

### v1.4.10 · 22 नवंबर 2026 · Android build 118

Daily Energy में पास से लिए पिछली और वर्तमान के कॉलम का चयन, तीनों OCR स्क्रीन का स्क्रॉल और ERP में कमजोर सीमा के पीले संकेत सुधारे गए। VIVO के लाइव फ्रेम में 25 छपी पंक्तियाँ मिलीं। उसी फोन पर स्कैन के दौरान प्रीव्यू से नीचे मीटर टेबल तक स्वाइप किया गया। तीनों स्क्रीन की अलग मोबाइल टच जाँच और दो ERP फोटो की तुलना का विवरण [रिलीज़ रिपोर्ट](RELEASE_1.4.10.md) और [कार्यान्वयन योजना](IMPLEMENTATION_PLAN_1.4.10.md) में है।

### v1.4.11 · 22 नवंबर 2026 · Android build 119

Daily और ERP में ग्रिड की पुष्टि से पढ़ने वाले बटन तक का रास्ता VIVO पर जाँचा। 21 नवंबर की असली ERP फोटो पर 112/176 अंक मिले। 63 MVA के तेल, MW और MVA कॉलम में खिसकाव मिला। इसके उदाहरण और सुधरे बटन के परीक्षण [रिलीज़ रिपोर्ट](RELEASE_1.4.11.md) में दर्ज हैं।

## v1.4.13 operational update
- ERP transformer-column review now holds probable Oil/MW/MVA column shifts with original evidence.
- SAP TXT import decodes integer temperature values written as N.00.
- 132 kV current companion phase estimates stay within station tolerance.
- VIVO device acceptance completed with 1.4.13, grid boundary review, OCR review gate, and visible Supabase error state.
- Focused regression set passed: 42/42. Broader legacy ERP harness: 74/77, with 3 stale provider-session mock assumptions.

## v1.4.14 operational update
- Transformer Oil/MW/MVA column-shift review gate added and preserved.
- SAP TXT integer temperature import fixed.
- 132 kV companion phase rule corrected to random ±1–3.
- v1.4.14 artifact verified signed and non-debuggable.

## v1.4.15 audit update (10-12-2026)
- Grid review now retains distinct warnings/errors, ±0.5 px tolerance, column registration and pattern evidence, and selected-hour weak-line diagnostics.
- ERP raw readings are checked for feeder-limit, MW/MVA and column-shift signals before estimates. Daily spare-row geometry and reference-phase anchor limits are also checked.
- JPEG Blob previews release obsolete canvases and URLs, preserve original OCR pixels, and use the faster verified WebView encoding route. Memory/allocation failures are recorded.
- UFR missing-time instructions and a stale-cloud-pull race in tripping sync have been fixed. ERP regression 77/77 and tripping regression 28/28 passed.
- The new strict geometry rules remain in advisory mode pending the clean-photo acceptance threshold. Full photo evidence and release checks are recorded in RELEASE_1.4.15.md.

## v1.4.16 operational update (11-12-2026)
- ERP auto-grid uses 13-band column-ID registration on curved perspective photos, tracking each printed column; actual tilted sample support 4.76% → 97.88%, strict errors 2 → 0 and warnings 38 → 2. Clean sample 0 errors and 1 warning.
- Targeted three-phase recheck now covers clipped first digits, plausible-but-wrong single-digit substitutions, abrupt duplicate row values and significant phase disagreement. Original photo context allows writer-specific 3/7 comparisons without erasing ink. Corrections require independent literal recheck evidence; uncertain values remain in review.
- Actual earlier Gemini samples for 4 Dec 22:00 T/F-II: 37/38/38. Prior 78 and corrected 38 preserved; source/phone WebView replay verified that correction. Latest live `vivo-final-cross-clean`: 22/22, 20 exact + 2 station estimates, no mismatch/hold. `vivo-final-rank-peak`: 86/110, 24 held; manual comparison of 104 fields: 74 exact, 10 estimates, 19 held, 1 mismatch (temperature 46→48). Current 22h R37/Y18/B78 remained under review; final context request still received Coarena after fallback. Live OCR reliability for that glyph is not yet established consistently.
- Single-phase main-equipment 8/18/78 without a corroborating nearby current triggers focused triplet reread. The bounded final context retry ranks glyph conflicts by proportional severity and prefers another vision provider, preserving the ordinary fallback chain. Regression checks passed. Temperature confidence ≤.90 with two matching clear neighbours and ≥2°C divergence now triggers photo review, never automatic interpolation; targeted regression passed. Final live acceptance and signed readback pending. See RELEASE_1.4.16.md and IMPLEMENTATION_PLAN_1.4.16.md for details.

### v1.4.16 final mobile verification — 11-12-2026

VIVO V2219 पर अंतिम APK में दोबारा वास्तविक scan: साफ फोटो 22/22, 0 mismatch, 0 review; टेढ़ी फोटो 83/110, 27 review, जाँची गई 104 fields में 0 स्वीकृत गलत reading। 19:00 पर गलत 48 और 22:00 में 38 का विवाद review में रुका। ग्रिड support 97.884%, 0 errors / 2 warnings। अंतिम signed APK version 1.4.16 / 124 का installed hash `a00a0428f40e4937a4f1af79eb4e32a3ff7fb2feb9c1ad591c198683eaab833e` समान मिला। पुराने records और OCR cache सुरक्षित। Update channel v1.4.14 पर यथावत, क्योंकि automatic 38 live confirmation बाकी है। विस्तृत evidence RELEASE_1.4.16.md।

### v1.4.17 — 12 दिसंबर 2026

OCR अब छपी खड़ी लाइन से जुड़े अंक के लिए मूल बॉक्स और हल्की की गई ग्रिड लाइन वाला दृश्य पढ़ता है। 22:00 के वास्तविक VIVO OCR में मिला R37/Y38/B38 अंतिम स्वीकृति नियम से सत्यापित है। अस्पष्ट Y पर फ़ोटो में मिले B38 को समीक्षा सुझाव के रूप में दिखाने का रास्ता भी सत्यापित है। साफ़ फोटो के लाइव परीक्षण में 22/22 फ़ील्ड भरे। तिरछी फोटो के व्यापक परीक्षण में बची Oil T/F2 त्रुटि और समीक्षा वाले फ़ील्ड RELEASE_1.4.17.md में दर्ज हैं। Signed v1.4.17 / code 125 का इंस्टॉल किया हुआ APK रिलीज़ फ़ाइल से SHA-256 मिलान में सही है।
