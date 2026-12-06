# पाँच logsheet फोटो — वास्तविक Android OCR समीक्षा

18 अक्टूबर 2026 · Vivo V2219 · `com.kauriram.energy` · APK v1.3.71 / code78

## परीक्षण का दायरा

उपयोगकर्ता की पाँचों फोटो installed APK के वास्तविक grid और cloud OCR रास्ते से जाँची गईं। Daily में Previous और Present के 22 जोड़े (44 readings); पूर्ण ERP table वाली तीन फोटो में केवल 01:00–04:00 के चार पूरे घंटे लिए गए। ERP की आधे घंटे वाली physical rows अपने स्थान पर बनी रहती हैं। इन परीक्षणों को पूरे दिन का OCR या SAP upload नहीं कहा गया है।

यह v1.3.71 का **मध्यवर्ती phone build** है: full-outline crop, मूल pixels और focused retry शामिल हैं। बाद में जुड़े explicit approval, zero-marker विस्तार, offline handwriting retirement और Gemini overload बदलावों की अंतिम APK जाँच अलग release receipt में होगी। समान version number अंतिम binary की समानता सिद्ध नहीं करता।

सभी आठ पूर्ण OCR runs में business-record hashes अपरिवर्तित, form Apply=false, SAP upload=false और पिछली scan restore=true रहे। P4 के पहले असफल harness run में connection timeout के कारण restoration की पुष्टि नहीं हुई; उसे सफल run में नहीं गिना गया। अलग successful reconnect run नीचे है। सभी selection चरणों में cloud calls 0 और mobile horizontal overflow 0 था।

प्रमाण का आधार: `verification/mobile-keys-1.3.71/photo-suite/<run>/report.json`, उसी folder के `grid.png`, `grid-flat.png`, `request-preview.jpg` और `ocr-result.png`।

## Input और तारीख

मूल directory: `C:/Users/Sandeep/Downloads/`। Filename की तारीख को लिखी हुई reading date मानकर स्वतः लागू नहीं किया गया।

| पहचान | फोटो | आकार | जाँची तारीख/सीमा |
| --- | --- | ---: | --- |
| P1 | `IMG_20260831_223439.jpg` | 3,370,037 bytes | 31 अगस्त context; sheet date की पुष्टि नहीं। पूर्ण Daily table; ERP का केवल कटा हिस्सा। |
| P2 | `IMG_20260927_115311_1 (1).jpg` | 1,335,440 bytes | 26 सितंबर context; तारीख फोटो में कटी, पुष्टि नहीं। Daily reading columns उपलब्ध, table का दायाँ हिस्सा कटा। ERP अधूरा। |
| P3 | `IMG_20260919_154904.jpg` | 3,297,279 bytes | Sheet date 19 सितंबर; Daily और ERP उपलब्ध। ERP OCR केवल 01–04 घंटे। |
| P4 | `IMG_20260919_154914.jpg` | 3,386,340 bytes | उसी 19 सितंबर page का दूसरा angle; Daily और ERP उपलब्ध। ERP OCR केवल 01–04 घंटे। |
| P5 | `IMG_20260927_115345_1 (1).jpg` | 2,135,154 bytes | Filename 27 सितंबर, sheet date **26 सितंबर**; sideways full page। ERP OCR केवल 01–04 घंटे। |

## Daily Energy के वास्तविक परिणाम

“स्वीकृत” का अर्थ software validation के बाद भरी reading है; हर अंक की independently certified accuracy नहीं। Review count में इतिहास का mismatch, अस्पष्ट decimal और response न मिलना अलग कारण हैं।

| Run | चयन समय | OCR समय | भरी/44 | समीक्षा का कारण |
| --- | ---: | ---: | ---: | --- |
| `p1-daily` | 4.283 s, auto | 46.670 s | 10 | 32 previous-form mismatch; 2 station-T/F boxes फोटो में वास्तव में खाली। |
| `p2-daily-manual` | 7.041 s, manual | 20.579 s | 32 | 9 unread, 2 decimal/order, 1 previous-required। |
| `p3-daily` | 4.703 s, auto | 136.091 s | 31 | 1 weak; अंतिम 12 boxes का usable response नहीं मिला, status not-attempted। |
| `p4-daily-reconnected` | 4.784 s, auto | 21.964 s | 42 | एक मीटर के दोनों boxes previous-form mismatch। **तीन में दो pages cache से reused**, पूरा fresh scan नहीं। |
| `p5-daily` | 5.586 s, auto | 30.973 s | 34 | 5 decimal review, 2 unread, 2 decimal/order, 1 previous-required। |

P1 में model ने 42 boxes के numeric raw उत्तर दिए, लेकिन चुने दिन की saved Previous से कई मेल नहीं खाते। कई saved Previous फोटो की Current जैसी हैं; तारीख/context की स्वतंत्र पुष्टि के बिना guard हटाना सही नहीं होता। चुने 30 साफ numeric boxes का source के साथ visual comparison raw transcription से मिला; बाकी 12 numeric boxes इस comparison में score नहीं किए गए। Station-T/F की दो मूल खाली cells को zero में नहीं बदला गया।

