# Sketchling

A Mac app that explains a document the way a patient teacher would. Paste text or add a file, and Inky talks you through it while drawing on a board that changes with every sentence. Ask a question at any point and the lesson carries on from there.

<img src="Identity/Inky/Sketchling-Inky.png" alt="Sketchling and Inky, its ink drop mascot" width="420">

- **Board** keeps one evolving drawing per question. **Chapters** gives each question its own set of scenes.
- Long documents are read in sections, planned as a series of topics and opened with one simple animated idea.
- Lessons come in several languages and dialects, at three depths, and stay on this Mac.
- For a board, the language model only names objects and what changes. The engine draws them, checks the numbers and sends back what is wrong.
- Before a board plays, the teacher reads each claim again next to your document. It fixes what is wrong and marks what it cannot confirm.

## Build

You need macOS 14 or later, the Xcode command-line tools, Rust and Python 3. Node.js is only needed for the tests.

```sh
cp local.env.example local.env            # optional, holds your Qwen 4 server address
cargo fetch --manifest-path Engine/Cargo.toml   # once, the build itself is offline
./build.sh
open Sketchling.app
```

## Teachers and voices

| | What it uses |
| --- | --- |
| Codex | The ChatGPT Mac app or the Codex CLI, signed in with your own account |
| Qwen 4 | Your own server, at the address in `local.env` |
| Voice | Codex voice, ElevenLabs with your own key (kept in the Keychain), or a local voice program in `~/.local/share/phonon` |

The document goes to the teacher you pick. Looking things up online is off until you turn it on.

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
for name in drawing assets reading walkthrough lookup facts; do bash Tests/test.sh $name-window; done
```

`board-window` and `Tests/evaluate-boards.cjs` call the real teachers. The [drawing guide](Drawing/README.md#build-and-check) has the rest.

The object artwork from [Twemoji](https://github.com/jdecked/twemoji) is used under CC BY 4.0, see the [notice](Drawing/assets/NOTICE.txt). Font licences are in [fonts.txt](UI/fonts.txt).
