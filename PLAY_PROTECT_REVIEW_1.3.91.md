# Play Protect समीक्षा — 11 November 2026

## वास्तव में पता चला

मालिक ने “Play Protect: Harmful app / Blocked” बताया। exact category/screenshot या Google का classification verdict अभी उपलब्ध नहीं है। इसे सामान्य Unknown source warning या निश्चित false positive नहीं माना गया।

v1.3.90 distribution APK debuggable build थी। v1.3.91 में उसी signing key/package से production Release, versionCode98, debugging बंद। Build helper का default Release कर दिया ताकि अगली बार अनजाने में debug APK वितरित न हो। यह सुधार detection का सिद्ध कारण या warning-clear होने का प्रमाण नहीं है।

Merged production manifest में permissions: Internet/network-state, camera, photo/media access, legacy photo storage maxSDK32, REQUEST_INSTALL_PACKAGES (existing user-triggered updater), तथा AndroidX signature-scoped receiver permission। READ_SMS, RECEIVE_SMS, Accessibility service और Notification Listener permissions नहीं मिले। Camera/recent images उपयोगकर्ता के scan action के लिए हैं। पूरी dependency supply-chain/malware audit या Google clean certificate का दावा नहीं।

## Silent install का सही अंतर

ADB installation और फोन के ordinary self-updater अलग हैं। Android 12+ PackageInstaller में कुछ शर्तों पर updating itself के लिए user action न माँगने का documented विकल्प है, लेकिन वह Play Protect block को bypass नहीं करता; installer को STATUS_PENDING_USER_ACTION भी संभालना होता है। इस release में नया silent-installer या bypass नहीं जोड़ा गया। सुरक्षा scan/Play Protect बंद नहीं किए, package identity/signing बदलकर detection छिपाने का प्रयास नहीं किया।

## अगर block बना रहता है

Google की developer guidance के अनुसार APIs/permissions/SDKs और APK structure की समीक्षा के बाद गलत classification के लिए official appeal करें। Form को email, package और VirusTotal-uploaded APK का SHA256 चाहिए। यह प्रक्रिया नीचे दर्ज परिणाम के साथ पूरी की गई है; Google के final decision की प्रतीक्षा है।

Package: com.kauriram.energy. Developer: Sandeep Kumar. App: Kauriram Daily Energy. Purpose: station meter/OCR, supply reports and operator-initiated SAP/AppSavy workflows.

Google references (11 November 2026 को पढ़े):
- https://developers.google.com/android/play-protect/warning-dev-guidance
- https://support.google.com/googleplay/android-developer/answer/2992033
- https://support.google.com/googleplay/android-developer/contact/protectappeals
- https://developer.android.com/reference/android/content/pm/PackageInstaller.SessionParams#setRequireUserAction(int)

Final APK hash/phone/release results: RELEASE_1.3.91.md में।


## अंतिम प्रत्यक्ष परीक्षण — Play Protect रोक अभी बनी है

VIVO 10BD4K01930007X पुनः जुड़ने के बाद v1.3.91 का hash-matched APK सामान्य Android Package installer से खोला। “App scan recommended” पर Google का “Scan app” चुना; परिणाम **Harmful app blocked / This app may be harmful** आया। More details ने कोई विशेष malware category नहीं बताई। **Install anyway नहीं चुना**, Play Protect बंद नहीं किया और blocked APK को ADB से जबरन install नहीं किया। फोन पर v1.3.90/code97 ही है। Debugging-off को detection का समाधान मानना गलत होगा।

यह genuine Google classification का प्रमाण है, लेकिन specific source cause या false-positive का प्रमाण नहीं। नया production release अभी user-install acceptance में fail है। Screenshots: verification/audit-fixes-1.3.90/play-protect-block-v91.png; structured result: play-protect-v91-result.json.

v1.3.91 public artifact/hash और manifest पहले प्रकाशित हुए थे। उसके बाद पुराने v1.3.90 manifest को वापस करने वाली command automatic approval review ने “blocked by policy” कहकर अस्वीकार की; rollback executed नहीं हुआ। अगला channel status independently पढ़कर delivery record में दिया जाएगा। इस बाधा को छिपाकर release fully verified नहीं कहा जा सकता।

अपील का draft और final record PLAY_PROTECT_APPEAL_DRAFT_1.3.91.md में है। Google form में VirusTotal-uploaded APK hash/email की जरूरत थी। Owner ने exact APK की VirusTotal submission और Google appeal के लिए authorization तथा contact email दिया था।


## अंतिम submission स्थिति

11 November 2026 को owner-authorized upload से exact production APK VirusTotal पर scan हुई। Report URL: https://www.virustotal.com/gui/file/6dd759b8e51b098996fe5c1ca2660620b8b532eac22a069a2c9f49f2fa08e4ea । परिणाम: **0/68 security vendors detected the APK**, Google सहित report में listed vendors ने “Undetected” दिया; छह vendors ने file type process नहीं किया।

इसके बाद **132kvkaudiram@gmail.com** signed-in account से Google का official Play Protect Appeals Submission Form भेजा गया। Form ने visible receipt **“Your email has been sent”** दिखाया। Form के अनुसार appeal decisions final हैं और response नहीं मिलेगा। यह receipt appeal delivery का प्रमाण है; यह Google द्वारा block हटाने अथवा APK को clean घोषित करने का प्रमाण नहीं है।

Public channel की अंतिम read-only जाँच: **v1.3.91**, force=false, SHA256 6dd759b8e51b098996fe5c1ca2660620b8b532eac22a069a2c9f49f2fa08e4ea। v1.3.90 पर rollback की automatic-approval rejection ऊपर दर्ज है; rollback का दावा न करें। फोन में v1.3.90/code97 है, v1.3.91 Google scan पर blocked है। USB परीक्षण के लिए बदली stay-awake setting वापस 0 कर दी गई।
