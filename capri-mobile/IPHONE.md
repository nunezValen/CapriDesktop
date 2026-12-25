# Capri Mobile on the iPhone (this fork)

`capri-mobile/` is Capri Mobile v1.1.2 ([nunezValen/CapriMobile](https://github.com/nunezValen/CapriMobile),
tag `v1.1.2`) with changes so the iPhone build compiles and does what the Android one does, where iOS
allows it. Android behaves as before.

| On Android | On the iPhone |
|---|---|
| Local model (llama.rn) on the CPU | Builds on iOS (`scripts/patch-llama-rn.js`, run by `postinstall`: React Native 0.88 removed the `RCTCxxBridge` llama.rn used) and runs on the GPU (Metal), falling back to the CPU on iPhones older than the A14 |
| Timers and alarms in the Clock app | iOS doesn't let apps add them, so they ring as Capri's local notifications (`src/brain/reminders.ts`). No push entitlement: a free Apple ID can sign it |
| Received files open in the app for their type | The share sheet (Save to Files, AirDrop, other apps); Capri's Documents folder also shows up in the Files app |
| Any installed app by name | Apps by URL scheme: 49 now (iOS allows 50 in `LSApplicationQueriesSchemes`) |
| Updates itself from GitHub | Finds the newest `.ipa` among this fork's releases (`IOS_UPDATE_REPO` in `src/update/updater.ts`) and opens its download, to sideload again |
| Floating Capri over other apps | Not possible on iOS |

**Models by RAM (both platforms):** the model list reads the phone's RAM (`expo-device`) and marks the
smartest model that fits as *Best for this phone* (also the default), and the ones too big with the RAM
they need. A model needs about its file size × 1.25 + 250 MB; iOS lets an app use roughly half the
phone's RAM, Android a bit more. A 4 GB iPhone 12 gets Gemma 3 1B; 6 GB phones Qwen 2.5 3B; 8 GB and
up Gemma 3 4B; 2 GB phones Qwen 2.5 0.5B. Qwen 2.5 0.5B and 3B were added for those sizes.

## Building the .ipa

Unsigned, then signed on your side with Sideloadly or AltStore and your Apple ID:

- **Codemagic:** `codemagic.yaml` at the root of the repository, workflow *Capri Mobile iOS (unsigned .ipa)*.
- **GitHub Actions:** `.github/workflows/ios-ipa.yml`, which runs when `capri-mobile/` changes on the
  iPhone branch and attaches the `.ipa` to a pre-release.
- **A Mac:** Xcode 27, then `npm ci` and `npx expo prebuild --platform ios` here, and open
  `ios/Capri.xcworkspace`.

Expo SDK 58 needs **Xcode 27**.
