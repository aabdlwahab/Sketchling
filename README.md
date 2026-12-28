<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme/logo-dark.svg">
  <img src="docs/readme/logo.svg" alt="Inky, a small drop of ink, runs in with a pencil and the letters of Sketchling jump up behind it" width="600">
</picture>

**Give Inky something hard to read. It draws the idea on a board and talks you through it, one sentence at a time.**

Paste text or add a file, on a Mac, Windows or Linux. Stop whenever you like: ask a question, turn the drawing around, or move a number and see what changes.

<img src="docs/readme/lesson.webp" alt="A lesson in Sketchling: two blocks of rock slide back until their red layers line up, while Inky explains. Then a mouse turns the blocks around." width="100%">

## Highlight it, and Inky explains it

You don't have to open Sketchling first. Highlight a sentence in any app and press the shortcut. The words come first, then the drawing.

<img src="docs/readme/anywhere.webp" alt="A sentence about DNS is highlighted on a web page. After the shortcut, a small panel explains it and draws how a browser, a DNS server and a web server talk to each other." width="100%">

<sub>A real answer from Qwen 4, played faster than it came.</sub>

| | Mac | Windows | Linux |
| --- | --- | --- | --- |
| Explain the highlight | <kbd>⌃</kbd> <kbd>⌥</kbd> <kbd>E</kbd> | <kbd>Win</kbd> <kbd>Alt</kbd> <kbd>E</kbd> | <kbd>Ctrl</kbd> <kbd>Alt</kbd> <kbd>E</kbd> |
| Snip a part of the screen | <kbd>⌃</kbd> <kbd>⌥</kbd> <kbd>S</kbd> | <kbd>Win</kbd> <kbd>Alt</kbd> <kbd>S</kbd> | <kbd>Ctrl</kbd> <kbd>Alt</kbd> <kbd>S</kbd> |

<details>
<summary>More about snips, permissions and what is sent</summary>

<br>

To snip a whole window, click it instead of drawing a box. On a Mac, Inky also reads the page or file that the highlight or snip is part of. On Windows and Linux it gets only the highlighted words or the picture.

Click the panel to open the full lesson. Closing the window leaves Inky in the menu bar or the tray.

- On a Mac, macOS asks you the first time to allow Sketchling under Accessibility, and for snips under Screen & System Audio Recording. Inky reads and looks only when you press a shortcut, and never records sound. While you write a question about a snip, Inky already reads on this computer, but sends nothing before you press Enter. macOS asks again now and then whether snips are still allowed.
- The page, and the picture you snipped, go to the teacher you picked, and the panel says which. Nothing is saved until you open it in the app.
- When the page or file could not be read, the panel says what Inky did read: the window's words, or only your highlight or snip.

macOS ties these permissions to the app's signature. For the first Mac app, run `./make-certificate.sh` once and later builds keep them.

</details>

<details>
<summary>When Inky does not know what is in a picture</summary>

<br>

Inky then asks whether to look for it on the web. You can also ask for a search yourself. Inky says what the picture is and shows the pages it is on.

