# Sketchling

A Mac app that explains a document the way a patient teacher would. Paste text or add a file, and Inky talks you through it while drawing on a board that changes with every sentence. Ask a question at any point and the lesson carries on from there.

<img src="Identity/Inky/Sketchling-Inky.png" alt="Sketchling and Inky, its ink drop mascot" width="420">

- **Board** keeps one evolving drawing per question. **Chapters** gives each question its own set of scenes.
- Use **Effects** beside the playback controls to mute or adjust drawing sounds. Board and Chapters share the same setting, starting at 22%. Inky follows the Mac’s Reduce Motion setting.
- Long documents are read in sections, planned as a series of topics and opened with one simple animated idea.
- Lessons come in several languages and dialects, at three depths, and stay on this Mac.
- For a board, the language model only names objects and what changes. The engine draws them, checks the numbers and sends back what is wrong.

## Build

You need macOS 14 or later, the Xcode command-line tools, Rust and Python 3. Node.js is only needed for the tests.

```sh
cp local.env.example local.env            # optional, holds your Qwen 4 server address
cargo fetch --manifest-path Engine/Cargo.toml   # once, the build itself is offline
./build.sh
open Sketchling.app
```

## Explain anything you highlight or snip

Highlight text in any app and press **⌃⌥E**. Inky reads the whole page or file around it and explains the highlight in a small panel beside it: words first, then a drawing. For a chart, a picture or a piece of an app, press **⌃⌥S** and draw a box around it, or click a window to take all of it. Then press Enter for an explanation, or write a question first. Inky looks at the picture and reads the page or file it is part of.

Ask more in the panel, or click it to open the full lesson. Closing the window leaves Inky in the menu bar.

- The first time, macOS asks you to allow Sketchling under Accessibility, and for snips under Screen & System Audio Recording. Inky reads and looks only when you press a shortcut, and never records sound. While you write a question about a snip, Inky already reads on this Mac, but sends nothing before you press Enter. macOS asks again now and then whether snips are still allowed.
- The page, and the picture you snipped, go to the teacher you picked, and the panel says which. Nothing is saved until you open it in the app.
- When the page or file could not be read, the panel says what Inky did read: the window's words, or only your highlight or snip.

### Look for a picture on the web

When Inky does not know what a snipped photo, artwork or object is, it asks whether to look for it on the web. You can also ask for a search yourself. Inky then says what the picture is and shows the pages it is on.

- It needs your own [Google Cloud Vision](https://cloud.google.com/vision/docs/detecting-web) key. Paste it under **Online references**. It is kept in the Keychain.
- Inky asks before every search. Only a small copy of the picture goes to Google, never the page, its name or your question.
- Google's first 1,000 searches a month are free. Inky counts the ones it makes on this Mac, and after 1,000 it shows the price before you agree to more.
- Draw the box right along the picture's edges. A box that cuts into a lesser known picture often finds nothing.

macOS ties these permissions to the app's signature. Run `./make-certificate.sh` once and later builds keep it.

## Teachers and voices

| | What it uses |
| --- | --- |
| Codex | The ChatGPT Mac app or the Codex CLI, signed in with your own account |
| Claude | [Claude Code](https://code.claude.com/docs/en/setup) on this Mac, signed in with your own account. Lessons count toward your Claude plan's limits |
| Qwen 4 | Your own server, at the address in `local.env` |
| Voice | Codex voice, ElevenLabs with your own key (kept in the Keychain), or a local voice program in `~/.local/share/phonon` |

Sketchling runs your Claude Code as it is, without tools, in an empty folder, and never sees your sign-in. It never switches to Claude by itself.

The document goes to the teacher you pick. Looking things up online is off until you turn it on, and a picture is searched for only after you say yes.

## Where things are

| Folder | Contents |
| --- | --- |
| [Drawing](Drawing/README.md) | The drawing library: artwork, renderer, player, sounds and examples |
| Engine | The Rust engine that compiles and checks boards and chapters |
| Sources | The Mac app: window, storage, teachers, voices, imports and lookup |
| UI | The page inside the window, and the instructions each teacher gets |
| Identity | Inky, the icons and the characters that were considered |
| Tests | Node tests, tests that run inside a hidden app window, and teacher comparisons |
| [docs](docs/sketchling-svg-framework-plan.md) | The plan, the engineering reference, the evaluation and offline demos |

## Test

```sh
cargo test --offline --manifest-path Engine/Cargo.toml
node --test Tests/*.test.cjs
for name in drawing assets reading walkthrough lookup snip; do bash Tests/test.sh $name-window; done
```

`bash Tests/highlight.sh` reads highlights from a web page, a text file and a PDF. `bash Tests/panel.sh <page.html> "<words>"` runs the real panel; both need an unlocked screen and a terminal that is allowed under Accessibility. The words must be inside an element with `data-pick`. For a run with a fixed teacher, use `bash Tests/panel.sh Tests/fixtures/tides.html "A second bulge forms on the far side" panel-open-window`.

`bash Tests/snip-words.sh` checks the snipping sheet and how words are found again, without any permission. `bash Tests/snip.sh` checks what is read around a snip, and `bash Tests/snip-drag.sh` does the whole way with a real picture of the screen. Those two need the permissions and an unlocked screen.

`bash Tests/picture.sh` checks picture search against a stand-in for Google that fails when anything but the small picture is sent. It needs no key and no network.

`bash Tests/claude.sh` checks the Claude teacher with a stand-in for Claude Code. It uses none of your plan.

`board-window`, `panel-window`, `snip-drag` and `Tests/evaluate-boards.cjs` call the real teachers. The [drawing guide](Drawing/README.md#build-and-check) has the rest.

The object artwork from [Twemoji](https://github.com/jdecked/twemoji) is used under CC BY 4.0, see the [notice](Drawing/assets/NOTICE.txt). Font licences are in [fonts.txt](UI/fonts.txt).
