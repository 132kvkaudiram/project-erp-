# v1.3.66 — paired OCR, मासिक रिकॉर्ड, UFR जाँच और हाल की फोटो

16 अक्टूबर 2026, IST · Android versionCode 73.

## उद्देश्य और कार्य योजना

इस रिलीज़ में 1.3.65 के अधूरे Daily magnetic grid, mobile preview और provider handover कार्य शामिल हैं। नवीन निर्देश के अनुसार Daily Energy की **Previous और Present दोनों readings हमेशा साथ** पढ़ी जाती हैं। पुराना current-only default समाप्त है। टेढ़ी lines को सीधा करते समय बन रहा interpolation blur और intermediate JPEG loss कम करना है; Supply Position में समय/दशमलव के छोटे marks भी बचाने हैं।

क्रम: मूल camera pixels का संरक्षण → एक geometric sampling pass → final-size OCR boxes → हल्का contrast/sharpen → paired reading validation → पूरे महीने के उपलब्ध स्रोतों और export की जाँच → UFR feeder warning → बड़ी scan का स्थायी स्थानीय संग्रह → साझा camera/recent-photo chooser → unit/pixel regressions और वास्तविक APK scans → signed APK/update channel → Android सहित Desktop source archive.

अंतिम निर्देशों के अनुसार सप्लाई पोजीशन के पूरे महीने के रिकॉर्ड को अगले महीने की पहली तारीख से export योग्य बनाना, अधूरे UFR feeder समूह की चेतावनी देना, नए grid के साथ offline OCR का वास्तविक परीक्षण करना और तीनों sections में camera के नीचे हाल की फोटो के छोटे previews देना भी इसी रिलीज़ का हिस्सा हैं।

## Daily Energy: दोनों कॉलम एक साथ

- `dailyGridAlignment.js` अब हमेशा दो columns बनाता है। 25 physical printed rows (तीन spare rows सहित) से 22 स्थिर meter IDs बनते हैं। Spare row के बाद किसी meter की पहचान नहीं खिसकती।
- `meterReadingRules.js` में नए calibration का `dailyReadBoth` flag सभी 22 Previous + 22 Present boxes पढ़वाता है। पुरानी saved scans पढ़ी जा सकती हैं; fresh scan से पहले दो columns चुनना जरूरी है।
- `dailyGridOcr.js` में एक request/page में एक meter की दोनों readings रहती हैं: 8 + 8 + 6 meters = 3 pages, कुल 44 boxes। Difference/MF को photo से नहीं पढ़ा जाता। Difference, units और loss की गणना app में होती है।
- `ocrCompactPrompts.js` में left Previous/right Present, same meter और dot comparison का संक्षिप्त निर्देश है। History से digits कॉपी करने का निर्देश नहीं है।
- `dailyOcrContext.js` फोटो के Previous को फॉर्म के saved Previous से मिलाता है; form उपलब्ध न हो तो prior-day current से। Mismatch पर दोनों values review में रुकती हैं। Blank Previous को अनुमान से नहीं भरा जाता। Decimal place और backwards-current guards लागू हैं।
- DailyEntry का existing apply rule saved Previous को सुरक्षित रखता है। उपलब्ध form baseline फोटो में Previous अस्पष्ट होने पर भी current की जाँच करता है।

## टेढ़ी table के text में blur कम करना