- It needs your own [Google Cloud Vision](https://cloud.google.com/vision/docs/detecting-web) key. Paste it under **Online references**. It is kept encrypted on this computer.
- Inky asks before every search. Only a small copy of the picture goes to Google, never the page, its name or your question.
- Google's first 1,000 searches a month are free. Inky counts the ones it makes on this computer, and after 1,000 it shows the price before you agree to more.
- Draw the box right along the picture's edges. A box that cuts into a lesser known picture often finds nothing.

</details>

## Snip it, and ask

You can't highlight a diagram or a formula. Draw a box around it and type your question, or just press Enter. When the answer raises the next question, ask that in the panel.

<img src="docs/readme/snip-attention.webp" alt="A box is drawn around an attention diagram in a paper, and the question is what happens there to the words 'the cat sat'. Inky answers and draws the steps. Asked how much each word looks at the others, it builds the weights up as blocks." width="100%">

It works on the part you'd rather skip, too. This is a loss from a real paper. On a Mac, Inky reads all 54 pages of the file. It says what the loss is for, and then draws what a small and a big β do to it.

<img src="docs/readme/snip-paper.webp" alt="A box is drawn around a formula in a PDF, and the question is what this loss does, in plain words. Inky explains it with a drawing. Asked for the exit chances in four steps, it shows bars: most of it on the last step with a small β, the same for every step with a big β." width="100%">

<sub>Real answers from Qwen 4, played faster than they came. The first paper is made up. The second is [Scaling Latent Reasoning via Looped Language Models](https://arxiv.org/abs/2510.25741) by Rui-Jie Zhu et al., shown under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), and so is this clip of it.</sub>

## The drawings are worked out, not guessed

<p>
<img src="docs/readme/cube.webp" alt="A cut through a cube turns from a triangle into a hexagon" width="49%">
<img src="docs/readme/crank.webp" alt="A turning crank pushes a piston up and down" width="49%">
<img src="docs/readme/convolution.webp" alt="A small filter moves over a grid of numbers and fills in the result" width="49%">
<img src="docs/readme/route.webp" alt="The shortest way through four places is found step by step" width="49%">
</p>

For a board, the language model doesn't draw. It names the things in the lesson and says what happens to them. The engine draws them, checks the numbers, and sends back whatever is wrong. So the filter above really multiplies those numbers, and the piston is always where the crank puts it.

Before a board plays, the teacher reads every claim again next to your document. It rewrites what is wrong, and Inky tells you what it could not find there.

All four are in the app under **Explore 3D**. The [drawing guide](Drawing/README.md) shows how to make your own.

<img src="docs/readme/arabic.webp" alt="A lesson in Egyptian Arabic about how a refrigerator keeps food cold" width="353" align="right">

## In your language, بالمصري كمان

Lessons come in 15 languages and dialects. Five of them are Arabic, from Egyptian to Moroccan. This one asks how a refrigerator keeps food cold.

- **Pick how deep it goes.** Quick, Detailed or Deep dive.
- **Bring something long.** Inky reads it in sections, plans the topics and opens each with one simple animated idea.
- **One drawing, or several.** **Board** answers a question with one drawing that keeps changing. **Chapters** gives it a set of scenes.
- **Quiet, if you like.** **Effects** beside the playback controls turns the drawing sounds up, down or off, and Inky moves less when your system asks for less motion.

Your lessons stay on your computer.

<br clear="all">

## Pick a teacher

Inky thinks with a model you already have. The app opens with a sign-in, and the document goes to the teacher you pick. In the settings you can add more accounts of Claude and Codex, and switch between them.

| Teacher | What it uses |
| --- | --- |
| Codex | The ChatGPT app on a Mac or the Codex CLI, signed in with your own account |
| Claude | [Claude Code](https://code.claude.com/docs/en/setup) on this computer, signed in with your own account. Lessons count toward your Claude plan's limits |
| Your own model | Ollama, LM Studio or another server, at the address you type. How good the lessons are depends on the model |
| Qwen 4 | Your own server, at the address in `local.env`. English only for now |

Tilly reads aloud. She comes with the app and speaks on your computer, without a network. You can also choose the Codex voice, or [ElevenLabs](https://elevenlabs.io) with your own key (kept encrypted on this computer). Tilly and ElevenLabs speak only English for now, so lessons in other languages are read by the Codex voice when you use Codex.

The first Mac app in `Sources` has no sign-in page and no Tilly inside. It uses the voice program in `~/.local/share/phonon`.

Sketchling runs your Claude Code as it is, without tools, in an empty folder, and never sees your sign-in. It never switches to Claude by itself. Looking things up online is off until you turn it on.

## Get it running

There is no download yet, so you build it. You need Node.js 22.13 or later, Rust with the target `wasm32-unknown-unknown`, and Python 3. On a Mac you also need the Xcode command-line tools.

```sh
cp local.env.example local.env            # optional, holds your Qwen 4 server address
cd Desktop
npm install
npm start
```

[Desktop](Desktop/README.md) explains how to make the packages, and what differs between the systems.

<details>
<summary>The first Mac app</summary>

<br>

**Desktop** runs on all three systems. The first app, in **Sources**, has the same pages, engine and lessons, and runs only on a Mac. You need macOS 14 or later, the Xcode command-line tools, Rust and Python 3.

```sh
cargo fetch --manifest-path Engine/Cargo.toml   # once, the build itself is offline
./build.sh
open Sketchling.app
```

</details>

<details>
<summary>Where things are</summary>

<br>

| Folder | Contents |
| --- | --- |
| [Drawing](Drawing/README.md) | The drawing library: artwork, renderer, player, sounds and examples |
| Engine | The Rust engine that compiles and checks boards and chapters |
| [Desktop](Desktop/README.md) | The app for Mac, Windows and Linux |
| Voice | Tilly, the voice that comes with the app |
| Sources | The first Mac app, and the readers that Desktop uses on a Mac: window, storage, teachers, voices, imports and lookup |
| UI | The page inside the window, and the instructions each teacher gets |
| Identity | Inky, the icons and the characters that were considered |
| Tests | Node tests, tests that run inside a hidden app window, and teacher comparisons |
| [docs](docs/sketchling-svg-framework-plan.md) | The plan, the engineering reference, the evaluation and offline demos |

</details>

<details>
<summary>Tests</summary>

<br>

```sh
cargo test --offline --manifest-path Engine/Cargo.toml
node --test Tests/*.test.cjs
for name in drawing assets reading walkthrough lookup snip facts; do bash Tests/test.sh $name-window; done
```

`bash Tests/desktop.sh` runs the window tests in the app from **Desktop**.

`bash Tests/highlight.sh` reads highlights from a web page, a text file and a PDF. `bash Tests/panel.sh <page.html> "<words>"` runs the real panel; both need an unlocked screen and a terminal that is allowed under Accessibility. The words must be inside an element with `data-pick`. For a run with a fixed teacher, use `bash Tests/panel.sh Tests/fixtures/tides.html "A second bulge forms on the far side" panel-open-window`.

`bash Tests/snip-words.sh` checks the snipping sheet and how words are found again, without any permission. `bash Tests/snip.sh` checks what is read around a snip, and `bash Tests/snip-drag.sh` does the whole way with a real picture of the screen. Those two need the permissions and an unlocked screen.

`bash Tests/picture.sh` checks picture search against a stand-in for Google that fails when anything but the small picture is sent. It needs no key and no network.

`bash Tests/claude.sh` checks the Claude teacher with a stand-in for Claude Code. It uses none of your plan. `bash Tests/start.sh` does the same for the start page, the accounts and your own models.

`board-window`, `panel-window`, `snip-drag` and `Tests/evaluate-boards.cjs` call the real teachers. The [drawing guide](Drawing/README.md#build-and-check) has the rest.

</details>

<sub>The object artwork from [Twemoji](https://github.com/jdecked/twemoji) is used under CC BY 4.0, see the [notice](Drawing/assets/NOTICE.txt). Font licences are in [fonts.txt](UI/fonts.txt).</sub>
