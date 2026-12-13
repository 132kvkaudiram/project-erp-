# v1.4.17 — 38 की सही OCR पहचान और release verification

दिनांक 11-12-2026

1. 4 दिसंबर की मूल फोटो के 22:00 10 MVA-II Y बॉक्स की लिखावट और printed divider का contact जाँचें। पहले से सही बने grid, cell IDs और peak-hour row mapping सुरक्षित रखें।
2. मूल unmodified फोटो के साथ सीमित rule-lightened diagnostic view बनाएं। लाइन हल्की करते हुए numeral के वास्तविक ink को सुरक्षित रखें। संदर्भ केवल लिखावट समझने के लिए हो।
3. विवादित R/Y/B triplet के अधिकतम दो focused स्वतंत्र rereads। तत्काल पिछला model scoped fallback से बाहर रहे। Gemini focused reread में 42 सेकंड / 1024 token budget लागू करें। सामान्य OCR path और अनुमत provider chain सुरक्षित रखें।
4. Literal OCR और station phase spread की जाँच करें। Y का literal 38 ही Y anchor हो, R37/B38 के independently observed values सुरक्षित रहें और estimated phases न बनें। 18/78, कमजोर confidence, blank या conflicting response पर review बरकरार रहे।
5. मूल फोटो की VIVO targeted probe से R37/Y38/B38 (.98/.95/.98) प्राप्त हो चुका है। शुरुआती APK test में साफ फोटो 22/22 और 0 mismatch रही। टेढ़ी फोटो पर fallback के बाद 58/110 fields और 8 mismatch मिले, इसलिए इस शुरुआती build को release acceptance नहीं माना गया।
6. अंतिम source और prompt वाले APK पर दोनों फोटो का full OCR पुनः चलाएं। Ground truth comparison में target Y=38, R/Y/B की provenance, hold और mismatch count दर्ज करें। Grid, digit recheck, provider fallback और अन्य relevant regression चलाएं।
7. अंतिम signed APK का version/signature/hash, फोन installation और installed APK byte readback जाँचें। Source ZIP में Android और report files शामिल हों। सही results की पुष्टि होने पर public update manifest में नया संस्करण प्रकाशित करके live artifact की पुनः पुष्टि करें।

अंतिम OCR परीक्षण और प्रकाशन का निर्णय अभी शेष है।

## अंतिम OCR सत्यापन — 12 दिसंबर 2026

VIVO पर दोनों मूल फोटो के नए OCR परीक्षण पूरे हुए। साफ़ फोटो में 22/22 फ़ील्ड भरे और कोई गलत पढ़ाई नहीं मिली। 22:00 की तिरछी फोटो में पुराने Y18 के बाद स्वतंत्र provider ने R37/Y38/B38 पढ़ा। अंतिम नियम ने वास्तविक फोन उत्तर की पुनर्जाँच में Y38 स्वीकार किया। विवादित Y में B38 का सुझाव ऑपरेटर की समीक्षा के लिए उपलब्ध है। शेष Oil T/F2 mismatch और विस्तृत प्रमाण RELEASE_1.4.17.md में दर्ज हैं।