- `erpGridMesh.js`: पहले perspective warp और फिर curved-cell warp दोनों preview pixels पर होते थे। अब mesh detection preview पर है, लेकिन अंतिम OCR image के लिए perspective और Coons-patch coordinates compose होते हैं; pixels सीधे मूल source canvas से **एक geometric pass** में पढ़े जाते हैं।
- `ocrImageQuality.js`: clamped cubic sampling चारों ओर के वास्तविक source pixels से edge detail बचाती है; local min/max clamp halos सीमित करता है। Folded/invalid mesh और cancellation guards बरकरार हैं।
- `ErpGridAlignModal.jsx`: Daily और ERP में वही मूल-source sampling (`warpVersion:3`, `original-single-pass-cubic`) है। Source limit 4096 px, aligned table limit 3600 px। Preview और OCR की geometry समान रहती है।
- `ImageCropModal.jsx`: crop और 90° rotation के बीच lossless PNG transport है; अंतिम cloud payload के समय JPEG encode होता है। हर intermediate step पर JPEG करने से thin digits/dots में बनने वाला loss हटाया गया है।
- `offlineGrid.js`: cloud boxes सीधे final 240×145 / 290×145 output पर तैयार होते हैं; छोटे offline box को पहले छोटा करके फिर बड़ा करने का चरण हट गया। पूरे aligned cell के edge pixels रखे जाते हैं, white padding बाहर लगती है। वास्तविक offline परीक्षण के बाद active numeric recognition tiles 320×160 और lossless PNG किए गए; legacy 200×100 helper उपलब्ध है। इससे processing में बचने वाला detail बढ़ता है, handwriting पहचान की गारंटी नहीं मिलती।
- `cloudGridOcr.js`: final-size image पर soft grayscale, paper-white anchored contrast और bounded sharpening। कोई threshold, rule erasing, digit reconstruction या generative deblur नहीं। Original-colour retry विकल्प उपलब्ध है।
- `ocr.js`: legacy/whole-photo paths भी shared bounded enhancement इस्तेमाल करते हैं। Encoder quality override WebP पर भी लागू है।
- `remarksPhoto.js` / `SupplyPosition.jsx`: capture 4096 px/98 quality, cropped remarks 2400 px तक detail, final-size high-quality rendering और वही edge enhancement। पूरा remarks panel और उसी फोटो का enlarged time gutter रहते हैं। Remarks के handwritten text पर ERP का fixed 64×28 grid नहीं लगाया जाता।

## मोबाइल preview और provider handover

Daily में ≤640 CSS px स्क्रीन पर inline grid तथा cloud preview panel की ऊँचाई min(44vh,360px) है। Cloud image panel की usable width में दिखती है; scrolling छोटे panel के अंदर होती है। Full-screen grid, zoom/pan और line adjustment उपलब्ध हैं। Desktop पर mobile CSS लागू नहीं है।

1.3.65 का selected-provider-first handover शामिल है: quota/rate limit पर उपलब्ध Groq/Gemini/OpenRouter backup को उसी pending page का काम मिलता है। पूरे हो चुके pages दोबारा नहीं पढ़े जाते। सभी providers व्यस्त हों तभी deadline के अंदर known short-reset retry होता है। वास्तविक ERP test में दोनों backups ने deadline खा ली थी; अब known-reset recovery के लिए 20 seconds का read budget सुरक्षित रखा जाता है। Free quota की उपलब्धता provider पर निर्भर है।

## अगले महीने की पहली तारीख: मासिक रिकॉर्ड

- `supplyMonthSummary.js`: स्टेशन का Asia/Kolkata calendar, पिछले पूरे महीने की पहचान, साल बदलने और leap February का समर्थन। दिन की उपलब्धता केवल तारीख और saved record से तय होती है। पिछले पूरे महीने में सभी calendar days अपेक्षित हैं; चालू महीने में आज तक के दिन। छूटा दिन या feeder कभी पुष्ट zero-trip day नहीं माना जाता।
- `supplyMonthReport.js`: उपलब्ध Supply Position दिनों से report तैयार करता है। `supplyDb.js` का preview aggregation स्रोत records या cloud report में लिखे बिना counts और capacitor hours निकालता है। अलग स्थानीय `monthly_supply_reports` store में derived snapshot रहता है। App बंद होने पर OS background execution का दावा नहीं है; पहली तारीख को ऐप खोलने या foreground में लौटने पर तैयारी होती है। खुले ऐप में महीने का बदलाव भी जाँचा जाता है।
- अधूरे स्थानीय स्रोत के साथ पहले से saved monthly report हो तो उसके totals सुरक्षित रहते हैं और `totalsSource` में उनका आधार बताया जाता है। एक दिन के स्थानीय data से पूरा saved monthly total छोटा नहीं किया जाता। सभी स्रोत मिलने पर दोबारा मिलान संभव है।
- `TrippingReport.jsx` पिछला पूरा महीना पहले खोलता है; चालू महीने का अलग बटन, saved-day count और missing/incomplete dates दिखाई देती हैं। Manual max load, max/min voltage और explicit overrides सुरक्षित रहते हैं। Supply Position में max/min/maximum-load अंक नहीं होते; उनसे ऐसे अंक नहीं बनाए जाते।
- Background/foreground reload unsaved input और reset-to-auto changes को नहीं बदलता। पुराने async load का result नई month selection पर नहीं बैठता।
- `supplyMonthCsv.js`: महीने के saved feeder-day records, counts, outage minutes, B/D–S/D type, remark, इसी फोन के reviewed events, monthly totals, saved max/min/maximum-load और capacitor hours की UTF-8 CSV। Missing days और missing feeder records अलग rows हैं। Spreadsheet formula-जैसी text entries escape होती हैं।
- `pdf.js` तथा print-only view में source coverage/छूटे दिनों की सूचना रहती है। PDF, JPG, text और CSV में उपलब्ध source और saved aggregate का अंतर छिपाया नहीं जाता। Existing S/D, B/D और roasting rules नहीं बदले गए।

