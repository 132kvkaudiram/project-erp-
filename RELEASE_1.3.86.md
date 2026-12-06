# v1.3.86 — Glass design और स्पष्ट Import / Export

24 अक्टूबर 2026 · Android versionCode 93

## अंतिम अनुरोध और परिणाम

संदर्भ: C:/Users/Sandeep/Downloads/sample.png। Teal theme में sample जैसा navy/blue glass header, सुनहरा station title और छह अलग रंग के KPI। केसरिया theme में केसरिया, copper/coral, muted purple और warm grey; उसकी decorative KPI/section palette से teal हटाया गया। Station name की अलग glass पट्टी और logo का चौड़ा glossy frame दोनों themes में हैं।

- Station All-Over Loss: हल्का saffron gradient, सफेद label/value।
- Daily/Monthly table: Import का हरा badge/received अंक; Export का coral badge/sent अंक। दिशा पढ़ने के लिए Imp/Exp अथवा प्राप्त/निर्गत text कायम।
- MVA export: दोनों themes में संख्या के पीछे का रंगीन rectangle हटाया। अब हल्का page background, low-opacity watermark और theme से मेल खाता गहरा MVA text।
- MVA में केवल कुल 27.1 MVA, daily record से एक दिन पहले की तारीख; individual values या time export में नहीं। मौजूदा गणना और manual override वही हैं।
- Daily, Monthly, Supply, MVA और Max/Min & Tripping के PDF/JPG तथा उपलब्ध print layouts में matching header/table treatment। PDF text vector रहा; glass background सजावट के लिए है, OCR image या reading pixels पर कोई blur नहीं लगाया गया।
- Settings में केसरिया/पुरानी Teal और फोन पर persistent preference कायम।

## कार्यान्वयन योजना — पूरी

1. sample का दृश्य निरीक्षण करके palette, hierarchy और glass treatment तय किया।
2. shared reportDesign palette और reportGlass rendering helper बनाया; header, date badge, station-name plaque, KPI, section bars और transformer subtotal में उपयोग।
3. CSS में screen/print colors और GlassKpi component जोड़ा। Reading input/printed cell backgrounds हल्के रखे।
4. PDF/JPG के लिए cached glass background, sharp vector text और bundled logo का उपयोग। Monthly/Tripping के actual export paths भी branded builder से गुजरते हैं।
5. Supply/MVA canvas में aligned letterhead और body watermark; user correction के बाद MVA number panel हटाया।
6. Import/Export रंग theme से स्वतंत्र किए ताकि दोनों themes में दिशा साफ रहे।
7. दोनों themes के browser exports, VIVO के actual APK, native cache/export handoff और Android print preview जाँचे।
8. version bump, final APK integrity, Android सहित source ZIP, Desktop delivery और public channel hash verification।

## प्रमुख बदली फ़ाइलें

- src/config/reportDesign.js और themePalette.js: Teal/warm palettes, glass CSS variables।
- src/lib/reportGlass.js: rounded gradients, subtle gloss/border/shadow; bounded cache।
- src/components/GlassKpi.jsx, DailyEntry.jsx, MonthlyReport.jsx: screen KPI और अलग direction chips।
- src/index.css, Header.jsx की मौजूदा theme variables: letterhead/name plate/logo frame, print glass and direction colors।
- src/lib/pdf.js: colored glass panels, import/export pills and amounts, branded Monthly/Tripping exports।
- src/lib/reportLogo.js: neutral glossy frame, अधिक inset, aspect-correct sharp artwork।
- src/lib/supplyImageGen.js, maximumLoad33.js: glass letterhead, station title plaque, neutral page और MVA का plain background।
- PrintDaily.jsx / PrintMonthly का साझा layout, TrippingReport.jsx: themed print layouts।
- scripts/verify_report_branding.mjs, mobile_theme_verify.mjs, mobile_glass_verify.mjs, mobile_mva_theme_verify.mjs, mobile_report_branding_verify.mjs: proof harness।
- package.json / lockfile / Android gradle / OCR version label: 1.3.86 / code93।

## परीक्षण प्रमाण

Current proof: verification/mobile-keys-1.3.86/। User ने इस turn में **VIVO 10BD4K01930007X** पर परीक्षण की अनुमति दी। अंतिम APK इसी VIVO पर लगाया गया।

- theme/report.json: दोनों themes × पाँच sections, कुल 10 screen checks; no horizontal overflow; photo entry एक; cold-start preference preserved।
- glass-screen/report.json: छह distinct KPI gradients; white foreground; Total Loss saffron; दोनों themes में प्रदर्शित totals समान; text filter=none।
- browser-reports/{teal,saffron}/report.json: Daily, Monthly, Tripping, Supply PDF/JPG; MVA JPG; Daily HTML print with backgrounds on/off। Default report fixtures एक page रहे; icon/watermark text से नहीं टकराए।
- browser-reports/color-checks.json: rendered PDF में Import green/Export coral के pixels सत्यापित; दोनों MVA images के पुराने rectangle वाले क्षेत्र में pale page background।
- 10BD4K01930007X/mva-themes/report.json: actual APK WebView से दोनों themes के MVA images; panel हटने का pixel check।
- 10BD4K01930007X/report-branding/report.json: नौ native export files, share handoff interception और actual Android print preview/cancel lifecycle। कोई recipient/message नहीं भेजा गया; business writes=0, OCR calls=0, SAP upload=false। VIVO बिना printer चुने भी local preview render करता है; इसे printer-selection सफलता नहीं बताया गया।
- Source integrity: 151 files, 430 relative imports, 0 issues। Vite/Gradle builds pass।
- Screenshots और rendered pages देखकर readability/spacing की जाँच हुई। Fixture exports का data केवल design परीक्षण के लिए है; वास्तविक station data के रूप में भेजा नहीं गया।

## वितरण

Final APK: releases/Kauriram-Energy-v1.3.86.apk
Bytes: 38,151,502
SHA-256: c281139531a189673d2e13a8d61124604b6bdea76f874cb9f8c1f1e053bb0307

v1.3.85 प्रारंभिक glass release था; आगे आए corrections इस final version में हैं। Source ZIP में Android और जरूरी स्रोत शामिल; caches/admin credential बाहर। Source size/hash के लिए source-package-audit.json, public APK full-download match/readback के लिए published-manifest.json और Desktop copies के लिए desktop-delivery.json देखें।
