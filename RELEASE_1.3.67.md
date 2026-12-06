# v1.3.67 — ERP के पूरे बॉक्स का बेहतर मिलान और मूल अंक की जाँच

16 अक्टूबर 2026, IST · Android versionCode 74.

## उद्देश्य और स्थिति

Upload to ERP में जाल को logsheet की वास्तविक row/column lines पर अधिक सटीक बैठाना है, ताकि किनारे के अंक पूरे रहें और टेढ़ी लाइन के कारण पड़ोसी खाने की reading न आए। इसी प्रक्रिया से नया blur नहीं बनना चाहिए। यह 1.3.66 के paired Daily OCR, तीनों sections के camera/recent-photo chooser, monthly export और UFR जाँच के ऊपर का सुधार है।

कार्यान्वयन और नीचे दर्ज automated tests पूरे हैं। **1.3.67 के अंतिम APK build, वास्तविक फोन जाँच, public update और Desktop source ZIP की receipts अभी PENDING हैं।** इन्हें अंतिम वितरण के बाद इसी दस्तावेज़ में भरा जाएगा। 1.3.66 के परिणामों को 1.3.67 की फोन जाँच नहीं कहा गया है।

## कार्य योजना और पूरा किया गया बदलाव

1. Printed line के आसपास की चौड़ी detection band को वास्तविक ink के बीच पर केंद्रित करना; छोटे लिखे digit को table line न मानना।
2. अच्छी औसत confidence के भीतर छिपे टूटे/overwrite हुए line segments अलग पहचानना और केवल सुरक्षित endpoints के बीच geometry जोड़ना।
3. चुने OCR घंटों की संबंधित boundaries पर review पहुँचाना; बहुत सँकरे या असामान्य रूप से फैले खाने पर आगे बढ़ना रोकना।
4. किसी खाने को छूकर उसके मूल camera pixels और सीधा किए गए पूरे box को बड़ा देखना।
5. Whole-cell crops और original-source single-pass warp सुरक्षित रखना; targeted retries में बची दूसरी resize हटाना।
6. Geometry/pixel/partial-resume regressions, फिर वास्तविक APK में alignment और review जाँचना; version bump, publication और Android सहित source package की पुष्टि करना। अंतिम वितरण receipts नीचे और RELEASE_1.3.68.md में हैं।

## Printed table की पहचान

`src/lib/erpGridMesh.js` में existing row/column corridors और shared intersections के साथ line tracing चलती है। अब accepted path के पास छोटे directional window में ink का केंद्र लिया जाता है। पुराने ±1 pixel support plateau के कारण line के एक तरफ टिकने की संभावना घटती है। Support और corridor की शर्तें handwriting की छोटी stroke को दूर की छपी line का विकल्प नहीं बनने देतीं।

पूरी line का औसत अच्छा होने पर भी अब local support अलग जाँचा जाता है। बीच का लंबा टूटा हिस्सा `uncertainSegments` में दर्ज होता है। दोनों ओर समर्थित endpoints हों तो उनका जोड़ इस्तेमाल होता है; एक छोटा isolated ink island इस जोड़ का anchor नहीं बनता। बिना दूसरे endpoint वाले हिस्से को अनुमान से आगे नहीं बढ़ाया जाता। ऐसी जगह review में बनी रहती है। यह जोड़ केवल boundary geometry है; फोटो के अंक या line pixels मिटाए/बनाए नहीं जाते।

यह दोनों axes पर लागू है। Outside boundaries perspective table corners से निर्धारित रहती हैं; धुंधली बाहरी line को भीतर खींचकर पहला/आखिरी खाना काटने नहीं दिया जाता। Invalid/folded mesh और crossing guards बने हैं। नए alignment का `warpVersion` 4 है; sampling अभी भी `original-single-pass-cubic` है।

## चुने घंटे और संदिग्ध सीमा की जाँच

`src/lib/erpGridReview.js` नई pure geometry जाँच है। यह असमान printed column widths को सामान्य मानती है; हर column को एक global average width में बदलने की कोशिश नहीं करती। बदलाव की तुलना उसी calibrated column/row की मूल mesh width/height से होती है।

- उलटी/अमान्य boundaries, 3 pixels से छोटा gap, मूल आकार के लगभग 22% से छोटा खाना या 3.5 गुना से बड़ा खाना आगे बढ़ने से पहले ठीक करना पड़ता है। यही रोक grid confirmation और scan entry, दोनों पर है।
- मध्यम spacing बदलाव, कमजोर printed line और relevant interrupted segment अलग review warnings हैं। धुंधली बाहरी line अकेले पूरे काम को अनिवार्य रूप से बंद नहीं करती।
- Time selector के चयन `OfflineOcrPanel.jsx` से alignment dialog तक जाते हैं। सामान्य review चुने घंटों की संबंधित rows/segments पर केंद्रित है; malformed geometry की जाँच पूरे grid पर होती है।
- “जगह जाँचें” से अगली संदिग्ध जगह zoom/focus होती है। Marker और उसका कारण दिखता है; line adjustment, source corners और auto-grid वापस लाने के रास्ते उपलब्ध हैं।