## UFR: चार फीडरों का मिलान

`ufrFeederGuard.js` हर तारीख और trip के **start time** के लिए बांसगांव तहसील, बांसगांव ग्रामीण (I / Ist), उनवल और गजपुर की उपस्थिति जाँचता है। Restoration times अलग हो सकते हैं। `supplyFeeders.js` के स्थिर aliases से Unwal/UNVAL, Bansgaon I/Ist और अनुमोदित spelling variants मिलते हैं। अलग trip समय या तारीख के event से खाली feeder नहीं भरा जाता।

`RemarksEventsPanel.jsx` OCR review तथा saved reviewed-event panel में छूटे feeder का नाम और समय दिखाता है। अस्पष्ट start time पर अलग जाँच संदेश आता है। चेतावनी मात्र से event, समय, trip count या outage duration नहीं बढ़ता; S/D और B/D events इस UFR rule में नहीं आते।

## बड़ी OCR फोटो और “पिछली scan”

फोन पर बड़ी साफ फोटो के बाद localStorage सीमा भरने से नई scan का परिणाम पुराने cache से बदलता दिख सकता था। `ocrScanStore.js` अब full-resolution photo, readings और evidence को IndexedDB (`KauriramOcrReview/scans`) में रखता है; localStorage में केवल छोटा compatibility mirror रहता है। नया timestamp पुराने record से प्राथमिक है। Storage असफल हो तो साफ त्रुटि आती है, settings या business records नहीं मिटाए जाते। `OfflineOcrPanel.jsx` तथा `SupplyPosition.jsx` इसी save/restore path का उपयोग करते हैं।

## तीनों sections में camera और recent photos

`PhotoSourceSheet.jsx` Daily Energy, Supply Position और Upload to ERP के लिए साझा chooser है। ऊपर कम-से-कम 88 px ऊँचा camera button और स्पष्ट icon; नीचे तीन columns में recent-photo thumbnails। पहली सूची 18 फोटो की है; “और हाल की फोटो” से आगे की सूची और “सभी फोटो” से system gallery खुलती है।

`recentPhotos.js`, `RecentPhotosPlugin.java`, `MainActivity.java` और Android manifest native photo access जोड़ते हैं। Android version के अनुसार runtime image permission; Android 14 में selected-photo/limited access का संदेश और अधिक फोटो चुनने की अनुमति का रास्ता रहता है। अनुमति न मिलने पर camera/system gallery उपयोग योग्य हैं। सूची देखना या permission देना OCR request नहीं करता। चुनी thumbnail के बजाय मूल photo bytes crop/grid में जाते हैं; जरूरत पर HEIF/HEIC को PNG बनाया जाता है।

