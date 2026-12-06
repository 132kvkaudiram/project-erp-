# Kauriram v1.4.1

1. Use the verified v1.3.101 source. Set the app and Android version to 1.4.1 and Android build number to 109.
2. Build and sign with the existing Android signing identity. Verify the assets, manifest, version and OCR configuration against the previous release.
3. Verify that a device on v1.3.101 sees v1.4.1 as newer. Publish the APK to the existing Supabase channel after the public APK hash matches the signed build.
4. Copy the APK, Android source archive and release notes to Desktop. The phone can use the channel's normal update flow when the app is reopened.
