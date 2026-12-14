# Open Agency for Android on local Wi-Fi

This app opens the responsive Workspace in Android System WebView. Assistant, conversation state and permissions use the existing frontend. The laptop runs Open Agency and a local HTTPS gateway. Keep the laptop awake and both devices on the same network. The app does not need USB after pairing.

## Daily use

After the first USB installation, use `.\run-windows.cmd start` from the backend checkout. The Windows launcher starts the paired Wi-Fi gateway when the frontend is ready on port 3000. The launcher also handles `status`, `restart` and `stop`. Set `AGENCY_WORKSPACE_WIFI_AUTO_START=false` to skip automatic startup.

If you start containers directly or reconnect to Wi-Fi later, start the gateway manually from PowerShell in the frontend checkout.

```powershell
.\mobile\wifi.ps1 start
```

Open **Open Agency** on the paired phone and sign in using the local account. The phone has its own browser session and preferences. Android asks for microphone access when you enable voice. Use Assistant in the foreground. The separate [voice companion](../../Open-Agency/mobile/android/README.md) supports screen-off voice sessions.

The Workspace app needs no pairing code. In Assistant, say “Hey” and your main agent's name, then wait for **Listening** before asking a question. If the phrase is missed, choose **Listen now** in Voice options for a temporary session. When testing near your laptop, keep only one Assistant in the foreground to avoid duplicate requests.

```powershell
.\mobile\wifi.ps1 status
.\mobile\wifi.ps1 stop
```

If the laptop address changes, run `.\mobile\wifi.ps1 start` again. Enter the new IPv4 address on the app's reconnect screen. Use `-Address` to select another local interface if Wi-Fi has a different name. Stop and start the gateway to renew the server certificate.

## First installation or update

Use Windows, Node.js, OpenSSL (Git for Windows works), JDK 17, Gradle 8.10.2 and Android SDK platform 35 with Build Tools 35.0.0. The script detects the existing Open Agency Windows Android toolchain. Otherwise set ANDROID_HOME and JAVA_HOME and put Gradle and adb on PATH. Run the frontend at http://localhost:3000 with API requests using the frontend origin.

Connect one unlocked phone over USB, authorize this laptop for USB debugging and run the command below. Add `-Offline` if Gradle dependencies are cached.

```powershell
.\mobile\wifi.ps1 install
```

The script builds, lints, verifies the APK signature, installs the app, pairs its public certificate, starts the gateway, and launches the app. Reinstall with the same signing key to retain local data. This is a local development build signed with the SDK user key. The installed WebView is non-debuggable.

## Connection and access

- The gateway binds TCP 3443 on the requested private address. It forwards HTTP and WebSocket requests to 127.0.0.1:3000. The frontend and backend keep their existing port bindings.
- The APK trusts the generated laptop CA. The private client key stays in Android Keystore. The gateway requires the paired certificate before forwarding requests. Pairing a replacement phone replaces the previous certificate. An ordinary browser cannot open the gateway.
- Pairing grants network access to the full frontend. Normal sign-in, permissions and approval checks still apply. No laptop session cookies are copied. The APK alone cannot pair another phone.
- Local keys, the public phone certificate and the installable APK are under `%LOCALAPPDATA%\OpenAgency\workspace-wifi`. Keep that folder private. Stop the gateway and remove `phone.pem` there to revoke the device. Reinstall to pair again.
- If connection fails, check the laptop address, gateway status, frontend availability, and whether the Wi-Fi network isolates clients. The setup does not change firewall rules, create a public tunnel, or register a startup service.
- Run `node --test mobile/gateway.check.mjs` to test routing, host and origin checks, and sign-in redirects.