इन checks से digit सही होने का प्रमाण नहीं मिलता। इनका उद्देश्य geometry से कटने/मिलने वाले अंक की संभावना पकड़ना है।

## एक बॉक्स के मूल और सीधा किए अंक साथ देखें

`src/components/ErpGridCellReview.jsx` में “बॉक्स बड़ा देखें” चुनकर खाने को छूने पर उसी hour और column का बड़ा review खुलता है। ऊपर मूल source photo का छोटा context और detected boundary का SVG outline है; नीचे सीधा किया हुआ पूरा box है। ऊपर का raw crop integer pixel copy और PNG है—उसके अंदर नई geometric warp, sharpening या JPEG recompression नहीं होती। हरी outline pixels में नहीं लिखी जाती और OCR payload में नहीं जाती।

`sourceCellPreview` पूरे curved perimeter को source coordinates में लौटाता है। Manual boundary किसी पुराने mesh cell को पार कर गई हो तब भी सही original region चुना जाता है। केवल पुराने चार corners से crop तय नहीं होता। Raw context पड़ोसी किनारा देखने के लिए है; OCR में पड़ोसी cell का context नहीं जोड़ा जाता। पुराने calibration में original canvas न मिले तो स्पष्ट सूचना आती है और मूल फोटो फिर चुनने का रास्ता रहता है।

यह review reading को बदलता या SAP में भेजता नहीं है। अगर अंक कट रहा हो तो वापस जाकर boundary मिलानी है।

## Text और दशमलव का detail सुरक्षित रखना

- Curved mesh का अंतिम warp पहले जैसा सीधे मूल source pixels से एक composed geometric sampling pass में होता है। Detection preview को फिर warp करके OCR image नहीं बनाया जाता। Existing clamped cubic sampler और faint-dot-preserving contrast बने हैं।
- Full cell crop का zero inset बना है: पहला/आखिरी pixel row/column काटकर white padding नहीं बनती। White margin पूरी photo-cell के बाहर है। इससे rule को छूते अंक को जानबूझकर trim नहीं किया जाता।
- `src/lib/cloudGridOcr.js` में targeted retry का शेष resize हटाया गया है। कई घंटों की scan से केवल एक घंटे के 240 px tiles बचें तो अब वे 300 px layout lane में native size पर केंद्रित रहते हैं; पहले 290 px तक फिर बढ़ते थे। Native integer placement से दूसरा interpolation नहीं होता। Daily के केवल एक meter बचे retry को भी यही लाभ मिलता है।
- सामान्य page sizes, cell IDs, page count और provider selection नहीं बदले। बदले हुए retry pixels के कारण cache hash स्वाभाविक रूप से नया होता है; सफल पुराने readings की partial-resume सुरक्षा बनी है।
- Raw review, grid overlay और OCR cell अलग representations हैं। Overlay के रंग/labels OCR pixels में नहीं मिलते। कोई generative deblur, threshold से digit मिटाना या गायब decimal बनाना नहीं जोड़ा गया।

यह processing से बनने वाला blur घटाता है। Camera की मूल फोटो में पहले से खोया detail या motion blur निश्चित रूप से वापस नहीं लाया जा सकता।

## बदली/नई मुख्य files

| File | कारण और व्यवहार |
| --- | --- |
| `src/lib/erpGridMesh.js` | Actual ink centering, local unsupported spans, safe endpoint bridge और दोनों axes का uncertainty evidence |
| `src/lib/erpGridReview.js` | Geometry validity, selected-row review, weak/spacing warnings और original source perimeter mapping |
| `src/components/ErpGridAlignModal.jsx` | Selected hours, warnings पर focus, cell inspection, original canvas retention और invalid cell रोक |
| `src/components/ErpGridCellReview.jsx` | Original/raw तथा rectified full-cell comparison, PNG pixel copy |
| `src/components/OfflineOcrPanel.jsx` | Time selection alignment तक देना और scan entry पर invalid-grid रोक |
| `src/lib/cloudGridOcr.js` | Prepared tiles को native size पर paste करना; single-hour retry में दूसरी resize हटाना |
| `scripts/test_erp_grid_mesh.mjs` | Subpixel centering, broken rules, handwritten decoys, both-axis precision और gap review regressions |
| `scripts/test_erp_grid_review.mjs` | Unequal columns, selected-row warnings, invalid/narrow cells, moved boundaries और curved raw crop |
| `scripts/test_cloud_crop_precision.mjs` | Cloud/offline whole-cell edges और normal/retry native-size mosaics |

