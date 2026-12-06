# OpenRouter Vision जाँच — 17 अक्टूबर 2026

अद्यतन: 18 अक्टूबर 2026 · तुलना का APK: **v1.3.70** · सुधार का संस्करण: **v1.3.71**

**निर्णय:** उपलब्ध स्थानीय साक्ष्य के आधार पर Dots3-Note Preview Free को पहला विकल्प और Gemma 4 31B Free को बैकअप रखना उचित है। Dots ने चुने हुए 12 हस्तलिखित बॉक्स के सभी मान सही लौटाए। यह पूरे रजिस्टर या सभी तस्वीरों की 100% शुद्धता का प्रमाण नहीं है। Gemma की इस जाँच में उपलब्धता प्रमाणित नहीं हुई; उसे सफल तुलनात्मक परिणाम के आधार पर बैकअप नहीं कहा जा रहा है।

यह रिपोर्ट 17 अक्टूबर को सहेजे गए आधिकारिक OpenRouter मॉडल कैटलॉग और APK से प्राप्त परिणामों पर आधारित है। इस रिपोर्ट के लिए नया नेटवर्क अनुरोध, नई भुगतान वाली जाँच या कोई व्यावसायिक डेटा परिवर्तन नहीं किया गया। मॉडल पेज नीचे संदर्भ के लिए दिए गए हैं; कीमतें सहेजे गए कैटलॉग की उस तारीख की स्थिति हैं।

## 1. जाँच का दायरा और वास्तविक परिणाम

जाँच का रास्ता **APK CapacitorHttp** था। परिणाम फ़ाइल का समय `2026-10-17T16:57:02.631Z` है, अर्थात 17 अक्टूबर को लगभग 22:27 IST। सभी मॉडलों के लिए तुलना के 12 अपेक्षित मान दर्ज हैं। परिणाम में `businessDataChanged: false` है।

