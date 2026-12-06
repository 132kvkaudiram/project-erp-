# v1.3.82 — 23 अक्टूबर 2026 — Android code89

## लागू सुधार

Maximum Load of 33KV side की रिपोर्ट में चुनी Daily Energy तारीख से एक दिन पहले की तारीख जाती है। उदाहरण: 23-10-2026 का रिकॉर्ड खोलने पर कार्ड पर रिपोर्ट दिनांक 22-10-2026 है; शेयर फोटो की ऊपर वाली तारीख और JPG filename दोनों 22-10-2026 होते हैं। आज की सिस्टम तारीख पर निर्भरता नहीं है, इसलिए पुराने रिकॉर्ड, महीने/साल बदलने और leap-year के दिन सही हैं। गलत तारीख पर share बंद रहता है।

MVA फोटो और कार्ड से समय का विकल्प हटाया गया है। फोटो में generation timestamp भी नहीं है, जिससे दूसरी/current तारीख भ्रम न पैदा करे। फोटो में तारीख, ऐप आइकन सहित स्टेशन header, Maximum Load of 33KV side, केवल कुल MVA और developer footer रहता है। पुराने stored time को migration से हटाया नहीं जाता, लेकिन output में इस्तेमाल नहीं होता।

MVA टेक्स्ट का अनुपात संतुलित है: तारीख 64px bold, station अधिकतम 40px, शीर्षक 46px, कुल 76px (पहले 116px) और footer22px। Canvas1080×820 है। Header के बाएँ 96px का छोटा app icon है; टेक्स्ट को अलग चौड़ाई दी गई है। Supply Position की फोटो में भी header के बाएँ 112px का वही icon है। Supply PDF इसी फोटो को embed करता है, इसलिए icon उसमें भी मिलता है। Supply की तारीख/डेटा गणना नहीं बदली।

आइकन मौजूदा bundled public/icon.png है, कोई बाहरी URL या AI कॉल नहीं। Aspect ratio सुरक्षित रहता है, canvas state restore होती है और सफल asset load cache होता है। Asset न मिले तो bounded 5s के बाद बिना icon export हो सकता है; अगली बार दोबारा कोशिश होती है।

63/40MVA के editable inputs, 40 पहले भरने पर63=2×, manual63 override, exact decimal total, चुने रिकॉर्ड में autosave/cloud/backup और JPG-only WhatsApp साझाकरण कायम हैं। अलग-अलग transformer readings साझा फोटो में नहीं जातीं। मासिक Amp रिपोर्ट में नया MVA कॉलम नहीं जोड़ा गया है। शेष v81 मासिक ERP/voltage/SAP कार्य का विवरण [RELEASE_1.3.81.md](RELEASE_1.3.81.md) में है।

## Upload to ERP — अधूरे बॉक्सों का विवरण

घंटेवार readings के ऊपर अब स्पष्ट “अधूरी readings (N)” सूची है। उसे खोलने पर केवल चुने घंटों के समूह और हर खाली बॉक्स का equipment, reading/phase, point key, SAP measuring-point नंबर और उपलब्ध कारण मिलता है। पूरी तरह छूटा घंटा भी उसके सभी वर्तमान 56 points के साथ दिखता है; 24:00 उसी selected logsheet का अंतिम घंटा है। कोई छूटा point सूची से limit लगाकर नहीं छिपाया गया।

किसी reading पर टैप करने से उसी grid input पर focus/scroll होता है; मोबाइल की sticky equipment column से वह छिपे नहीं, इसलिए input दाईं ओर visible रखा गया है। भरने पर उसी बॉक्स का नाम सूची से निकलता और गिनती अपडेट होती है।

यह read-only coverage calculation है। Numeric zero, पहले के zero-word rules और उपयोगकर्ता द्वारा स्वीकार अनुमान/suspected values भरी हुई मानी जाती हैं। हटे/पुराने अज्ञात point keys गिनती नहीं बिगाड़ते। मौजूदा export में स्वतः आने वाले नौ constants partial/nonempty hour में गलत missing नहीं दिखते; पूरा खाली hour सिर्फ constants लगाकर पूरा नहीं माना जाता। कोई नया अंक या approval इससे नहीं बनता। पुराने before-Apply OCR review में cell reasons उपलब्ध रहते हैं; नई सूची final hourly ERP grid में छूटे points स्पष्ट करती है।

