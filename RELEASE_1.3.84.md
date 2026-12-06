# v1.3.84 — केसरिया / पुरानी Teal थीम

तारीख: 24 अक्टूबर 2026 · Android versionCode: 91

## उपयोग

सेटिंग्स → ऐप की थीम → **केसरिया** या **पुरानी Teal**। नई स्थापना या बिना पुरानी पसंद वाले फोन में केसरिया default है। चुनाव इसी फोन पर याद रहता है; स्टेशन के दूसरे फोन की पसंद नहीं बदलता। थीम चुनते ही स्क्रीन बदलती है, app reload नहीं होता। आगे बनने वाले PDF/JPG/प्रिंट भी उसी रंग में बनते हैं; पहले से export हुई फ़ाइलें नहीं बदलतीं।

## योजना और कार्यान्वयन

1. Shared palette और CSS variables: सभी मौजूदा utility classes में runtime रंग; opacity वाले backgrounds/rings भी समर्थित।
2. Settings में दो बड़े radio विकल्प, रंग का छोटा नमूना और वर्तमान चुनाव स्पष्ट। User manual में उसी path का निर्देश।
3. तेज startup के लिए localStorage; Android पर Capacitor Preferences में अतिरिक्त स्थायी बचत। तेज force-stop परीक्षण में केवल localStorage एक बार पुराना रंग लौटा रहा था; native persistence जोड़कर cold-start पुनः जाँचा। क्रम से writes और startup के दौरान नया user चुनाव बचाने का guard है।
4. Header, Daily table, बाकी मुख्य screens, Tripping print और HTML Daily/Monthly print के hardcoded brand colors को variables से जोड़ा। सफेद reading surfaces और warning/error व्यवहार का code कायम।
5. पहले से import हो चुके PDF/JPG exporter भी चुना palette पढ़ते हैं। Supply/MVA canvas export शुरू होते समय palette का snapshot लेते हैं, ताकि बीच में theme बदलने से आधी फ़ाइल दूसरे रंग में न बने।
6. APK version bump, वास्तविक फोन परीक्षण, source ZIP और update-channel verification।

## बदली मुख्य फ़ाइलें

- src/config/themePalette.js: दोनों palettes, theme validation, fallback, local persistence, storage events और alpha-compatible CSS colors।
- src/lib/themePreferences.js, src/main.jsx: Android Preferences backup, startup hydration, ordered writes।
- src/components/ThemeSettings.jsx, Settings.jsx, UserManual.jsx: settings control और उपयोग निर्देश।
- tailwind.config.js, src/index.css, Header.jsx, TrippingReport.jsx: screen/print रंग और shadows।
- src/lib/pdf.js, supplyImageGen.js, maximumLoad33.js: runtime report palette।
- package.json, package-lock.json, android/app/build.gradle, src/lib/ocr.js: version 1.3.84/code91।
- scripts/mobile_theme_verify.mjs, verify_report_branding.mjs, package_source.ps1, verify_source_zip.mjs: दोनों themes का परीक्षण और वितरण।

## जाँच के परिणाम

- फोन **005162713722563C** पर v1.3.84 installed। VIVO पर कोई action नहीं।
- दोनों themes × Daily, Supply, ERP, Max/Min & Tripping, Monthly = **10 screen checks pass**। कोई horizontal page overflow नहीं; तीनों OCR sections में एक photo entry; icon का सफेद plate intact।
- Settings toggle पर app/root reload नहीं हुआ। Native preference में Teal सेव हुआ; force-stop/cold-start के बाद Teal और selected radio दोनों कायम। परीक्षण के अंत में पसंद वापस केसरिया रखी।
- दोनों themes में Daily और Monthly PDF/JPG, Supply PDF/JPG, MVA JPG और Daily HTML print (background on/off) pass। Default Daily/Monthly/Supply PDF एक पेज रहा। Logo/watermark और text-overlap जाँच pass।
- Rendered Daily/Monthly PDF, Supply और MVA image के header pixels में केसरिया/Teal अलग और सही मिले। चुनी screenshots को आँखों से भी देखा।
- MVA fixture: चयनित 23-10-2026 का report 22-10-2026; केवल कुल **27.1 MVA**; individual transformer values/time photo में नहीं।
- Browser fixture tests: external requests=0, business writes=0। Theme परीक्षण में OCR API calls, SAP upload या WhatsApp recipient को message नहीं किया गया। यह release रंग/appearance का है; पिछली OCR accuracy सीमाओं का विवरण RELEASE_1.3.83.md में कायम है।
- Source integrity: 148 files / 423 relative imports / 0 issues। Vite और Android build pass। Build के पुराने bundle-size/pdfjs/Gradle warnings nonfatal।

## प्रमाण और वितरण

verification/mobile-keys-1.3.84/theme/report.json: वास्तविक फोन और cold-start।
verification/mobile-keys-1.3.84/browser-reports/{saffron,teal}/report.json: exports/print।
verification/mobile-keys-1.3.84/browser-reports/palette-pixels.json: rendered color samples।

APK: releases/Kauriram-Energy-v1.3.84.apk
Size: 38,148,689 bytes
SHA-256: 9324dccbfd938255c738359642dbfe4f899cd6feffee7333cd62f64acd98607c

Source ZIP में Android, जरूरी स्रोत, release notes और env configuration शामिल; build caches/admin service credential बाहर। Archive size/hash और Desktop copy की पुष्टि source-package-audit.json तथा desktop-delivery.json में मिलेगी। Public APK पूरा डाउनलोड कर hash मिलाने और manifest readback के बाद published-manifest.json ही channel की अंतिम पुष्टि है।
