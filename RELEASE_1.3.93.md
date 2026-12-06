# Kauriram Daily Energy v1.3.93

13 नवंबर 2026 · Android versionCode 100 · `com.kauriram.energy`

## कैमरा और OCR

- Daily Energy, Supply Position और Upload to ERP के HD कैमरे में लाइव दस्तावेज़ पहचान जोड़ी। फोन पर कागज़ के चार कोनों का मिलान लगातार दो फ्रेम में होने पर हरा बॉर्डर दिखता है। सिर्फ़ टेबल मिलने पर पीला बॉर्डर रहता है और ऐप पूरे कागज़ को फ्रेम में लाने को कहता है।
- पहचान कम आकार वाले कैमरा फ्रेम पर अलग worker में चलती है। शटर वही HD फोटो मौजूदा crop और grid समीक्षा में देता है। लाइव बॉर्डर फोटो की सामग्री को नहीं काटता।
- धीमे OCR provider के बाद उपलब्ध fallback को पढ़ने के लिए समय दिया। Gemini 3.8 Flash प्राथमिक चयन बना रहा।
- Play Protect की चेतावनी पर updater अब इंस्टॉलेशन रोकने और उपलब्ध Google scan चलाने की सलाह देता है।

## Supabase

- ऐप में sync की प्रगति और सफल sync अलग दिखाई देती हैं। त्रुटि पर बैनर में प्रभावित काम, असली संदेश, समय और उपलब्ध HTTP या database code दिखता है।
- दो फोन के रिकॉर्ड अलग होने की सूचना स्क्रीन पर दिखती है। समान संदेश एक बार दिखाया जाता है। त्रुटि retry के दौरान बनी रहती है और प्रभावित काम सफल होने पर हटती है।

## स्थानीय सत्यापन

- मौजूदा कैमरा, crop, Daily और ERP geometry, OCR fallback, Supabase sync status और दो फोन के रिकॉर्ड मिलान की जाँचें पास।
- लाइव पहचान में perspective वाले कागज़ के चार कोने, खाली फ्रेम, सिर्फ़ धारियाँ, कटे किनारे, गोल वस्तु और हिलता फ्रेम जाँचे। असली ERP फोटो पर 0°, 90°, 180°, 270° और ±8° तथा Daily form पर पहचान जाँची।
- Signed release APK 34,944,289 bytes। SHA-256 `5c3cdbf1914469c07f8ede2ed4b28eb25a891ddbbb709ba4ae17cc8277bd9662`। Signature और ZIP alignment पास।
- APK में सभी 34 bundled web files का SHA-256 build output से मिला। Packaged worker ने sample ERP फोटो में चार कोने लौटाए।

## VIVO पर सामान्य इंस्टॉलेशन

- VIVO `10BD4K01930007X` की Downloads में वही SHA-256 वाला APK रखा और File Manager से Android installer खोला। Google की scan पूरी होने पर **Harmful app blocked / This app may be harmful** दिखा। फोन ने v1.3.92 / code 99 बनाए रखा। Screenshot `verification/camera-sync-1.3.93/play-protect-block.png` में है।
- इसी कारण वास्तविक कागज़ के साथ live camera और Supabase banner का v1.3.93 फोन सत्यापन बाकी है। v1.3.93 सार्वजनिक अपडेट चैनल पर प्रकाशित नहीं हुई।

## AI सेवाओं की लाइव जाँच

जाँच के लिए एक ही कृत्रिम `728.43` वाली JPEG भेजी गई।

| मॉडल | वास्तविक परिणाम |
|---|---|
| Gemini 3.8 Flash | दो image generation अनुरोध timeout और तीसरे पर HTTP 503 `UNAVAILABLE`। Primary key से model metadata और image token count दोनों HTTP 200। |
| Gemini का Supabase relay | Health probe HTTP 404। |
| Groq Qwen 3.8 27B | HTTP 200, `728.43`। |
| OpenRouter Dots3 Note Free | HTTP 200, `728.43`। |
| OpenRouter Gemma 4 fallback | Upstream HTTP 429। |
| TokenHarbor DeepSeek V4.1 Flash Free और MiMo V2.6 Flash Free | दोनों HTTP 200, `728.43`। |
| OpenCode Zen MiMo V2.5 और Muse Spark 1.3 | दोनों HTTP 401, key expired। |
