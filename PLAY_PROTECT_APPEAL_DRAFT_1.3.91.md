# Google Play Protect appeal — submitted

Official form: https://support.google.com/googleplay/android-developer/contact/protectappeals

Email: 132kvkaudiram@gmail.com (owner supplied).
Developer: Sandeep Kumar
Application: Kauriram Daily Energy
Package: com.kauriram.energy
Version: 1.3.91 (98)
APK SHA256: 6dd759b8e51b098996fe5c1ca2660620b8b532eac22a069a2c9f49f2fa08e4ea
APK: https://<your-supabase-project>.supabase.co/storage/v1/object/public/updates/kauriram-v1.3.91.apk
Signer SHA256: bac635c24a3327d1e7c04f62fb585727e1195d8af781cfd73df82b20d15a8260

## Additional information

Please review the Play Protect classification of this station operations application. On 11 November 2026, a normal update on VIVO V2219 first displayed “App scan recommended”. After selecting “Scan app”, Play Protect displayed “Harmful app blocked” and “This app may be harmful”. We did not override this result.

The app is used by a small group of station operators for meter-reading OCR, daily energy/supply reports and user-initiated SAP/AppSavy submissions. Version 1.3.91 is a production Release build with debugging disabled, using the same package and signing certificate as earlier versions. The merged manifest does not declare SMS reading/receiving, Accessibility or Notification Listener permissions. Camera/photo permissions support user-selected scan images. REQUEST_INSTALL_PACKAGES supports the user-triggered update flow.

The debug-to-release change did not clear the classification. We request a review of this exact APK; we do not assert that our local functional tests constitute an independent malware assessment. We can provide the screenshot and exact build/hash details.

## Submission prerequisites and result

The owner authorized exact-APK submission to VirusTotal and a Google appeal using the supplied contact email. VirusTotal scanned the APK at the hash above on 11 November 2026: **0/68 vendors detected it**, including “Google: Undetected”; six vendors reported that the file type could not be processed. Report: https://www.virustotal.com/gui/file/6dd759b8e51b098996fe5c1ca2660620b8b532eac22a069a2c9f49f2fa08e4ea .


## अंतिम submission स्थिति

**Submitted on 11 November 2026.** The official form was completed under the signed-in account **132kvkaudiram@gmail.com** and visibly confirmed **“Your email has been sent.”** Google’s form also states that decisions are final and no response will be sent. This confirms appeal delivery only; the Play Protect block remains pending Google’s decision.

Public channel की अंतिम read-only जाँच: **v1.3.91**, force=false, SHA256 6dd759b8e51b098996fe5c1ca2660620b8b532eac22a069a2c9f49f2fa08e4ea। v1.3.90 पर rollback की automatic-approval rejection ऊपर दर्ज है; rollback का दावा न करें। फोन में v1.3.90/code97 है, v1.3.91 Google scan पर blocked है। USB परीक्षण के लिए बदली stay-awake setting वापस 0 कर दी गई।