फाइलें: src/lib/erpMissingReadings.js, src/components/ErpMissingReadingsPanel.jsx, ErpUpload.jsx; regression scripts/test_erp_missing_readings.mjs और real APK integration scripts/mobile_erp_missing_verify.mjs।

## फाइलें और योजना

1. maximumLoad33.js में validated selected-date-minus-one helper; image और filename उसी helper से।
2. MaximumLoad33Card.jsx में रिपोर्ट दिनांक; time input हटाया।
3. reportLogo.js साझा local icon helper; supplyImageGen.js और maximumLoad33.js में header-space आरक्षित।
4. UserManual, version/package lock/Android और मुख्य MD रिपोर्ट अपडेट।
5. Date boundary regression, स्थानीय browser previews और चुने फोन 005162713722563C में वास्तविक JPG/file handoff तथा ERP missing-detail/focus/manual-correction जाँच; कोई business record या WhatsApp recipient/message नहीं भेजना।
6. Final APK assets/hash, update channel full download hash, Android सहित ≤20MB source archive और Desktop copies की पुष्टि।

प्रमाण verification/mobile-keys-1.3.82 में हैं: date/persistence test, source-audit, browser-reports, phone maximum-load-33 व Supply WhatsApp JPG, apk-verification, published-manifest, source-package-audit और desktop-delivery receipts। इस छोटे display/date सुधार के लिए OCR provider या SAP production upload दोबारा नहीं चलाया जाता।

## अंतिम सत्यापन

- v1.3.82/code89 चुने फोन 005162713722563C पर स्थापित और जाँचा गया। APK38,145,105bytes; SHA-2568bb72c28cd38faaccc30a50260be226e0bb0646cea6ec6536d67c75b767a5b20। APK के32web assets source build से समान हैं। Source audit142files/406relative imports/0issues।
- Date regression:23Oct→22Oct,1Nov→31Oct,1Jan→31Dec,1Mar2024→29Feb,1Mar2026→28Feb,पुराना selecteddate और invaliddates। MVA manual/autodouble/persistence का regression भी पास।
- Local browser JPEGs में icon/text bounds overlap0, external requests0। MVA1080×820 में22-10-2026 और27.1MVA है; legacy time19:00,Peak/Generated और individual18.2/8.9 text नहीं हैं। Supply की पूरी table/header सही हैं।
- अंतिम native APK ने MVA की97,457byte JPG और Supply की221,985byte JPG बनाईं। MVA filenameMaximum-Load-33KV-22-10-2026.jpg है। दोनों पर छोटा icon देखकर verify किया गया। WhatsApp handoff सिर्फ filename/image का है; recipient/message भेजे नहीं गए।
- वास्तविक bundled ERP screen पर temporary scan-draft fixture से58gaps दिखे।07:00के63MVA Oil P24/MP51517107 का नाम/कारण मिला; टैप पर वही input stickyनाम-column के दाईं ओर visible/focused हुआ।50भरने पर58→57 और वही gap गायब। पूरी छूटी08:00row के56points तथा24:00केgap दिखे; unselectedhours,validzero और approvedestimate missing नहीं बने।
- ERP test से पहले/बाद Daily days, ERP sets, Supply, Tripping और remarksevents के SHA-256 समान रहे। मूल draft restore किया गया। OCR calls0/SAP uploadfalse/businesswrites0। Proof005162713722563C/erp-missing/report.json और missing-details.png में है।

मूल readings, API credentials, data migration, ERP upload/approval और मासिक-report schema इस सुधार से नहीं बदले। Android सहित ZIP का final size/hash source-package-audit.json, public APK full-download hash published-manifest.json और Desktop copies desktop-delivery.json में दर्ज होते हैं।
