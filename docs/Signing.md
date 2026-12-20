# Preparing a separate signed release

The installed Samsung app and the personal APK use the existing debug signing identity. The Windows personal installer is unsigned. Both were built for personal testing. A distribution build needs owner-controlled keys. Keep signing keys and backups outside the source and deliverables.

**Do not uninstall the personal app to change keys.** Android cannot install an unrelated signing identity over the current installation. Uninstalling can erase local records and the keys that protect them. Plan a distinct application ID or a tested migration before distributing a differently signed build. The script never installs anything.

## Android

In a clean checkout, install the Android SDK, set ANDROID_HOME, run npm ci and npm run build in desktop, and return to the project root. Supply an existing release keystore and its alias. Choose a new output folder.

~~~powershell
.\Sign-Release.ps1 -Keystore D:\Keys\planner.jks -KeyAlias planner -OutDir D:\Builds\Android-010
~~~

Enter passwords at the signing tool prompt. An automated signing job can supply RD_STORE_PASSWORD and RD_KEY_PASSWORD through its protected environment. Avoid literal passwords on the command line. The script runs the debug unit tests, builds the release variant, signs it and verifies the APK. The optional UseExistingUnsignedApk switch skips that build for an already checked release. Compare the reported certificate fingerprint with your release records.

This workflow was exercised with a disposable local test identity. The test key and signed test APK were removed. That APK was never installed.

## Windows

Use a clean source checkout with the Tauri prerequisites, the Windows SDK signing tool on PATH, a trusted code signing certificate in the current user's personal store, and the certificate authority's HTTPS timestamp URL. Run npm ci and npm run build under desktop first. Supply the certificate thumbprint and timestamp address through local variables.

~~~powershell
.\Sign-Release.ps1 -Thumbprint $Thumbprint -TimestampUrl $TimestampUrl -OutDir D:\Builds\Windows-010
~~~

The script uses a separate build directory, signs a copy of the decoder, configures Tauri signing and checks the decoder, executable and installer signatures and timestamps. The Windows path still needs a live certificate test. No certificate was created or imported. Signing is separate from publication and update delivery.
