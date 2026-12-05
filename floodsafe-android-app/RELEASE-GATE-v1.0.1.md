# FloodSafe Nepal v1.0.1 release gate

Baseline: v1.0.0 production source 567c3ecf0b55a6d9c093425410e10b63861a373e.
Preserve v0.9.23 and v1.0.0 backups, original dashboard, original package com.pjbuilts.floodsafenepal, icon and signing identity.

## Verified so far
- GitHub Actions 47513986641: unit tests, release lint, news and telemetry probes succeeded; no APK or AAB was produced.
- Railway earthquake worker: USGS and EMSC connected; FCM validate-only HTTP 200, delivery disabled.
- Separate Supabase news and telemetry APIs deployed; existing feedback function untouched.
- Signing readiness 47514012217: expected original signing secret inputs incomplete.

## Release blockers
1. Confirm NEMRC automated access and permitted frequency; NEMRC remains disabled until confirmed. Source has no verified delivery SLA.
2. Confirm the highest uploaded Play versionCode. 144 is provisional, not a verified unused code.
3. Recover the existing secure local signing process or original signing credentials. Do not generate a replacement. Compare the signer SHA-256 with a known-good signed APK and Play Console App Integrity certificates. The Play app-signing certificate and upload certificate can differ; an APK signed only by the upload key might not update a Play-installed app.
4. Final candidate must include all source changes and pass preflight. Do not use Vercel to build or host APK/AAB.
5. Deliver a directly installable APK only after signature verification, then run the controlled physical device checklist. Do not publish a signed AAB before the user's successful test.
6. Server FCM test is validate-only. Do not send synthetic quake/flood warnings to the public topic; use a controlled device and clearly labeled test message.
7. No fake All Clear, no stale observation as current, no earthquake prediction or guaranteed warning.

## Physical device checklist (not yet executed)
Use a dedicated test device or a test install, never send synthetic warnings to real users.
- Launch, enable notifications and appropriate background location, verify monitoring.
- Verify Stop Alarm through lock-screen action, notification action and app; sound AND vibration stop, danger status remains.
- Verify finite 29-second PCM playback, timeout no later than 30 seconds, repeated observation no extra alarm, material rise and renewed danger can rearm.
- Simulate stale/unavailable data, verify no All Clear; verified fresh normal only.
- Test strict Nepal polygon with interior and foreign events, including a near-border foreign event.
- Verify controlled FCM delivery foreground/background/normal app close; tap opens Home with details.
- Reboot, unlock, verify monitoring/workers restored, previous danger notice marked unconfirmed, no siren replay.
- Verify weather, rainfall, sunrise/sunset, news, station list, map, Sathi AI and EN/NP remain usable.
- Verify no public Test Emergency Alarm setting, permissions denied states, and battery/ANR behavior.
- Document results with device/Android version and timestamps; force-stop and OS restrictions can prevent delivery.
