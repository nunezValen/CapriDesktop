<p align="center">
  <a href="https://ko-fi.com/capridesktop" target="_blank">
    <img src="https://ko-fi.com/img/githubbutton_sm.svg" alt="Support me on Ko-fi" />
  </a>
</p>

# Capri Mobile

**Capri on your phone.** Talk to her or hold the mic: she opens your apps, plays music, sets timers and
alarms, searches, navigates and calls. Pair her with **[Capri Desktop](https://github.com/nunezValen/CapriDesktop)**
and the phone becomes her way to your PC too: she jumps over to do things there, shows you your screen
live, sends you files, plays League with you and comes back to tell you it's done.

---

## Install (Android)

1. Download the `Capri-Mobile-<version>.apk` from the [latest release](https://github.com/nunezValen/CapriMobile/releases/latest)
   on your phone.
2. Open it. Android will ask to **allow installs from this source** (your browser or file manager):
   allow it once and go back.
3. Install. Google Play Protect may say the app is **unknown** or ask to **scan it**: that's because it
   isn't from the Play Store. Choose *Install anyway* (or *More details > Install anyway*).
4. Open Capri and follow the first setup: language, your name, pairing with your PC (optional) and her
   brain.

Requirements: **Android 7.0 or newer, 64-bit (arm64)**, which is every Android phone of the last
several years. The APK is about 120 MB (most of it is the engine for her on-phone brain, in versions
for each kind of processor), plus the optional model itself (300 MB to 2.5 GB).

Updating: say **"update yourself"** or go to *Settings > About > Check for updates*. She downloads the
new version from these releases and opens Android's installer. Try it whenever something seems off:
the fix may already be out.

> Upgrading from a test build: if Android says *"App not installed"* or that the package conflicts,
> uninstall the old Capri first (test builds were signed with a different key).

## Permissions, and why she asks

Capri asks for each one when a feature needs it, never all at once at the start.

| Permission | What for | When it's asked |
|---|---|---|
| **Microphone** | Hearing you when you hold the mic button | The first time you hold it |
| **Speech recognition** | Turning what you say into text (the phone's own engine) | With the microphone |
| **Camera** | Scanning the pairing QR that Capri Desktop shows | When you pair by QR (you can type the code instead) |
| **Nearby / local network** | Talking to Capri Desktop on your Wi-Fi | Android: not asked. iPhone: when you pair |
| **Display over other apps** | Floating Capri over your other apps | When you turn on *Floating Capri* (Android settings screen) |
| **Usage access** | Knowing **which app** is open so she can comment on it (only its name, never the screen) | Optional, from *Settings > Floating Capri* |
| **Notifications** | The notification Android requires while she floats (with a *Hide* button) | When Floating Capri starts |
| **Install unknown apps** | Installing her own updates from GitHub | The first time she updates herself |
| **Alarms** | Setting timers and alarms in your Clock app | Not asked (normal permission) |

She also uses Internet (her brain if you use an API key, Edge/Fish voices, downloading models and
updates) and can list the apps you have installed so "open X" works with any of them. Nothing is sent
anywhere else: with Capri Desktop everything stays on your local network, encrypted.

Things she **can't** do on a phone, by design: read your messages or notifications, see the phone's
screen, or act inside other apps. If you ask, she tells you so.

## iPhone

The code runs on iOS too, but Apple only lets apps be installed from the App Store, TestFlight, or
signed for your own device with an Apple developer account (USD 99/year; with a free account the app
expires after 7 days). There's no iPhone download yet. On iOS, timers, alarms and Floating Capri
aren't available (Apple doesn't allow them), and apps are opened through their links.

## What she does

**On the phone**
- Chat by text or voice, in **10 languages** (English, Spanish, Portuguese, French, German, Italian,
  Japanese, Korean, Russian, Chinese). She answers in the language you speak to her.
- Open any installed app, play music (Spotify, YouTube, YouTube Music), timers and alarms, web search,
  directions and calls.
- **Floating Capri** (Android): when you leave the app she stays on screen with her desktop
  animations, walks around, naps and comments on the app you open ("Playing Clash Royale? I'm watching
  you"). Tap her to come back, drag her onto the X to close her.

**With Capri Desktop** (*Settings > Phone* on the PC, then scan the QR)
- **One Capri, in one place:** she lives on the phone or on the PC, never both. With the app open she's
  on the phone; *"go to my PC"* moves her there (the phone becomes a remote) and *"come back"* brings
  her back. On the PC, *"go to my phone"* sends her over.
- **Tasks on the PC:** *"open Discord on my PC"*: she glitches over, says why she came, does it with
  all her desktop powers and comes back to tell you.
- **Any of her PC commands:** League (*"find a match"*, *"pick Ahri"*, *"ban Yasuo"*, auto accept),
  Minecraft, Fortnite, apps, memory, macros... go straight to Capri Desktop without her moving.
- **Your screen:** *"send me a screenshot of my PC"*, or *"show me my PC"* to watch it live.
- **Files:** *"send me the file called notes.pdf"*: found by name in your PC's folders and sent to the
  phone (up to 15 MB).
- **Power:** *"shut down my PC"* or *"restart my PC"* (30 seconds to say *"cancel the shutdown"*),
  sleep and lock.
- **Her real voice:** with the PC on she speaks with Capri Desktop's voice (Fish Audio, ElevenLabs,
  Edge...); with it off, with the one in *Settings > Voice* (its Fish Audio key and voice are copied
  there when you pair).

*Settings > Help* lists everything with a **Try** button. *Settings > Supporters* thanks everyone who
supported Capri.

## Her voice

With Capri Desktop on, she speaks with its voice. Without it (or without a PC at all), *Settings >
Voice* picks the one she uses on the phone:

- **Fish Audio:** her real voice. Paste your key from [fish.audio](https://fish.audio/app/api-keys/);
  the voice ID is optional (empty = Capri's voice, or the end of any `fish.audio/m/<ID>` link).
  When you pair with Capri Desktop and it uses Fish Audio, its key and voice are copied here; a key
  you typed yourself is never overwritten.
- **Edge (free):** a good free voice for each language, no key.

*Test* plays a line with what's in the form before you save it. The key is kept in the phone's secure
storage.

## When something fails

*Settings > Logs* shows everything the app did and every error, newest at the bottom, kept across
restarts. **Share** sends it as text with the app version, the phone and the brain in use, so you can
paste it in an issue. Keys and tokens are hidden before anything is written there.

## Her brain

- **Your PC's:** she thinks with Capri Desktop's brain, whatever it uses.
- **On the phone, offline:** a small model downloaded once (Gemma 3 1B by default, Gemma 3 270M or 4B,
  Qwen 2.5 1.5B, or any `.gguf` link). Used automatically when the PC is off. *Test* checks the model in use. The
  smallest ones are fast but simple; Gemma 3 4B talks the most like her.
- **API key:** any OpenAI-compatible API (OpenAI, Anthropic, Gemini, OpenRouter, Groq, Mistral,
  DeepSeek, xAI, Together, or your own Ollama on the LAN).

Commands like the ones above work even with no brain at all.

## Capri Link (how the phone and the PC talk)

A WebSocket on the local network (`ws://<pc>:47615/capri-link`). After a `hello` exchange of X25519
keys every message is sealed with NaCl `box`, so nobody else on the Wi-Fi can read or forge them.
Pairing uses the QR Capri Desktop shows (the PC's key plus a one-time 6-digit code valid for 5
minutes) or the address and code typed by hand. Capri Desktop's link is off until you turn it on.
The protocol is `src/link/protocol.ts` (the same file is in Capri Desktop).

## Development

```bash
npm install                    # from PowerShell on Windows (llama.rn unpacks its libraries with tar)
npx expo start --dev-client    # dev server, opened from a development build (QR or LAN list)
npx expo run:android           # build and install on a connected phone
npx tsc --noEmit               # typecheck
```

`android/` and `ios/` are generated by `npx expo prebuild` and not tracked: native changes go through
the config plugins in `plugins/` and the local module in `modules/capri-apps` (installed apps, timers,
alarms, play-from-search, Floating Capri). Release builds are signed with the key given by
`CAPRI_KEYSTORE_PROPERTIES` (see `plugins/with-release-signing.js`).

## License

MIT
