# Kauriram v1.4.14
तारीख 28-11-2026

- SAP TXT import में Oil/Winding का 51.00 जैसे integer temperature 51 में decode होता है।
- 132 kV अनुमानित phase companions अब केवल ±1, ±2 या ±3 होते हैं।
- Oil/MW/MVA column shift और MW > MVA संदिग्ध readings review में रुकती हैं।
- Grid registration और weak-boundary review सुरक्षित है।

परीक्षण
- 42 focused regression tests और SAP round-trip tests पास।
- VIVO 10BD4K01930007X पर v1.4.13 acceptance में 91/94 boundaries, 3 weak-boundary review और real Supabase error banner सत्यापित।
- v1.4.14 artifact में 34/34 web assets समान, signed release, non-debuggable, server role key अनुपस्थित।
- APK को update channel पर प्रकाशित करने से पहले device install/readback पूरा किया जाएगा।

सीमा
Cloud OCR/SAP production write इस acceptance run में नहीं की गई। OCR review gate तक परीक्षण हुआ।

## Final device readback
- VIVO 10BD4K01930007X connected by ADB.
- v1.4.14 installed successfully with versionCode 122.
- Installed APK SHA-256 matched the release APK: dab22d9629e70c31a92f900e19a0351819eb603c19cd8756932e014999d270d2.
- MainActivity launched successfully and the mobile UI rendered.