वास्तविक फोन पर नया chooser तीनों sections में पास: हर जगह 18 thumbnails, camera button 95.2 CSS px ऊँचा और photo grid के ऊपर, horizontal overflow 0। ज्ञात `IMG20261014161816.jpg` thumbnail चुनने पर Daily/Supply में crop और ERP में grid खुला। Runtime permission उपयोगकर्ता ने Allow की। निजी gallery thumbnails evidence में नहीं सहेजे गए। फोटो-list browsing से OCR नहीं चला। Evidence: `mobile_recent_photos_verify.mjs` द्वारा फोन जाँच।

## परीक्षण

- `test_ocr_image_quality.mjs`: curved + perspective synthetic signal में पुराने two-bilinear-pass RMSE 8.777 से नए original-source single-pass RMSE 2.221। यह pixel reconstruction test है, OCR accuracy प्रतिशत नहीं। Faint 245-gray dot, white background, identity sampling, no ringing outside source range, invalid inputs और cancellation जाँचे गए।
- `test_daily_paired_readings.mjs`: 44 boxes/3 pages, same-page pairs, zero Difference jobs, saved Previous mismatch hold, blank baseline check, saved data अपरिवर्तित।
- `test_daily_grid_alignment.mjs`: 25 physical → 22 logical meter rows, full-edge crops।
- `test_daily_partial_resume.mjs`: पहले 16 readings सुरक्षित, 28 बाकी boxes ही दोबारा पढ़े।
- ERP curved mesh, edge crop, perspective geometry, cloud parser/range guards और provider quota handover regressions पास।
- Supply UFR 5+15+20=40 min, S/D और B/D existing semantics पास। पुराने camera-label assertion को अब साझा “फोटो चुनें” label के अनुरूप किया; 169/169 checks पास।
- Web build, Capacitor sync, Android build और APK के 32 web assets का exact comparison पास।
- `test_supply_month_report.mjs`: IST midnight पर next-month/year rollover, 28/29-day February, 31-day counts और 248:00 capacitor total, manual/max/min retention, missing days, read-only preparation, देर से सुधार, Unicode CSV तथा formula-text escaping पास। अधूरे source के सामने saved aggregate retention का regression भी जोड़ा और जाँचा गया।
- `test_ufr_feeder_guard.mjs`: प्रति तारीख/start चार feeders, aliases, अलग restoration, repeated events, unclear time, दूसरे trip से feeder न मिलाना और S/D न बदलना पास।
- `test_ocr_scan_store.mjs`: बड़ी फोटो/evidence का IndexedDB roundtrip, छोटा mirror, localStorage quota-full recovery, legacy read, settings सुरक्षित, missing-newer-photo और storage failure messages पास।
- Audit सुधार: reset-to-auto भी dirty माना जाता है; loading failure पर retry/error दिखता है; print में coverage रहती है; अधूरे daily records saved monthly total को overwrite नहीं करते।
- Portrait monthly PDF के signature boxes में fixed landscape width से clipping मिली; `drawSignatures` को actual page width और page margin के अनुसार बदला गया। Final PDF की दोनों pages में signatures, UFR और coverage दृश्य रूप से जाँचे गए; monthly-final-1.png और monthly-final-2.png evidence हैं।

## वास्तविक फोन जाँच / वितरण

फोन V2219 पर v1.3.66/code73 install सफल। पहली Daily paired scan 65.418 sec में 3/3 pages पूरी: 44 source boxes, 22 values review में भरीं, 16 values saved-Previous mismatch, 4 order/decimal और 2 decimal-place guard पर रुकीं। यह 22 verified digits होने का दावा नहीं। Groq और OpenRouter दोनों ने भाग पढ़े। बाद की वास्तविक repeat जाँच में तीनों cached pages 2.581 sec में लौटे; 22/44 review values मिलीं। 22 saved form entries अपरिवर्तित; Apply नहीं किया गया। नवीन evidence: `daily-paired-phone.json`। Cached run को fresh API call या नई accuracy पुष्टि नहीं कहा गया है।

फोन420×894CSSpx: inline grid368×360, cloud preview360×360, image360px चौड़ी और अंदर vertical scroll; horizontal overflow0। Previous/Present grid2columns,22logical/25physical rows, warpVersion3, एक weak boundary।

