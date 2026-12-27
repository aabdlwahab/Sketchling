# Sketchling drawing library

Open [the offline player](../docs/Sketchling-Drawing-Library.html) in a browser or choose **Explore drawings** in the Mac app. Each example uses the same player. Choose **Edit request** in the app to change a composition or paste a request from another program. **Create lesson** runs the compiler locally and saves a separate lesson.

All eleven examples include English recordings and word timings. Try [Room](../docs/Sketchling-Drawing-Library.html#objects) to see how objects fit together, [Tank](../docs/Sketchling-Drawing-Library.html#tank) for a mechanism built from parts, or [Cache](../docs/Sketchling-Drawing-Library.html#cache) to watch Inky draw a map. Open **Asset library** under either example, select a thumbnail and copy its item JSON into **Edit request** in the Mac app.

The Mac app offers Board and Chapters. In Board mode, Codex and Qwen can author `board@1` requests and use the same object IDs as the offline player. Generating a lesson or asking a follow-up sends the relevant context to the chosen teacher. Bundled examples, catalog lookup, playback and editing work offline. A new request has a local timeline until narration is attached.

## Compile a request

From the Sketchling directory, build the app and send one JSON object per line to the engine.

```sh
./build.sh
echo '{"composition":"square-copies@1","side":{"value":2,"unit":"m"},"scale":2,"show":["square","equation","plot","table"],"effects":[{"event":"grow","when":"during","sound":"pencil"},{"event":"tiles","sound":"tap"}]}' | Sketchling.app/Contents/MacOS/sketchling-engine drawing
```

The engine returns `{"ok":true,"unit":…}` or a diagnostic. Requests are limited to 64 KiB. In Rust, use `sketchling_engine::drawing::compile`. The [fixtures](examples/) contain the request under `request` and a recording-specific schedule under `track`.

| Composition | Accepted content |
| --- | --- |
| [board@1](examples/objects.json) | A question, answer, named objects or numbers, views and timed steps. Use pictures, maps, plots, bars, formulas, tables and source quotes in one lesson. [Pump](examples/pump.json) connects a number to a moving part. |
| [square-copies@1](examples/area.json) | A side in mm, cm, m, km, in or ft, an integer scale from 2 through 6 and a list of views. Use `"cues":[]` for a still, or omit it to enable all applicable changes. |
| [session-lookup@1](examples/session.json) | A sample session ID and a quoted source. Sign-out removes the server record. The next request fails. |
| [hiding-places@1](examples/hiding.json) | A whole-number sofa percentage and an observed location of `sofa` or `table`. An impossible observation is rejected. |
| [source-answer@1](examples/answer.json) | A direct answer and a source with a page number, text and exact quote. The compiler checks that the quote occurs in the supplied text. It does not assess the truth of the answer. |

## Compose a picture

Paste this entire request into **Edit request** to make a new lesson.

```json
{
  "composition": "board@1",
  "title": "Where is the cat?",
  "answer": "The cat is asleep under the table.",
  "views": [{
    "kind": "picture", "id": "room", "idea": "A cat sleeping under a table",
    "items": [
      {"id":"desk","asset":"table","label":"Table","at":"floor","drive":""},
      {"id":"pet","asset":"cat.curled","label":"Cat","at":"desk.under","drive":""}
    ]
  }],
  "steps": [
    {"say":"Find the table.","do":[{"on":"table","op":"show","what":"desk"}]},
    {"say":"Look underneath for the cat.","do":[{"on":"underneath","op":"show","what":"pet"},{"on":"cat","op":"focus","what":"pet"}]}
  ]
}
```

For a model adapter, request `sketchling-engine board-form quick pictures` and set `pictures: true` in the `board` compiler context. The [teacher instructions](../UI/board-teacher.md) cover grounding and spoken cues. `things` and `links` describe maps. Leave both empty for an illustrated scene.

- Use one picture with up to six instances. Give every instance a unique ID. Repeat an asset ID to reuse the same geometry. Timed `show`, `remove`, `focus` and `mark` actions target an instance ID.
- Put up to three independent objects at `floor`, ordered from left to right. An attachment uses a previously declared instance ID and one of its available slots. A table has `top` and `under`, a sofa has `seat`, a cart has `bed` and a crate has `top`. Each slot holds one object. The player reserves room for hidden objects and fits nested groups as a unit.
- The [catalog](assets/catalog.json) holds 269 objects. 15 were drawn for Sketchling and 254 come from Twemoji, credited in the [notice](assets/NOTICE.txt). The model schema lists the exact IDs. Local lookup also accepts aliases.
- For the pump, point `drive` at an input number. The input range maps to the rod's allowed travel. A `set` cue or the slider moves the handle, rod and piston together. This shows the mechanism only. It does not calculate pressure.
- To add a bundled asset, include a geometry-only SVG and a matching manifest entry. `viewBox` defines its local bounds, `contact` locates its support point and each anchor is `[centerX, baseY, clearWidth, clearHeight]` in the same units. Include a version, pose, aliases and source. A movable group carries `data-joint` matching a declared axis and travel limits. Rebuild both outputs after changing the catalog.

### Optional Qwen illustrations

For one missing object, use `"asset":"custom"` and describe it in the label. Retain a useful bundled object or another view so the lesson works offline. If the label matches a catalog alias, Sketchling uses that asset. Otherwise the Mac app shows the description and **Draw with Qwen**. Only that description and fixed drawing instructions go to the configured Qwen server for this action. Check the preview, then choose **Use in lesson**, **Redraw with Qwen** or **Discard**.

The player rebuilds allowlisted SVG geometry, checks its size and bounds, and fits it to the slot. These checks cannot judge whether an object looks correct. Approved artwork stays in the document, keyed by the exact description and version. It is checked again on reopen. Exported SVG stills include the accepted geometry. The offline HTML has no illustrator connection.

## Build a mechanism

An `assembly` view connects 2 to 12 parts to one input number. A teacher can describe a new machine with these fields. It needs no new rendering code.

| Field | Values |
| --- | --- |
| `shape` | bar, block, disc, gear, wheel, pulley, weight, tank, pipe, triangle, line |
| `joint` | fixed, slideX, slideY, rotate, mesh, left, right, fill, flow, split, scale, trace, and the hinges `hingeRightSwingUp`, `hingeRightSwingDown`, `hingeLeftSwingUp`, `hingeLeftSwingDown`, `hingeBottomSwingLeft`, `hingeBottomSwingRight`, `hingeTopSwingLeft`, `hingeTopSwingRight` |
| `parent` | An earlier part, or `""` for a part that stands alone |

Positions are measured from the middle of the parent. A hinge joint names the end that is held and the way the other end swings. The engine places the hinge and works out the direction. The [teacher instructions](../UI/board-teacher.md) give the rules and [gears](examples/gears.json), [pulley](examples/pulley.json), [lever](examples/lever.json) and [tank](examples/tank.json) are complete requests. The engine corrects a marker that misses its bar, an arm written lying down, an arm measured from its axle, and an arm that would spin around its middle although it is held at its end. Every correction is listed in the view's `adjustments`.

## Let Inky draw

Use `{"op":"draw","what":"server","on":"server"}` to have Inky sketch one card, arrow, picture object or part while the words are spoken. `strokes.js` follows the real outline of any trusted shape, so a new asset can be drawn without extra work. Use `show` for a whole view.

## Check a lesson

`check.js` plays a compiled lesson with the shipped renderer and returns sentences that a teacher can act on, such as an object that is pointed at before it appears, a change that moves nothing, a gap, an overlap or cut text. An empty list means the lesson is clear.

- The Mac app runs it before showing a Board lesson. Codex or Qwen gets one round to fix what it lists. A lesson with correct facts is never lost to this step.
- **Edit request** shows the first problem as a notice.
- From a terminal: `Sketchling.app/Contents/MacOS/Sketchling --check-drawing < unit.json`.

- It also reports a part that comes off, or slides right off, the part it belongs to while the machine moves.

`Engine/src/board.rs` checks the words before that:

- Slips with one sensible meaning are corrected by the engine (`Engine/src/board/tidy.rs`), not sent back.
- Text that is too long is sent back to be shortened. The form given to Qwen allows half as much again as the real limit, so a sentence that was cut always counts as too long and is never shown.
- A number has to be in the document, on the board, or a difference between two of those. A sentence that names a result may not give a different amount for it.
- After the last try, amounts that are still unexplained are listed in `unchecked`, and the app shows them under the answer.
- The app records every round in `sentBack`, with the reasons.

The check finds geometry, timing and number problems. It cannot tell whether a drawing is a good explanation.

### Check it against the document

Before a Board lesson is shown, the teacher reads each claim again next to the original document. This covers topics, short lessons and follow-ups, with Codex and Qwen. Chapters are not covered.

1. `Engine/src/board/facts.rs` splits the compiled board into claims: every spoken sentence, every sentence of the answer, table rows, labels and calculated numbers. It finds passages of the whole document for them, not only the part the teacher was given.
2. The teacher judges the claims with `UI/fact-check.md`. A verdict needs a quote, and the engine looks the quote up in the document. A doubted claim gets a closer look, part by part. So does a claim that passed while the teacher noted an objection to it. Before a part counts as wrong, one more question asks whether the quote really rules it out.
3. The teacher words wrong and unconfirmed sentences again. New words are read next to the document too, and only better ones are kept. The new board then goes through all the checks above.
4. What is still wrong after two rounds comes off the board.

- A passage that was not found means "not confirmed", never "wrong". Comparisons, general knowledge and made-up examples are left alone, and the opening topic is only checked for contradictions.
- Table rows, labels and numbers are only reported when the document contradicts them.
- The result is saved in `unit.facts`. The app shows unconfirmed parts under the answer. Lessons without it open as before.
- If the teacher does not answer, or after 90 seconds, the lesson plays as it is and the app says that it was not checked.
- `SKETCHLING_FACTS=off` turns the check off, to compare.

It is the same teacher reading more carefully, so it can still miss a mistake. `source local.env; node Tests/evaluate-facts.cjs --live 3` counts what it catches and what it flags by mistake in three invented documents. Run it after changing the instructions.

## Compare the teachers

```sh
SKETCHLING_EVAL_DIR=/tmp/lessons SKETCHLING_EVAL_RUNS=3 node Tests/evaluate-boards.cjs --live qwen codex
node Tests/evaluation-report.cjs /tmp/lessons docs/Sketchling-evaluation.html
```

Thirteen short documents each have a factual test, so a pretty but wrong lesson fails. Arabic runs with Codex only. This uses the configured accounts and servers. The [latest report](../docs/Sketchling-evaluation.html) shows the drawings side by side.

## Record an example

`python3 Drawing/record.py tank` narrates a bundled example again with a Mac voice and writes its word timings. It needs ffmpeg.

## Use the player

- `drawing.js` prepares a compiled unit. A recording supplies millisecond word starts and cue bindings. Use an occurrence such as `four.2` to distinguish repeated tokens. A new recording needs its own timings.
- `stateAt(plan, ms, overrides, reducedMotion)` reconstructs the frame from the original values. For the square, `{s: 3}` gives an area of 9. Dropping the override restores the lesson at the same position.
- `map.js` places cards, arrows and labels. `assembly.js` moves connected parts. `text.js` wraps and shrinks text to fit.
- `views.js` renders the SVG and maps each selectable region to its subject, value and cue. `snapshot(frame)` returns a standalone SVG still. The illustration uses bundled artwork. Requests cannot supply SVG, code or audio URLs.
- `player.js` reads the recording position and updates the caption, frame and effects from that clock. Scrubbing does not replay missed sounds. The host provides the example data, sound bank and optional handlers for saving and selection.
- `UI/drawing-host.js` connects this player to the Mac library and conversation. Saved examples refer to the bundled recording by ID. Keep existing example IDs and their recordings compatible when revising the bundle.

## Build and check

Use the project Rust toolchain, Xcode command-line tools, Python 3 and a recent Node.js. The Mac build compiles the example requests and bundles the player. Rebuild the independent HTML export explicitly.

```sh
./build.sh
python3 Drawing/build.py Sketchling.app/Contents/MacOS/sketchling-engine --html docs/Sketchling-Drawing-Library.html
cargo test --offline --manifest-path Engine/Cargo.toml
node --test Tests/*.test.cjs
bash Tests/test.sh drawing-window
bash Tests/test.sh assets-window
node Tests/library-page.mjs
```

The window tests use a temporary library. The asset test uses a simulated illustrator response and exercises the real preview, approval and cache paths. To run the Node tests with a different engine, set `SKETCHLING_ENGINE` to the compiled executable. [The implementation plan](../docs/sketchling-svg-framework-plan.md) covers additional drawing families.