| मॉडल | उत्तर/उपलब्धता | समय | पढ़े गए मानों की शुद्धता | निष्कर्ष |
|---|---|---:|---|---|
| [Dots3-Note Preview Free](https://openrouter.ai/dots-studio/dots-3-note-preview:free) | HTTP 200; उपयोगी JSON; `finish: stop` | 38,112 ms | चुने हुए 12 में 12 सटीक | इस छोटे नमूने पर सफल; प्राथमिक विकल्प बनाए रखने का प्रत्यक्ष आधार |
| [Nemotron 3.5 Super VL Free](https://openrouter.ai/nvidia/nemotron-3.5-super-vl:free) | 50 सेकंड की client deadline तक उपयोगी उत्तर नहीं | 50,000 ms | मापी नहीं जा सकी | इस प्रयास में समय पर उपलब्ध नहीं; इसे 0% OCR accuracy नहीं कहा जा सकता |
| [Gemma 4 31B IT Free](https://openrouter.ai/google/gemma-4-31b-it:free) | HTTP 429; `Provider returned error`; कोई cell answer नहीं | 2,114 ms | मापी नहीं जा सकी | rate/provider availability समस्या; किसी विशेष key का quota समाप्त होने का पर्याप्त प्रमाण नहीं |

Gemma के raw परिणाम में `exact: 0` है, लेकिन उसके साथ `cells: []` और HTTP 429 भी हैं। यह बिना उत्तर वाले प्रयास का diagnostic field है। इसे “Gemma ने 12 में से 12 गलत पढ़े” या “Gemma की accuracy 0% है” कहना गलत होगा। Nemotron के लिए `exact: null` है और HTTP सफलता दर्ज नहीं है।

Dots का उपयोग: **972 prompt tokens + 2,297 completion tokens = 3,269 total tokens**। completion विवरण में **1,514 reasoning tokens** दर्ज हैं। रिपोर्ट किया गया cost और upstream inference cost दोनों **0** हैं। यह एक सफल अनुरोध की वास्तविक लागत है; इससे असीमित मुफ्त उपयोग का निष्कर्ष नहीं निकलता।

### Dots के 12 बॉक्स का पूरा मिलान

| बॉक्स ID | अपेक्षित मान | Dots का उत्तर | मिलान |
|---|---:|---:|---|
| `h7_c14` | 72 | 72 | सटीक |
| `h8_c14` | 76 | 76 | सटीक |
| `h9_c14` | 57 | 57 | सटीक |
| `h10_c5` | 84 | 84 | सटीक |
| `h11_c5` | 80 | 80 | सटीक |
| `h12_c5` | 73 | 73 | सटीक |
| `h7_c5` | 108 | 108 | सटीक |
| `h9_c5` | 86 | 86 | सटीक |
| `h7_c8` | 137 | 137 | सटीक |
| `h9_c8` | 138 | 138 | सटीक |
| `h9_c17` | 11.8 | 11.8 | सटीक |
| `h11_c17` | 10.8 | 10.8 | सटीक |

यह परिणाम पूर्ण पृष्ठ, सभी घंटे, दूसरे लेखक, धुंधली तस्वीर, Daily Energy की सभी पंक्तियों या पूरे ERP upload की end-to-end जाँच का विकल्प नहीं है। तीनों मॉडलों का एक जैसा सफल उत्तर उपलब्ध न होने के कारण इनके बीच व्यापक accuracy ranking भी नहीं बनती।

## 2. मुफ्त और भुगतान वाले विकल्प

मुफ्त OCR विकल्प की प्रारंभिक शर्त: कैटलॉग में image input, उपयोगी text output तथा **prompt और completion दोनों की कीमत 0**। केवल नाम, multimodal क्षमता या सस्ती input दर पर्याप्त नहीं है। किसी मॉडल के कैटलॉग में उपस्थित होने से उसकी वर्तमान availability या इस रजिस्टर पर accuracy सिद्ध नहीं होती।

नीचे दरें अमेरिकी डॉलर में **प्रति दस लाख tokens**, सहेजे गए प्रति-token मूल्यों से परिवर्तित हैं। अतिरिक्त cache/tool दरें इस तुलना का हिस्सा नहीं हैं।

| मॉडल | चित्र पढ़ने की क्षमता कैटलॉग में | Input / Output दर | इस कार्य के लिए स्थिति |
|---|---|---:|---|
| Dots3-Note Preview `:free` | हाँ | $0 / $0 | परीक्षण में 12/12; पहला विकल्प |
| Nemotron 3.5 Super VL `:free` | हाँ | $0 / $0 | इस प्रयास में deadline; डिफ़ॉल्ट रास्ते में नहीं जोड़ा गया |
| Gemma 4 31B IT `:free` | हाँ | $0 / $0 | मौजूदा बैकअप; इस प्रयास में 429 |
| [MiMo V2.5](https://openrouter.ai/xiaomi/mimo-v2.5) | हाँ | $0.14 / $0.28 | भुगतान वाला; मुफ्त रास्ते से बाहर |
| [MiMo V2.5 Pro](https://openrouter.ai/xiaomi/mimo-v2.5-pro) | नहीं, इस snapshot में text input | $0.435 / $0.87 | भुगतान वाला; इस कैटलॉग के आधार पर image OCR विकल्प भी नहीं |
| [Muse Spark 1.3](https://openrouter.ai/meta/muse-spark-1.3) | हाँ | $1.25 / $4.25 | भुगतान वाला; मुफ्त रास्ते से बाहर |
| [Muse Spark 1.3 Contributor](https://openrouter.ai/meta/muse-spark-1.3-contributor) | हाँ | $0.10 / $0.20 | सस्ता, लेकिन मुफ्त नहीं |
| [Ling 3.0 Flash VL](https://openrouter.ai/inclusionai/ling-3.0-flash-vl) | हाँ | $0.06 / $0.18 | सस्ता, लेकिन मुफ्त नहीं |

कैटलॉग में [Inkling Small Free](https://openrouter.ai/thinkingmachines/inkling-small:free), [Inkling Free](https://openrouter.ai/thinkingmachines/inkling:free), [Nemotron 3 Nano Omni Reasoning Free](https://openrouter.ai/nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free) और [Gemma 4 26B A4B IT Free](https://openrouter.ai/google/gemma-4-26b-a4b-it:free) भी image input तथा शून्य prompt/completion दर के साथ हैं। इस परिणाम फ़ाइल में इनके वास्तविक OCR परीक्षण नहीं हैं, इसलिए इन्हें प्रमाणित बेहतर विकल्प नहीं माना गया।

कैटलॉग में generic `openrouter/free` router तथा अन्य विशेष-purpose मॉडल भी हैं। केवल शून्य कीमत देखकर उन्हें निश्चित मॉडल वाली OCR तुलना के बराबर मानना उचित नहीं होगा। मॉडल चुनने के लिए literal digits, निर्धारित box IDs, JSON coverage, latency और availability की अलग जाँच चाहिए।

## 3. v1.3.71 में लागू सुधार और कार्य-योजना

17 अक्टूबर की छोटी तुलना ने उपयोगी दिशा दी: कठिन या छूटे हुए बॉक्स को कम भीड़ वाली तस्वीर में दोबारा पढ़ना। 18 अक्टूबर के v1.3.71 सुधार इसी सीमित reread पर केंद्रित हैं।

1. **ERP reread में अधिकतम 12 source boxes:** लंबी सूची को छोटे अनुरोधों में बाँटा जाता है। सभी pending IDs बने रहते हैं। तैयार digit tiles को compact layout में रखने पर फिर से resample नहीं किया जाता, जिससे अंक अनावश्यक रूप से छोटे या कटे नहीं होते।
2. **Daily Energy reread में अधिकतम 4 paired rows:** Previous और Current को साथ समझने के लिए जोड़ी का संदर्भ रहता है। केवल Current लंबित हो तो पहले से स्वीकृत Previous दृश्य संदर्भ हो सकता है; उसे नया उत्तर भरने की मांग नहीं बनाया जाता। संदर्भ सहित row सीमा लागू है।
3. **सामान्य पढ़ाई में reasoning `none`; focused retry में `low`:** यह बदलाव OpenRouter request body पर लागू है। पूरे सामान्य scan पर reasoning बढ़ाने का दावा नहीं है। एक पुराने सफल अनुरोध में reasoning tokens दिखने से यह सिद्ध नहीं होता कि `low` हर तस्वीर पर accuracy बढ़ाएगा; इसका अलग benchmark अभी नहीं है।
4. **मुफ्त रास्ता सीमित रखा गया:** सामान्य क्रम Dots पहले, Gemma बैकअप है। OpenRouter body में `provider.max_price` के prompt और completion दोनों 0 हैं। कोई paid model fallback शामिल नहीं किया गया।
5. **Retry के लिए ताजा उत्तर:** focused reread cache bypass करता है। cache key में मॉडल, reasoning setting और output-token budget शामिल हैं, ताकि अलग नीति का पुराना उत्तर नई जाँच बनकर न आए।
6. **आंशिक उत्तर की सीमित recovery:** छूटे हुए IDs पर छोटे recovery अनुरोध किए जाते हैं। स्वतः recovery सीमित रहती है; उसके बाद बचे बॉक्स स्पष्ट pending रहते हैं। HTTP 200 या कुछ सही cells लौटने मात्र से पूरी शीट को पूरा घोषित नहीं किया जाता।
7. **स्वीकृत और manually edited values सुरक्षित:** provider बदलकर retry करने पर केवल held/pending readings फिर से माँगी जाती हैं। पहले से स्वीकार किए गए और हाथ से ठीक किए गए मान बने रहते हैं।

आगे का सत्यापन क्रम: अलग-अलग वास्तविक पन्नों पर अपेक्षित मानों वाला स्थिर नमूना बनाना; ERP और Daily को अलग स्कोर करना; पहली पढ़ाई और focused retry को अलग मापना; returned coverage, exact-match count, unresolved count, समय और provider failures साथ दर्ज करना। नए मुफ्त मॉडल को पहले इसी नमूने पर जाँचना चाहिए। इस रिपोर्ट में उन भविष्य के परीक्षणों को पूरा हुआ नहीं माना गया है।

## 4. विरोधी और अधूरे उत्तर का सुरक्षित व्यवहार

यदि पहली पढ़ाई **72** और दूसरी **22** कहती है, तो नया उत्तर पुराना मान चुपचाप नहीं बदलता। दोनों observations के मान, मॉडल और provider रखे जाते हैं; अंतिम reading को review के लिए खाली/held किया जाता है। उसी मॉडल का फिर 22 कहना स्वतंत्र प्रमाण नहीं माना जाता। तीसरी पढ़ाई 72 लौटाए तब भी मूल 72-versus-22 विवाद मिटाया नहीं जाता।

Retry में `null`, खाली value, missing ID या invalid format आए तो पुराना दिखाई दिया मान और उसका स्रोत साक्ष्य के रूप में बचता है। फिर भी वह मान स्वतः स्वीकार होकर reading में वापस नहीं भरता: संबंधित reading `recheck-unread` रहती है। पहले से मौजूद conflict भी ऐसे खाली उत्तर से साफ नहीं होता। इससे “उत्तर नहीं मिला” और “मान सत्यापित हुआ” के बीच अंतर बना रहता है।

## 5. सत्यापन और सीमाएँ

18 अक्टूबर को v1.3.71 के focused-retry regression tests सफल हुए। इनमें ERP की 12-box सीमा, Daily की 4-pair सीमा, tile geometry, सभी pending IDs का संरक्षण, provider बदलने पर accepted/manual values, 72/22 conflict evidence, तीसरी conflicting read के बाद पुराने साक्ष्य का संरक्षण, खाली retry, cache-policy separation और bounded automatic recovery की जाँच शामिल है। Cloud/Daily grid, recovery, paired rows, resume और cache savings की संबंधित जाँचें भी सफल हुईं। अंतिम Vite build और Capacitor sync सफल हुए।

ये नियंत्रित test answers से application logic की जाँच करते हैं; ये नया live OpenRouter accuracy benchmark नहीं हैं। इस रिपोर्ट के इन checks को v1.3.71 APK के फोन पर installation या पूरे register के live scan का प्रमाण नहीं माना गया है। 17 अक्टूबर वाला APK comparison v1.3.70 का ही है।

- **मुफ्त का अर्थ unlimited नहीं:** provider की क्षमता, free-tier quotas और rate limits लागू रह सकते हैं। इस evidence में खाते की quota शेष मात्रा या reset समय नहीं है; इसलिए कोई संख्यात्मक quota दावा नहीं किया गया।
- **429 का कारण सीमित रूप से ज्ञात है:** केवल generic `Provider returned error` मिला। इसे key invalid, key quota exhausted या मॉडल की reading failure के बराबर नहीं माना गया।
- **Timeout accuracy result नहीं है:** Nemotron की 50-second deadline local evaluation सीमा है; सर्वर ने आगे क्या किया, यह रिकॉर्ड नहीं बताता।
- **12/12 छोटा चयनित नमूना है:** दूसरे पन्नों, पूर्ण पृष्ठ coverage, अलग handwriting और लंबी Daily reading accuracy अभी इससे स्थापित नहीं होती।
- **गति की गारंटी नहीं:** Dots का 38.112 सेकंड एक प्रयास है। focused batch छोटा करने के बाद भी provider queue या quota से विलंब हो सकता है।
- **Low reasoning का लाभ अनुमानित दिशा है:** v1.3.71 में इसकी सीमा और request routing जाँची जाती है; अलग `none` बनाम `low` live A/B accuracy परिणाम इस रिपोर्ट में उपलब्ध नहीं हैं।
- **बैकअप उपलब्धता अनिश्चित है:** Gemma रखा गया है, लेकिन इस प्रयास में सफल उत्तर नहीं मिला। दोनों routes असफल होने पर pending/manual review आवश्यक है।
- **इस जाँच से ERP upload सफलता सिद्ध नहीं होती:** raw comparison में business data बदला नहीं गया; OCR परिणाम को SAP measurement document creation का प्रमाण नहीं माना गया।

## 6. स्थानीय साक्ष्य और स्रोत

- [17 अक्टूबर का APK vision comparison और सभी raw results](<E:/Codebases/132KV Kaudiram/verification/mobile-keys-1.3.70/vision-comparison/results.json>)
- [17 अक्टूबर को सहेजा गया आधिकारिक OpenRouter model catalog](<E:/Codebases/132KV Kaudiram/verification/mobile-keys-1.3.70/openrouter-model-catalog.json>)
- [OpenRouter मॉडल क्रम, reasoning और zero-price request policy](<E:/Codebases/132KV Kaudiram/src/lib/alternativeOcr.js>)
- [ERP focused pagination और sample-conflict handling](<E:/Codebases/132KV Kaudiram/src/lib/cloudGridOcr.js>)
- [Daily paired-row reread और recovery](<E:/Codebases/132KV Kaudiram/src/lib/dailyGridOcr.js>)
- [OCR cache policy](<E:/Codebases/132KV Kaudiram/src/lib/ocrPageCache.js>)
- [Focused retry के regression tests](<E:/Codebases/132KV Kaudiram/scripts/test_focused_grid_retry.mjs>)
- [Application version](<E:/Codebases/132KV Kaudiram/package.json>)

API keys, authorization headers और अन्य credentials इस रिपोर्ट में शामिल नहीं हैं।