ERP पहली fresh scan में 1 page के बाद Groq की OTPM सीमा और दोनों backup timeouts आए। Partial 55/160 review values सुरक्षित रहीं; error छिपाया नहीं गया। उसी देखे failure से recovery-budget fix जोड़ा। ERP scan measurements नीचे हैं; अंतिम वितरण सत्यापन अलग से दर्ज होगा।

### Monthly/UFR और scan restore: फोन evidence

`monthly-ufr-phone.json` में सितंबर 2026 के **13/30 saved days, 17 missing days** दिखे। अक्टूबर में 16 अक्टूबर तक **6/31 saved days, 10 expected days missing** दिखे; भविष्य के दिन missing नहीं कहे गए। Native APK से monthly CSV और PDF बनीं। इसे पूरे महीने का data उपलब्ध होने की पुष्टि नहीं माना गया है।

“पिछला टिप्पणी OCR खोलें” से 13 events और बड़ी मूल preview photo पुनः खुली। Preview में केवल 17:40 का Unwal event अस्थायी रूप से हटाने पर उसी समय/feeder की UFR warning दिखी; original events वापस करने पर warning हट गई। Business Apply, SAP/AppSavy push या saved event परिवर्तन नहीं किया गया। ये phone results coverage-retention के बाद हुए अतिरिक्त audit fixes की regression का विकल्प नहीं हैं।

### Offline OCR: मापा हुआ परिणाम

नए magnetic grid के साथ पुराने offline tiles की baseline Daily **0/44** और ERP **23/160** review values थी। Larger **320×160, PNG** tiles के बाद उसी फोन पर Daily **0/44, 3.538 sec** और ERP **21/160, 9.417 sec** मिले। ERP के 21 में 2 station-rule temperature estimates शामिल हैं; ये 21 independently read digits नहीं हैं। Evidence: `daily-offline-baseline.json`, `erp-offline-baseline.json`, `daily-offline-paired-phone.json`, `new-photo-offline-ocr.json`।

नतीजा: grid से खाने सही अलग होते हैं, पर handwritten अंक समझने की offline recognizer की सीमा बनी है। Larger tiles से इस sample पर reliable autonomous handwriting OCR नहीं हुआ; इसे success/accuracy सुधार नहीं कहा जाएगा। Offline विकल्प उपलब्ध है, पर वास्तविक readings के लिए फोटो review और जरूरत पर cloud/manual correction जरूरी है। खराब सुझाव form में अपने आप नहीं लगाए गए।

## व्यावहारिक सीमा

यह सुधार processing से बनने वाला blur घटाता है। पहले से out-of-focus/हिले हुए camera pixels में गायब अक्षर वापस नहीं बनाए जाते। Weak printed boundary या गलत handwriting reading अभी भी फोटो से review माँगती है। स्कैन की सफलता को हर digit सही होने की गारंटी नहीं कहा जाएगा।

## ERP APK scan जाँच

दी गई IMG20261014161816.jpg (10अक्टूबर reading date),07–14घंटे।91/94lines,3weak outer boundaries; alignment4.024sec। अंतिम OCR39.218sec,3/3pages,1cached page reused, models Groq और Gemini।154/160review values, जिसमें 16 station-rule temperature estimates शामिल हैं; यह154independently observed values नहीं है।6संदिग्ध values खाली। API errors0। ERP upload flags अपरिवर्तित; नया SAP transaction नहीं भेजा गया। Evidence: auto-grid-ui.json, new-photo-ocr.json, apk-auto-flat.png, apk-ocr-preview.jpg।

## वितरण की स्थिति

Recent-photo chooser की फोन जाँच वाला APK: version 1.3.66 / code 73, 38,490,253 bytes, SHA-256 `fe91e57d91a8fc8e775e49859c1fc93a3d7838093f2cf1fe94573ee196206a08`। यह tested build का माप है। यह66tested build है; इसका पूरा काम final v1.3.68 APK/source delivery में शामिल है। Final PDF layout जाँच पास; नवीनतम public/ZIP receipts RELEASE_1.3.68.md में हैं। पुराने intermediate APK hash को अंतिम delivery प्रमाण न मानें।
