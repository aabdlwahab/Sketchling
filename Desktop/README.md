# Sketchling on Mac, Windows and Linux

An Electron app around the pages in [UI](../UI) and the lesson engine in [Engine](../Engine). The engine is compiled to WebAssembly once and runs the same way on every system. Electron brings the same browser everywhere, which matters for Codex narration and voice calls: they use WebRTC, and the web view that Linux itself offers does not have it.

## The start page

Until somebody teaches, the app opens with a sign-in. [start.js](../UI/start.js) is the page and the settings, [chase.js](../UI/chase.js) is what Inky does behind it, and [accounts.js](host/accounts.js) keeps the list.

- **Claude** opens Claude Code in a terminal, where you sign in to it. **Codex** opens your browser. Sketchling only asks these programs who is signed in, and never sees the sign-in.
- The first account of each is the one the program already uses. Every further one has a folder of its own under `Accounts`, next to the lessons. Removing it signs it out and deletes that folder. Removing the first one leaves the program signed in.
- **Your own model** needs the address of Ollama, LM Studio or a server that speaks like OpenAI's chat completions.

Tilly, the voice, comes with the app. [Voice](../Voice) is her program, in WebAssembly, and [voice.json](voice.json) lists the models it reads. The build fetches these 85 MB once, checks them and keeps them in `~/.cache/sketchling-voice-files`. [NOTICE.txt](../Voice/NOTICE.txt) says whose work they are.

## Run and package

```sh
npm install
npm start          # builds app/ and opens it
npm run pack       # an unpacked app for this system, in dist/
npm run dist       # packages for all three systems, for other people
```

`node build.mjs --pages` renews only the pages. `npm run dist` leaves the Qwen 4 address of `local.env` out, and the app then does not offer Qwen 4 until `SKETCHLING_QWEN_URL` is set.

| System | Packages |
| --- | --- |
| Mac, Apple and Intel processors | `.dmg` |
| Windows, x64 | `.exe` installer |
| Linux, x64 and arm64 | `.deb` and `.AppImage` |

To make the Windows package on a Mac or on Linux, add the Rust target `x86_64-pc-windows-gnu` and install mingw-w64. Without them the build warns you, and that package cannot read highlights.

The packages are not signed by a known developer. macOS and Windows warn before they open one that was downloaded.

## What differs between the systems

| | Mac | Windows | Linux |
| --- | --- | --- | --- |
| A highlight comes with | the page or file around it | only its words | only its words |
| A snip comes with | the page or file around it | only the picture | only the picture |
| A click while snipping takes | the window | the window | the whole screen |
| Helper program | `mac/Helper.swift` | `windows/src/main.rs` | none |
| Words in scans are read by | Apple's reader | Tesseract, English and Arabic | Tesseract, English and Arabic |
| Keys are encrypted with | the Keychain | the Windows sign-in | GNOME Keyring or KWallet |

- On Windows the helper presses Ctrl+Insert in the app you read, takes the words, and puts the clipboard back.
- On Linux the highlight is the primary selection. Some Wayland desktops do not let an app have shortcuts of its own. The tray menu does the same.
- On a Mac, lessons are in the same folder as those of the first Mac app, and its settings are taken over once. Keys have to be pasted again, and macOS asks again for its permissions.

## Test

```sh
node build.mjs
bash ../Tests/desktop.sh                 # every window test, four at a time
bash ../Tests/desktop.sh picture         # one of them
SKETCHLING_APP=/usr/bin/sketchling bash ../Tests/desktop.sh   # in an installed app
```

On every push, [GitHub](../.github/workflows/windows.yml) builds the Windows package, installs it on a real Windows computer and runs the window tests there. Then [windows.py](../Tests/windows.py) highlights and snips in Notepad with real keys and a real mouse. The teachers are stand-ins, so it needs no account and no key. The pictures it takes are kept with each run for two weeks. On your own Windows computer, `python Tests/windows.py <Sketchling.exe> <folder>` does the same and takes over the screen for about a minute.

`board-window` calls the real Qwen 4 and needs its address. `start` signs in to stand-ins and lets the real Tilly speak. It does not run on Windows. The other tests need no teacher, no network and no permission. `SKETCHLING_APP=$PWD/run.sh bash ../Tests/panel.sh` and `snip-drag.sh` use a real highlight and a real snip on a Mac, with an unlocked screen.