## Automated verification — पास

- `test_erp_grid_mesh.mjs`: slope/curvature, shared intersections, missing rules, handwritten decoys, interrupted curved rules, both axes, subpixel centering, adjacent cell identity, folding/cancellation और edge ink ownership।
- `test_erp_grid_review.mjs`: naturally unequal column widths, malformed/narrow/wide cells, selected-row warning filtering/deduplication, boundary hit testing, manual edit के बाद raw mapping, curved perimeter और source data अपरिवर्तित।
- `test_cloud_crop_precision.mjs`: cloud और offline first/internal/last cells की चारों full edges, बाहर की white margin; normal single/multi-hour, ERP partial retry और Daily paired retry में native-size copy।
- `test_ocr_image_quality.mjs`: synthetic curved+perspective reconstruction RMSE 8.777 से 2.221; faint decimal और blank-paper guards। यह pixel error है, OCR accuracy प्रतिशत नहीं।
- `test_erp_grid_alignment.mjs`, `test_erp_table_detection.mjs`, `test_daily_grid_alignment.mjs`, `test_erp_partial_resume.mjs`, `test_cloud_provider_fallback.mjs`, `test_cloud_grid.mjs`, `test_daily_partial_resume.mjs`, `test_erp_edge_crop.mjs` पास।

## 1.3.66 से शामिल कार्य और उसका फोन evidence

पूर्ण विवरण [RELEASE_1.3.66.md](RELEASE_1.3.66.md) में है। ये सुविधाएँ इस release का आधार बनी हैं:

- तीनों sections में ऊपर बड़ा camera button और नीचे recent-photo thumbnails वाला साझा chooser। 1.3.66 के फोन पर तीनों में 18 thumbnails, 95.2 CSS px camera button, horizontal overflow 0; known photo सही crop/grid में खुली। सभी तीन camera और system-gallery launch रास्ते भी फोन पर जाँचे गए।
- Daily Previous + Present हमेशा साथ: 22 meters के 44 boxes; Difference/MF OCR नहीं। Saved Previous, decimal place और order validation; गणना app में। Mobile preview सीमित ऊँचाई में, full-screen zoom उपलब्ध।
- अगले महीने की पहली तारीख को app खोलने/foreground पर पिछले महीने के उपलब्ध Supply records की report; coverage/missing days साफ; partial local data के सामने saved monthly totals और manual max/min सुरक्षित। PDF/CSV export उपलब्ध; OS background execution का दावा नहीं।
- UFR में हर date/start time पर तहसील, ग्रामीण, Unwal/UNVAL और गजपुर का मिलान; missing feeder warning, कोई automatic event insertion नहीं। S/D और B/D rules वही हैं।
- बड़ी scan photo/evidence IndexedDB में और छोटा compatibility mirror; selected provider quota पर उपलब्ध cloud backup pending page पूरा करता है। Free API quota अथवा availability की स्थायी गारंटी नहीं है।
- 1.3.66 के final monthly PDF की दो rendered pages देखी गईं: coverage, UFR column और तीनों signature boxes स्पष्ट हैं; clipping सुधार पुष्ट है। Evidence `verification/mobile-keys-1.3.66/monthly-final-1.png` तथा `monthly-final-2.png`।

Offline handwriting की सीमा बनी है। उसी फोन की 1.3.66 जाँच में Daily **0/44** accepted values और ERP **21/160** review values मिलीं; ERP में 2 station-rule temperature estimates शामिल थे। इन्हें स्वतंत्र रूप से सही पढ़े 21 अंक या reliable autonomous OCR नहीं माना गया है। बेहतर grid geometry recognizer की handwriting सीमा को खत्म नहीं करती।

## वास्तविक फोन जाँच और वितरण

v1.3.67/code74 फोन पर install और जाँचा गया:94सीमाएँ,91साफ;07–14की8rows; Oil/MW original-vs-flat review; narrow-cell रोक/reset; portrait/landscape overflow0;0external OCR requests और कोई SAP write नहीं। APK38,053,594bytes, SHA-256 `6fcaed241b7eee8cbfb975001442b1886414f6259a4329d5e6e36dbf925827ec`। Public download/hash और manifest सत्यापित: `verification/mobile-keys-1.3.67/published-manifest.json`।

इसी codebase के ऊपर Daily का अंतिम विस्तार v1.3.68 में प्रकाशित और Desktop पर दिया गया। अलग67source ZIP की जगह सभी सुधारों वाला68package लें। विस्तृत receipts [RELEASE_1.3.68.md](RELEASE_1.3.68.md) में हैं।
