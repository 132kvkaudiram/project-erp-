# v1.3.91 — production Release

11 November 2026 · Android code98 · com.kauriram.energy.

Includes all v1.3.90 audit corrections and enlarged AppSavy/mobile buttons. This version switches distribution to a production Release build with debugging disabled, keeping the same application ID/signing certificate and existing data-update path. Build script defaults to Release.

The user reported a Play Protect harmful-app block. Debugging being enabled was observed; it was NOT proven to be the cause of that classification. No silent-installer bypass, Play Protect disabling or identity swapping was performed. The exact production APK was owner-authorized for VirusTotal review (0/68 detections) and Google’s official appeal form was submitted; see PLAY_PROTECT_REVIEW_1.3.91.md. The block remains pending Google’s decision.

Audit details and targeted tests/device exports: AUDIT_FIX_CHANGE_REPORT_1.3.90.md. Those phone checks used v1.3.90. Final production phone acceptance is recorded separately below; do not confuse it with the earlier debug APK test.

APK bytes: 34922864
APK SHA256: 6dd759b8e51b098996fe5c1ca2660620b8b532eac22a069a2c9f49f2fa08e4ea
Signer SHA256: bac635c24a3327d1e7c04f62fb585727e1195d8af781cfd73df82b20d15a8260
APK CRC and 32 matching web assets verified.

Local build/artifact evidence: verification/audit-fixes-1.3.90/release-v91-artifact.json and release-v91-manifest.json.


## अंतिम प्रत्यक्ष परीक्षण — Play Protect रोक अभी बनी है

VIVO 10BD4K01930007X पुनः जुड़ने के बाद v1.3.91 का hash-matched APK सामान्य Android Package installer से खोला। “App scan recommended” पर Google का “Scan app” चुना; परिणाम **Harmful app blocked / This app may be harmful** आया। More details ने कोई विशेष malware category नहीं बताई। **Install anyway नहीं चुना**, Play Protect बंद नहीं किया और blocked APK को ADB से जबरन install नहीं किया। फोन पर v1.3.90/code97 ही है। Debugging-off को detection का समाधान मानना गलत होगा।

यह genuine Google classification का प्रमाण है, लेकिन specific source cause या false-positive का प्रमाण नहीं। नया production release अभी user-install acceptance में fail है। Screenshots: verification/audit-fixes-1.3.90/play-protect-block-v91.png; structured result: play-protect-v91-result.json.

v1.3.91 public artifact/hash और manifest पहले प्रकाशित हुए थे। उसके बाद पुराने v1.3.90 manifest को वापस करने वाली command automatic approval review ने “blocked by policy” कहकर अस्वीकार की; rollback executed नहीं हुआ। अगला channel status independently पढ़कर delivery record में दिया जाएगा। इस बाधा को छिपाकर release fully verified नहीं कहा जा सकता।

अपील का draft और delivery record PLAY_PROTECT_APPEAL_DRAFT_1.3.91.md में है। Google form में VirusTotal-uploaded APK hash/email की जरूरत थी। Owner authorization के बाद exact APK VirusTotal पर scan हुई और appeal भेजी गई।


## अंतिम submission स्थिति

Owner-authorized VirusTotal analysis of the exact SHA-256 finished with **0/68 detections**; report: https://www.virustotal.com/gui/file/6dd759b8e51b098996fe5c1ca2660620b8b532eac22a069a2c9f49f2fa08e4ea . Google’s official appeal was then submitted from **132kvkaudiram@gmail.com**, with a visible receipt: **“Your email has been sent.”** The form says the decision is final and no response will be sent. This is delivery evidence only; it does not prove that Google has removed the block.

Public channel की अंतिम read-only जाँच: **v1.3.91**, force=false, SHA256 6dd759b8e51b098996fe5c1ca2660620b8b532eac22a069a2c9f49f2fa08e4ea। v1.3.90 पर rollback की automatic-approval rejection ऊपर दर्ज है; rollback का दावा न करें। फोन में v1.3.90/code97 है, v1.3.91 Google scan पर blocked है। USB परीक्षण के लिए बदली stay-awake setting वापस 0 कर दी गई।