P2 पर auto detector ने पूरी column signature का भरोसा न होने पर चयन रोका। फोन में चार कोने मिलाकर दोनों reading columns चुने गए; उसके बाद 29/29 grid boundaries मिलीं। यह **auto-selection success नहीं** है। Source-pixel corners: `(1023,952), (1440,993), (1475,2293), (1036,2282)`।

P2/P5 में कई decimal separators छोटे handwritten dash जैसे दिखते हैं, जैसे `921-056`, `921-421` और `808-06`। Literal transcription का ऐसा text strict number parser में रुक सकता है। इसे missing crop, provider quota और वास्तव में खाली box से अलग diagnose किया गया है। Separator सुधार का कोई बाद का local/phone परिणाम इस baseline table में शामिल नहीं है।

P3 में पहले 16 configured meters के 32 raw numeric boxes का चुना visual comparison मिला; उनमें एक weak reading accepted नहीं हुई। अंतिम 12 का उत्तर न मिलने को handwriting accuracy failure नहीं गिना गया। P4 में एक Previous raw `4387039` और saved value `4387029` का mismatch दोनों paired readings को review में रखता है; current raw `4388109` साथ सुरक्षित है।

पहले `p4-daily` attempt में `Runtime.evaluate timeout` आया। Model accuracy, provider quota या सफल storage restoration इससे प्रमाणित नहीं होते। Reconnected run की अपनी complete receipt ऊपर दी गई है।

## Upload to ERP के वास्तविक परिणाम

हर चार घंटे के run में 18 actual source boxes/hour माँगे गए: 72 source readings और owner rule से 8 counterpart temperature estimates मिलकर 80 display fields बनते हैं। “80/80” को 80 actual OCR values नहीं कहा गया है।

| Run | चयन / detected lines | OCR समय | Actual OCR भरे | Temperature अनुमान | शेष review |
| --- | --- | ---: | ---: | ---: | --- |
| `p3-erp` | 3.931 s / 90 of 94 | 53.176 s | 72 | 8 | 0 empty fields; estimates की समीक्षा जरूरी। |
| `p4-erp` | 4.828 s / 91 of 94 | 21.926 s | 72 | 8 | 0 empty fields; estimates की समीक्षा जरूरी। |
| `p5-erp` | 3.806 s / 91 of 94 | 29.522 s | 59 | 8 | 2 current-ratio, 2 load-ratio, 9 not-attempted। |

P3 के 72 directly read values का selected four-hour source comparison मिला, जिसमें 04:00 का `72` भी है। यह इसी फोटो/चुने समय का परिणाम है। आठ estimated temperatures अलग जाँचे गए; केवल तीन source value से बराबर थे। इसलिए ratio/delta से मिली value पर **अनुमान** और operator approval का चिह्न आवश्यक रहता है। Source screenshot में लिखे वास्तविक temperature को estimate की accuracy का प्रमाण नहीं कहा जा सकता। Comparison evidence: `verification/photo-review/visually-checked-truth.json` और `visual-comparison.json`।

P5 की चार ratio-held values response न मिलने वाली नौ cells से अलग हैं। दूसरे घंटे की reading या saved history से इन्हें भरकर pass count नहीं बढ़ाया गया। इसी page के बाद के कुछ घंटों में fractional current जैसे `0.5`/`1.5` दिखते हैं; उन घंटों को इस 01–04 परीक्षण में OCR नहीं किया गया, न integer/zero में बदल दिया गया।

P1/P2 की ERP table अधूरी है। Local detection ने 28 rows की पूरी table न मिलने पर auto alignment अस्वीकार किया (`photo-suite/local-detection.json`)। इनके लिए full ERP OCR success या full-day coverage का दावा नहीं है।

## जो जाँचा गया, और जो बाकी है

- दोनों reading columns और 25 physical Daily rows/22 meter mapping; source/flat previews; weak-line warning; manual corner fallback।
- Source cell की पूरी भरोसेमंद printed outline तक bounded expansion; पड़ोसी box या peak half-hour row में सीमा न लाँघना।
- सभी पूरे runs का loading समाप्त; पहले completed readings/cache सुरक्षित; current form और SAP records में कोई test write नहीं।
- Partial/provider-unavailable परिणाम अलग दर्ज; filled count, actual OCR और estimated fields अलग हैं।
- इस suite में Supply remarks, पूरे दिन का ERP upload और अंतिम नया APK publication नहीं जाँचे गए। उनके पहले/बाद के प्रमाण अलग release reports में हैं।

अंतिम release APK का byte/hash/install सत्यापन, नवीन approval/offline/Gemini policy की phone verification, update-channel publication और Desktop source ZIP delivery के लिए [RELEASE_1.3.71.md](RELEASE_1.3.71.md) का अंतिम delivery section देखें। अंतिम receipts release रिपोर्ट में दर्ज हैं।


## अंतिम APK में पुनः जाँच

Gemini3.8 ने P4 के01:00 के18 actual boxes एक live request में7.251s में पढ़े (cache0/errors0),2 temperature estimates अलग। अंतिम Daily P2 run ने3 cached OpenRouter pages reuse करके9 internal-dash values के decimal-review suggestions दिखाए;32/44 accepted रहे।0 नए network requests, manual corners required। Final approval test ने displayed suggestions स्वीकार कीं, manual input बचाया और बाद में original scan restore की। Evidence folders: final-gemini-erp, final-daily-separator; final-approval-phone.json।
