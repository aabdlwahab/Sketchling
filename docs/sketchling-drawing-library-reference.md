# Sketchling · Drawing library reference

Engineering companion to the [unified drawing library plan](./sketchling-svg-framework-plan.md) · 26 December 2026

The interfaces and release targets here are proposals. The [linked drawings](./sketchling-linked-visuals.html) and [cat recording](./sketchling-svg-timing.html) are existing standalone prototypes. Their formats are import examples. The production app still uses the chapter protocol described under [migration](#migration-from-the-existing-app).

[Interface](#library-interface) · [Record](#one-portable-drawing-record) · [Coverage](#what-can-be-shown) · [Renderers](#rendering-contract) · [Speech](#speech-and-replay) · [Sound effects](#sound-effects-for-animated-svg) · [Migration](#migration-from-the-existing-app) · [Tests](#release-tests) · [Illustration](#illustration-quality-and-a-timed-story)

## Library interface

Keep teaching policy outside the drawing library. A caller supplies a drawing request or a saved drawing. It can ask for a still, present a sequence of changes or connect user controls. No model service, microphone, login, chapter, window or network connection is required to draw.

```text
Caller                  Library                                         Output
teacher or author  →    validate and compile named objects and views  →  drawing.v1
drawing + resources →   prepare fonts, geometry and selection targets →  prepared drawing
script + recording →    align named cues to this recording            →  optional schedule
effects + events   →    bind approved sounds to the same schedule     →  optional effects track
drawing + position →    evaluate inputs, relationships and events     →  immutable state
prepared + state   →    lay out and render every visible view        →  frame + accessible text
frame + selection  →    resolve exact object and source               →  context for the host
```

| Proposed call | Contract |
|---|---|
| `capabilities()` | Return installed versioned renderers and compositions, supported operations, limits, inputs, outputs and fallbacks. The host exposes a small relevant subset to each teacher. |
| `compile(request, catalog)` | Resolve references and defaults, check types, units, constraints and resource budgets, then return a portable record or diagnostics with field paths. Compilation makes no provider calls. |
| `prepare(drawing, resources, viewport)` | Load only approved assets and fonts, measure labels, prepare geometry and record transforms. A resize may change layout while the semantic state stays fixed. |
| `align(script, marks, clips)` | Resolve cue IDs to times and reliability. Return a separate schedule bound to the exact script and audio revisions. |
| `stateAt(drawing, position, overrides)` | Return the same values and visible objects for the same inputs. Position is initial, a named cue with optional progress, or media time with a schedule. Overrides are permitted only for an exploration. |
| `render(prepared, state)` | Produce one frame with layers, anchors, pick regions, semantic IDs, accessible descriptions and the current state revision. |
| `pick(frame, pointOrId)` | Return the entity, instance, subpart, exact value, unit, source and revision. A stale frame cannot select an object in a different revision. |
| `snapshot(frame, format)` | Return a self-contained safe SVG for vector content, or a raster still for unsupported layers, together with equivalent text. A future video exporter samples the same frames at fixed media times. |

**Implementation boundary.** Start with a small Rust library behind the existing [engine CLI](../Engine/src/main.rs) for validation, composition expansion and compilation. Emit bounded data with a dependency order and typed operations. Keep the time evaluator and drawing modules in portable JavaScript shared by the WebView, offline fixture page and exporter. Supply the clock and viewport as arguments. Avoid a Swift round trip per frame. Use the same evaluator for preflight checks and playback. Add a native evaluator only when another host needs one and passes the same state fixtures.

Swift owns provider credentials, cancellation, approved resources and persistence. The host owns the current turn, script, audio and exploration history. The library never imports the host’s UI or invokes a provider. A standalone page can load the compiled JSON directly. Package the browser assets with the app and keep the test page independent of the Swift bridge.

### What any LLM needs to produce

For a known composition, offer a model a small set of typed choices. For example, a text-only model can fill this request. The adapter supplies validated IDs and defaults.

```json
{
  "composition": "square-copies@1",
  "side": {"value": 2, "unit": "m"},
  "scale": 2,
  "show": ["square"],
  "cues": ["grow", "tiles"]
}
```

The composition declares a positive length, an integer scale within its tile budget, optional views and named operations. It expands to the record below. The composition chooses an input range that includes the initial value and the requested endpoint. A scale of 1.5 calls for a general resize composition that can show fractional coverage. Never round it to a whole number of tiles. A model without structured output can select an enumerated composition and fill named slots in a constrained line format. Reject unknown fields or ambiguous units before drawing.

Tool calls and strict JSON use the same definitions. Richer models can compose supported primitives directly. A model that can supply SVG may provide artwork for one missing asset. The optional art route has no permission to change facts, layout constraints or cue timing. Give one focused correction for an invalid request, then fall back to a verified simpler representation or a direct answer. Record the reason.

## One portable drawing record

Use `drawing.v1` for every new drawing. It is independent of the host’s response format. Give stable IDs to objects, views, named subparts and cues. The example below shows the portable content before packaging resources. The host assigns the revision and pins the renderer and asset versions.

```json
{
  "version": "drawing.v1",
  "id": "area",
  "origin": "worked-example",
  "subject": [
    {"id": "base", "kind": "constant", "unit": "m", "value": 2},
    {"id": "s", "kind": "input", "unit": "m", "initial": 2, "range": [1, 4]},
    {"id": "A", "kind": "derived", "unit": "m²", "expr": ["pow", "s", 2]}
  ],
  "views": [
    {"id": "board", "kind": "geometry.square@1", "side": "s", "tileSide": "base"}
  ],
  "events": [
    {"id": "grow", "op": "tween", "target": "s", "to": 4, "easing": "linear"},
    {"id": "tiles", "op": "reveal", "target": "board.tiles"}
  ],
  "effects": [
    {"event": "grow", "when": "during", "sound": "pencil", "gain": 0.75},
    {"event": "tiles", "when": "start", "sound": "tap"}
  ],
  "alt": "A square doubles in width and height. Four original squares fit inside it."
}
```

Use the overall description for the completed still. During playback, expose only the facts already visible at that cue. The square renderer declares `board.tiles` as an initially hidden group. It exposes the edges, original outline and individual tile instances for selection. The compiler checks that the final side is an integer multiple of the original before revealing whole tiles. A two-by-two grid uses the same base length for both edges of every tile. A slider between valid tilings hides the tile overlay and updates the description. The formula and plot can bind to `s` and `A` later. A single still can omit events entirely.

A host that wants narration binds the named events to a script. The same drawing can have many such tracks. This example uses spoken text as the default caption.

```json
{
  "drawing": "area",
  "locale": "en-GB",
  "steps": [
    {"id": "change", "say": "Double each side from two metres to four."},
    {"id": "count", "say": "Four copies of the original square fit inside."}
  ],
  "bindings": [
    {"event": "grow", "from": ["change", "Double"], "until": ["change", "four"]},
    {"event": "tiles", "at": ["count", "Four copies"]}
  ]
}
```

**Expected states.** Before growth, `s = 2 m` and `A = 4 m²`. Halfway through the linear change, `s = 3 m` and `A = 9 m²`. At “four” the area is 16 m², with the dividing lines still hidden. At “Four copies” the lines appear. A backward seek to the first “four” removes them again. These are test assertions independent of the speaker’s pace.

For sourced material, attach a source ID, document revision, page or row, exact quote or range, units, assumptions and uncertainty as applicable. Verify quoted text against that revision. Mark computed values with their input references. Keep learner edits, invented examples and interpretations distinguishable from source facts. A source link establishes provenance. Domain checks cover only relationships the library knows how to verify.

**Check the words as well as the drawing.** For an asserted value, bind the relevant script span to a subject ID, event and unit. Format both the visible number and the spoken form from the evaluated value when possible. Check a model-supplied number against that value before synthesis. If a claim fails, repair the claim or omit it. A correct plot beside a wrong spoken number still fails.

## What can be shown

This is an extensible set of renderers. The rows describe planned coverage. See [migration](#migration-from-the-existing-app) for current support.

| Family | What the model describes | What Sketchling must handle |
|---|---|---|
| Free drawing, illustration and handwriting | People, objects, poses, layers, anatomy, callouts, stroke order | Reusable art, original Bézier paths, attachment points, consistent poses, masking and drawing progress |
| Text, documents and whiteboard notes | Quoted passages, lists, arguments, corrections, labels and annotations | Exact source ranges, shaped text, writing direction, reflow, emphasis and reading order |
| Equations, notation and derivations | Fractions, roots, sums, limits, integrals, matrices, systems, proof steps | Typeset expressions, addressable terms, assumptions, spoken math and checked transformations where supported |
| Geometry and vector diagrams | Constructions, constraints, angles, transformations, vectors, projections | Solve intersections and distances, preserve constraints during motion and identify degenerate cases |
| Function plots and calculus | Explicit, implicit, parametric, polar or piecewise relations, tangents, areas, vector fields, surfaces | Evaluate functions over domains, sample adaptively, break at gaps, render scales, units and uncertainty |
| Data visualization and statistics | Series, categories, distributions, intervals, comparisons and aggregation | Appropriate marks and encodings for bars, lines, scatter, histograms, boxes, heatmaps and more. Reconcile every mark with data. |
| Tables, ledgers and grids | Rows, columns, totals, references, matrix cells, transformations | Type and format values, preserve headers and units, compute totals and link cells to other views |
| Systems, networks and processes | Flows, trees, state machines, sequences, architecture, swimlanes and timelines | Route edges, preserve topology and event order, trace messages, handle cycles and parallel actions |
| Software and algorithms | Source spans, diffs, stacks, memory, arrays, graphs, recursion and traces | Preserve source exactly and replay supplied or trusted traces. No execution of arbitrary model or document code. |
| Scientific and engineering drawings | Circuit connections, force diagrams, optics, molecules, technical sections and mechanisms | Use domain notation, verified connectivity and declared physical models. Distinguish a schematic from a simulation. |
| Maps, scale drawings and spatial data | Coordinates, routes, regions, floor plans, dimensions and scale | Use the declared projection or scale, licensed local data, consistent distance units and anchored overlays |
| Motion, 3D and interactive simulations | Meshes, camera, depth, joints, events, parameters and initial conditions | Use a trusted solver or recorded states, depth-aware selection and checkpoints. Offer a projected 2D fallback. |
| Existing media and unfamiliar subjects | An image, PDF figure, recording, video frame, score or specialized notation | Preserve the source, attach annotations in source coordinates or time, and add a dedicated renderer when interpretation requires domain knowledge. |

### How the system grows beyond this list

1. **Choose the simplest representation that answers the question.** Start from the teaching action, such as comparing quantities, tracing a cause, deriving a result or explaining a part. Match it against installed capabilities. A formula can stand alone. A geometry proof may need a construction and synchronized lines of reasoning.
2. **Compose existing views.** Arrange views side by side, stack them, overlay annotations or carry a selected object into the next scene. A circuit, a current plot and Ohm's law can all share one resistance. A linked selection highlights the same object across views.
3. **Build custom drawings from safe primitives.** Combine paths, groups, text, anchors, fills, clipping, patterns, repeated shapes, constraints and transforms. Allow optional reviewed artwork for novel forms. A picture of a circuit can explain its layout. Numeric current requires a supported electrical model.
4. **Add a renderer when the semantics are new.** Ship trusted, versioned code with a capability description, input schema, domain checks, layout rules, accessibility description, export fallback and fixtures. The LLM can request a capability by name. It cannot install code.
5. **Keep a useful fallback.** For an unknown representation, use a faithful source image with highlights, an exact table, a static diagram or a verbal explanation. Label approximations and unsupported calculations. Never invent a curve, proof or measurement to fill the screen.

### Stories and diagrams

A drawing can have several inputs, several outputs or no numeric quantities at all. Use typed relations for nonnumeric state. Keep tracks in the host and connect them through cue IDs.

```text
subject   = named entities, quantities, expressions, data rows, passages or media
relations = dependsOn, connectsTo, contains, refersTo, constrainedBy or a registered relation
views     = renderer version + named bindings + layout and style hints
events    = trigger + preconditions + ordered, atomic changes + optional duration
tracks    = step IDs + narration + aligned audio, captions and camera or pointer cues
```

The [session example](../Tests/mistral/topics.json) also tests discrete state. Give the browser cookie and server record separate stable IDs. Both reference one session ID. The following record uses the same public format as the square. Its source key resolves to the cookie example’s first page in the host’s source manifest.

```json
{
  "version": "drawing.v1",
  "id": "session",
  "origin": "source",
  "sourceRef": "cookie.p1",
  "subject": [
    {"id": "cookie", "kind": "entity", "sessionId": "S", "present": true},
    {"id": "record", "kind": "entity", "sessionId": "S", "present": true},
    {"id": "lookup", "kind": "relation", "from": "cookie", "to": "record", "rule": "sessionLookup@1"}
  ],
  "views": [
    {"id": "route", "kind": "process.flow@1", "nodes": ["cookie", "record"], "edge": "lookup"}
  ],
  "events": [
    {"id": "logout", "op": "set", "target": "record.present", "value": false},
    {"id": "request", "op": "trace", "target": "lookup"}
  ],
  "alt": "The browser still sends the cookie. The deleted session record cannot authorize the request."
}
```

In this example, the record is unexpired before sign-out. The registered lookup succeeds only if the record is present and the identifiers match. A missing record yields the source’s 401 response. The event changes presence atomically. Keep the missing record’s location addressable so Inky can point to the failed lookup. Rewinding restores the record. A still can select the state after either event. The identity S is an example label.

For a request moving through a network, bind the same request ID to a packet icon, a sequence arrow and a row in a trace. On “cache hit,” change the request's state once. The sequence view omits the upstream call, the network view highlights the return route and the table records the response. A follow-up can branch at that event to show a miss. The graph handles identity and order without inventing a latency.

For a literature lesson, bind a line of the original passage, a speaker portrait and a place on a timeline to one excerpt ID. On the quoted phrase, highlight the exact words and show the relevant speaker. Mark an interpretation as commentary. The source words remain untouched.

## Importing the linked mathematics prototype

[Open the two linked lessons](./sketchling-linked-visuals.html). Both are self-contained design references. They use the same evaluator, timeline, equation formatting, plot and table. The left view changes from a geometric construction to an illustrated physical system. The project app does not load this format yet. These two authored fixtures use local macOS narration and word markers. The reference implements just the operations needed by the examples, including a small expression formatter. General symbolic algebra and typesetting remain planned.

Import this prototype’s `visual.v1` by turning its input and output into subject nodes, naming its views, and splitting cues into drawing events and script bindings. Its cue references resolve against named steps in a separate narration track. The record below is also embedded in the reference.

```json
{
  "version": "visual.v1",
  "id": "area",
  "input": {"id": "s", "unit": "m", "range": [1, 4], "initial": 2},
  "output": {"id": "A", "unit": "m²", "expr": ["pow", "s", 2]},
  "views": [
    {"kind": "geometry.square", "side": "s"},
    {"kind": "equation", "ref": "A"},
    {"kind": "plot", "x": "s", "y": "A", "domain": [0, 4], "range": [0, 16]},
    {"kind": "table", "columns": ["s", "A"], "samples": [1, 2, 3, 4]}
  ],
  "cues": [
    {"at": ["rule", "area"], "focus": "equation"},
    {"at": ["grow", "Double"], "until": ["grow", "four"], "set": {"s": 4}},
    {"at": ["tiles", "Four"], "focus": "geometry.square"},
    {"at": ["read", "graph"], "focus": "plot"}
  ]
}
```

The square has one mutable input. The control offers sides from 1 to 4 m, while the plot includes the origin to show the relationship down to its limiting value. The formula, chart, table and drawing calculate from the same expression. A table holds samples of the relationship. The highlight identifies the current sample, and a position between samples leaves those columns unselected. Changes to the input domain, constant values or units must refresh any dependent samples, axes and labels.

**Simulation time is a value controlled by the audio playhead.** In the second lesson, `h(t) = 20t − 5t²` models a vertical launch from ground level at 20 m/s, with downward acceleration of 10 m/s² and no drag. Physical time `t` runs from 0 to 4 seconds. Narration takes about 13 seconds. The cue track advances `t` to 2, holds at the peak to explain it, then advances to 4. The position, dot and formula all use `h(t)`. Playback speed changes the time spent watching, while the physical relationship stays fixed. End the flight at impact.

## Composition and rendering

### General rules for composition

- **Compute once per state.** Give each entity and quantity a stable ID. Store exact values and units separately from rounded labels. Use a checked expression tree with declared variables, functions and domains. Validate dependencies and reject accidental cycles. Feedback systems need an explicit solver with initial conditions, time step and limits. Seed randomness and retain observed outcomes for repeatable replay.
- **Separate change from emphasis.** A cue can set an input, apply a valid state transition, reveal a view or focus a target. Recompute dependent values before painting a frame. Group simultaneous changes into one update. Reject competing writes to one input unless ordered. Animate the independent variable and recompute the rest. Interpolating area linearly while a side doubles would be wrong between the endpoints.
- **Support several coordinate systems.** Each view maps domain coordinates to its local viewport and then to stage coordinates. Return the inverse transform for picking. Expose named anchors such as `equation.exponent`, `plot.point` or `pump.handle`. Recalculate connector endpoints, hit areas and label positions after layout, zoom and camera changes.
- **Respect the kind of change.** Trace a path, reflow a paragraph, substitute a subexpression, move a constrained joint or update a series according to its own rules. Link equivalent parts by identity. Cross-fade unrelated representations or show them together. Preserve data discontinuities and avoid implying a continuous transition between discrete states.
- **Use one accessible stage.** Provide an ordered textual description, source links, keyboard selection, data tables and accessible math. Support reduced motion and right-to-left text. Never require color alone to identify a value. On compact displays prioritize the current teaching target and keep related views one action away.

### Rendering contract

The public calls above delegate to the following internal renderer methods. A view receives the current evaluated state. It cannot advance time or change a fact.

```text
describe()                  → version, capabilities, schema, supported operations, limits
validate(spec, subject)      → errors, assumptions, supported verification level
measure(spec, viewport)      → minimum size, preferred bounds, layout constraints
prepare(spec, resources)     → immutable geometry, labels and selectable object IDs
frame(prepared, state, time) → drawing layers, anchors, hit regions and description
pick(point)                  → entity ID, subpart, data value and source reference
snapshot(state)              → safe still plus accessible fallback
```

All renderers receive the same immutable state revision. Prepare assets outside playback. Measure after fonts load, lay out the stage, then draw overlays using the final anchors. Renderers cannot start independent clocks, change lesson data, access remote services or own the conversation. Use SVG for most vector work, native text and MathML where appropriate, Canvas for large mark counts and a local 3D backend for depth. Keep a replayable scene and a portable snapshot for unsupported clients.

### Add a capability without changing the player

Register each renderer once with its versioned name, typed inputs, checks, available anchors, allowed operations, layout limits, text equivalent and fallback. Generate the model’s description and provider schemas from that entry. Include a minimal valid example, a rejected example, an expected still and selection assertions. Reusable compositions expand into these existing capabilities and require no new executable code.

For example, a first extension could be a **force diagram**. Bind a body, a contact point, two vector components in newtons and an explicit scale. Expose the arrow tip and both components for pointing. A force of (3, 4) N has magnitude 5 N. Check the scale and direction under zoom and the screen’s inverted vertical axis. A missing component must produce an incomplete-vector warning. Without the renderer, show a labeled still with a component table. Inferring motion would require a separate model with mass, initial conditions and all relevant forces.

### Correctness for equations, plots and data

**Mathematics.** Preserve the original notation and an expression tree when it can be parsed. Use a bundled, restricted math typesetter such as MathJax with SVG output and accessible MathML. Assign persistent IDs to subexpressions before typesetting so the narrator can highlight a denominator or move a term. Keep a separate localized spoken form. Represent a derivation as successive expressions with a named rule, affected terms and side conditions. Dividing by `x` requires `x ≠ 0` or a separate zero case. Distinguish an equivalent step, a one-way implication and an approximation. Typesetting is independent of verification. Show an unchecked step as such.

**Plots.** Separate measured samples from continuous functions. A function requires a domain, units and scale. Use a bounded numerical evaluator with adaptive sampling in screen space. Split invalid or unresolved intervals. For `1/x`, no path crosses zero. For a piecewise function, respect endpoint inclusion. Mark domain restrictions, logarithmic axes, aspect ratio, uncertainty and extrapolation. Attach tangents and shaded integrals to the function definition. Report a tolerance for numerical approximations.

**Data.** Retain source row IDs, units, filters, aggregation and missingness. A blank is distinct from zero. Only connect observations when interpolation is justified. Start comparison bars at zero, disclose transformed scales and retain stable domains when comparing states. Handle negative values, duplicate timestamps and empty series. For dense data, draw a reduced representation while selection and totals still use the original rows.

**Simulation.** Specify units, boundary conditions, assumptions, valid range and stopping events. Evaluate a closed form directly when possible. Otherwise run a trusted bounded solver and save checkpoints. Seeking reproduces the same state independent of frame rate. Where correctness is unknown, show a labeled conceptual animation.

## Speech and replay

Keep the recording separate from the drawing. Bind a cue to a script step, exact phrase and occurrence. The schedule comes from the selected recording. A phrase may point to an entire object or just a fraction bar, chart interval or source token. Captions, pointer and drawing share the resulting schedule.

| Input | What the app has now | Proposed handling |
|---|---|---|
| [ElevenLabs](../Sources/ElevenLabs.swift) | Character timing is condensed to word starts by Swift. | Keep the original character spans, start times and available ends, plus a mapping to the spoken script. |
| [Local voice](../Sources/LocalVoice.swift) | The English local service returns audio, MIME type and a list of word starts. [The shared reader](../UI/eleven.js) matches those starts to whitespace-delimited words. | Preserve supplied starts. Verify the tokenizer and coverage before assigning text ranges. A count mismatch must never shift every later cue. Request word spans when available. |
| [Live lesson voice](../UI/scene.js) | Audio and transcript events arrive asynchronously. Saved clips use step and word indices. | Anchor stable matches to audio already consumed. When playback time is uncertain, hold the last reliable state and resume at a confirmed boundary. Save the best verified schedule. |
| Audio with no usable marks | Precise phrase positions are unknown. | Try supported local forced alignment. Otherwise use separately recorded sentence or step boundaries. With only a clip boundary, step manually or show a safe static state. |
| Silent use | No recording is required. | Step by named cue, scrub manually or render a still. Keep estimated reading times out of recorded schedules. |

**Freeze the script.** Save display text, exact spoken text, pronunciation mapping and revision. A displayed `75%` might be spoken as “seventy-five percent.” Resolve phrases within one step. For repeats, require an occurrence number or an unambiguous range. Store half-open UTF-16 offsets for Swift and JavaScript. Convert Rust byte offsets explicitly at valid character boundaries. Preserve separators where steps share a clip. If timing is ambiguous, use a coarser known boundary.

**Normalize evidence.** Each mark carries `{clipId, stepId, start, end, startMs, endMs?, method, confidence}`. Text offsets are within the spoken step. Times are relative to the decoded clip. Check order, duration, coverage, locale and script revision. Merge duplicate marks at the same onset and source start using the longest verified span. Keep unknown ends explicit. A range event needs two reliable boundaries. A discrete factual change occurs at its cue, never early for visual effect.

**Use one playback clock.** Sample the recording’s media position on animation frames and on seek, pause, resume and clip changes. For streaming use consumed samples, excluding queued audio. Rate changes already affect media time. Reconstruct the state from a checkpoint at or before the requested position and evaluate all active changes there. Respect reduced motion by showing stable states at their corresponding cues.

```text
now     = clip.offsetMs + mediaPositionMs(clip)
state   = restoreAndApplyEventsThrough(now)
inputs  = evaluateActiveTracks(state, now)
values  = evaluateDependencies(inputs)
frames  = renderAllViews(values, state, now)
presentTogether(frames, matchingCaption, activeWord, pointer)
```

Compute clip offsets from actual decoded durations and any explicit pauses. Never sum guessed sentence lengths. Buffering holds the last good frame. A backward seek reconstructs the state directly, including objects that had disappeared. An interruption cancels future audio and animation work for that playback session. Save the last confirmed phrase and resume from there. Keep open-ended [voice chat](../UI/voice.js) independent of scripted playback.

## Sound effects for animated SVG

**Working prototype.** [The shared Web Audio module](../Drawing/effects.js) runs in [linked drawings](./sketchling-linked-visuals.html) and [the cat lesson](./sketchling-svg-timing.html). Both pages embed their sound assets. The Mac app’s current chapter schema and rich SVG generator do not yet emit these bindings.

The optional `effects` array in the [square record](#one-portable-drawing-record) belongs to the drawing. Attach a sound to an event ID once, even if the event updates several SVG groups and a graph. Keep audio out of the SVG markup. Thumbnails, screenshots, redraws, layout updates and static SVG exports stay silent.

| Field | Meaning |
|---|---|
| `event` | ID of an existing, timed drawing event. Resolve its start and optional stop in milliseconds on the current media timeline. |
| `sound` | Name from the host’s trusted sound bank. The demo bank contains [pencil](../Drawing/sounds/pencil.wav), [tap](../Drawing/sounds/tap.wav), [sweep](../Drawing/sounds/sweep.wav) and [landing](../Drawing/sounds/landing.wav). |
| `when` | `start` plays once at onset. `end` plays once on completion, e.g. the ball touching the ground. `during` follows a bounded motion using a loopable sample. Default is `start`. |
| `gain` | Optional linear multiplier from 0 to 1, default 1. The listener’s independent effects level applies after it. Speech remains on its own channel. |

Give the teacher available sound names, their meanings and the events it can use. Leave the array empty for silence. Restrict model output to these four fields. The prototype rejects unknown sounds, missing anchors, invalid levels, extra fields, repeated bindings to one event edge and unsupported loops. It accepts at most 64 bindings per drawing and two simultaneous voices. Diagnostics identify bad entries. Valid cues and the explanation can continue.

### Connect the player

The browser host provides a trusted bank keyed by sound ID. Each entry contains base64 audio bytes and a `loopable` flag. Resolve named event times from the actual drawing schedule after speech alignment, or from an authored animation timeline when there is no speech. One relationship binds the whole effect to the drawing. For the ball, use `{event: "down", when: "end", sound: "landing"}` so the impact follows the instant the ball reaches the ground.

```js
const fx = SketchlingEffects.create(bank, { volume: 0.55 })
const { issues } = fx.bind(media, eventTimes, drawing.effects)
// eventTimes.grow = { start: 5986, stop: 6824 } in the recorded square demo.
// eventTimes.tiles = { start: 7802 } for that same take.
playButton.onclick = () => {
  fx.unlock()    // Prepare Web Audio from a user gesture.
  media.play()
}
function presentFrame() {
  drawAt(media.currentTime * 1000)
  fx.advance()   // Called by the host's existing playback loop.
}
```

Use `fx.setMuted(true)` or `fx.setVolume(0.3)` independently of narration. `fx.preview("tap")` auditions a clip while paused. Rebind on a different recording or drawing revision. Call `fx.dispose()` when the player is destroyed. A silent animation host can supply a media-compatible clock, including pause and seek events. The demos use their existing narration elements.

- **Movement and impact.** A transient plays only on a forward crossing. Skipping or scrubbing past it produces no backlog. Rewinding before the event and playing through it sounds it again. During a stroke, resume the loop at the corresponding offset. A rate change retimes the remaining stroke. One-shot effects retain their natural speed.
- **Interruption.** Pause, waiting for audio, a seek, scene replacement and the end of playback stop active effects. Drop missed transients more than 100 ms late in real time. An unavailable sample or blocked audio context must leave the drawing and narration usable. In reduced motion mode the demos omit motion textures and move the landing cue to the shortened event.
- **Mix and accessibility.** Keep accents sparse. Use equal emphasis for equivalent events such as the two probability reveals. Do not convey an outcome through sound alone. Preserve the voice level and keep effects separately adjustable. A future export should render the same approved events into a separate audio track and mix at the selected level.
- **Offline assets.** The four Foley clips were generated with Sound, trimmed and leveled as mono WAVs. To extend the bank, review a new local clip, define its ID and loop behavior, update the [demo controls](../Drawing/effects-controls.html) and [bundle list](../Drawing/embed_effects.py), then run `python3 Sketchling/Drawing/embed_effects.py`. Never fetch a file from model-supplied markup. For production, pin asset versions in each saved lesson and let missing effects degrade to silence.

### Bring effects into the Mac app

Add optional bindings to the versioned response and expose the same catalog to each teacher. For the current Qwen SVG adapter, give narrated operations stable IDs and associate them with the player’s step timeline. Require an explicit end before permitting impact or duration cues. Avoid guessing from CSS transitions. In [the lesson player](../UI/scene.js), drive effects from replay or confirmed live events. Stop them on interruption, rewinds and document changes. Keep the effects bus out of microphone capture and saved narration to prevent doubled sounds on replay. Older lessons with no bindings stay quiet.

## Migration from the existing app

The [Rust lesson schema and validator](../Engine/src/lesson.rs) list 22 visual kinds. The [current player](../UI/scene.js) routes illustrations and diagrams separately. Simple typed follow-ups can already return plain text. The first turn and explicit visual actions take the drawing path. A submitted chapter currently needs three or four scenes, two different diagram kinds and an illustration. Ordinary new lessons also require at least six spoken steps per chapter and reserve three scenes per remaining chapter. These rules would reject a precise one-formula answer.

| Existing capability | Migration |
|---|---|
| `flow`, `sequence`, `swimlane`, `usecase`, `class`, `state`, `layers`, `tree`, `journey`, `timeline` | Wrap existing layouts as graph, process and time views. Preserve IDs, message order and routes. |
| `code`, `git`, `files`, `stack`, `data`, `steps`, `checklist`, `compare` | Preserve source fidelity and add selectable spans, records and state transitions. |
| `chart`, `plot` | Keep existing bars and ordered sample curves. Add separate typed series, function and table capabilities. The old limit of 24 points per curve remains a legacy input limit. |
| `canvas`, `illustration` and saved rich SVG | Adapt existing geometry, poses and the [Qwen sketch path](../UI/sketch.js) as drawing layers. Keep the existing player for legacy saves and normalize the cat reference below as an illustration-specific input. |

### Introduce a flexible response alongside legacy lessons

Keep the existing `show_steps` path for old clients. Select the new contract once at session start by capability. In a new session offer a separate `show_response` tool for Codex and an equivalent strict schema for Qwen. Both submit the same `response.v2` content to the engine. This response is a host envelope. Only the referenced drawings use the public library format.

- **Direct answer.** Require meaningful text, allow source references and optional narration, and create no drawing or fake scene. This is valid for the first turn and follow-ups. A saved direct answer must reopen with its source and playback, including when the document has never contained a drawing.
- **Illustrated answer.** Publish one complete, usable unit at a time with a stable ID, optional title, text or accessible description, drawing requests or references, and optional script bindings. The adapter compiles the requests to `drawing.v1`. A silent still is valid. Keep one board alive across units whenever it still explains the subject.
- **Long document.** An outline is optional. Its entries point to questions the learner may open. Generate the selected question first, or continue in order for an explicit full walkthrough. An unopened question has no scene, audio job or reserved illustration.
- **Streaming.** Submit the turn ID, sequence number, unit ID, base revision and completion flag. Return the original acknowledgement for an identical retry without appending anything. Reject conflicting duplicates, stale revisions or missing dependencies without changing accepted units. A final empty completion signal cannot create an empty answer. On cancellation keep the usable prefix and mark it incomplete.
- **Budgets.** Retain the current 64 KiB validation limit per submission for the first version. Bound decoded resources, expression work, path commands, visible marks and total session work separately. Derive working limits from legacy stress tests. Drop the chapter, variety and minimum-step quotas. Never reserve three scenes per remaining question. A resource limit can split delivery without forcing a new teaching point.

### Files that must change together

| Area | Required work |
|---|---|
| [Rust engine](../Engine/src/main.rs) and [lesson validation](../Engine/src/lesson.rs) | Add version dispatch before the chapter validator. Isolate the legacy depth ranges, scene counts, duplicate-scene checks and outline bookkeeping. Never pass an empty scene list into the legacy code. Expose the registry, schemas and diagnostics from a library target. |
| [Codex](../Sources/Codex.swift) and [teacher instructions](../UI/teacher.md) | Replace the first-turn drawing requirement and fixed retries for the new path. Ask for the missing field or unit only. Retrieve useful source context and honor an explicit drawing request. |
| [Qwen](../Sources/Qwen.swift), [prompt](../UI/qwen.md) and [form](../UI/qwen-form.json) | Remove the new path’s chapter loop assumptions, forced minimum depth and document digit count as a proxy for whether a plot is useful. Preserve strict field order. Export from the shared definitions and check the [current generator](../Tests/mistral/lesson.py) and [form builder](../Tests/mistral/form.py) for drift. |
| [Controller](../UI/lesson.js), [player](../UI/scene.js) and [sketch queue](../UI/sketch.js) | Support an answer without a scene, including loading, history, reopen and replay. Replace chapter-only loading text, label-only selection and teacher-specific art routing. Keep legacy replay isolated. |
| [Native bridge](../Sources/main.swift), [resources](../build.sh) and [storage](../Sources/Documents.swift) | Route illustration by explicit provider, package the library and assets, cancel individual jobs by revision, and commit packs atomically. Check that nested assets are included in the app bundle. |

The current [Sketchling vector definitions](../Engine/src/visuals.rs) and [Yonder vector definitions](https://github.com/aabdlwahab/yonder/blob/main/crates/yonder_visuals/src/yonder_visuals.rs) are identical copies. The lesson checks are also derived from [Yonder’s explainer](https://github.com/aabdlwahab/yonder/blob/main/crates/yonder_hub/src/explain.rs). Start in Sketchling. Share a versioned crate or package after both consumers pass the same fixtures. Keep Dispatch history, prompts and provider setup in their hosts.

**Rollout and rollback.** First run recorded fixtures through both paths. Enable new generation per session under a feature flag. Save the format with each turn. Disabling new generation must leave the reader for existing `response.v2` turns available. Never rewrite old saves on open. An unsupported drawing version opens its saved still and accessible explanation. Never send a new-format turn to the old chapter validator as a retry.

### Pointing and follow-ups

A click or keyboard selection captures `{turnId, drawingId, revision, viewId, entityId, instanceId, subpart, value, unit, sourceRef, cueId, mediaMs}` with irrelevant fields omitted. In a diagram, two instances may refer to the same object. Include both identities. A label and a screenshot alone lose that distinction.

1. Pause and bookmark the parent at the selected instant. A factual follow-up can answer against that selection without any drawing changes.
2. A temporary slider edit changes only declared inputs. Recompute dependent views and silence incompatible narration. Returning clears overrides and restores the bookmark.
3. A persistent change creates a child revision referencing the parent. Allow typed edits to inputs, views or supported relationships. Recheck constraints, derived values, captions and cues as one transaction. Reuse unaffected assets and clips.
4. Changing only a square’s width requires a rectangle with separate width and height. Start at the specified original state. Replace the shape constraint, the area expression and conflicting narration together. If validation fails, retain the parent and explain the limitation.

### Delivery and storage

- **Prepare only what is needed.** Validate the first complete unit and its narration before synthesis. Prepare its picture and voice concurrently. Start with the first short clip and a verified view. Use the existing two-request limit for each queue initially. Prefetch one unit ahead and suspend speculative work while paused. Split spoken text at phrase boundaries before the current local and ElevenLabs bridge limits of 4,000 and 5,000 characters, respectively. Never truncate the spoken answer.
- **Keep one revision visible.** Key jobs by document, turn, unit, revision and request ID. Drop stale callbacks before saving as well as before showing them. A late illustration may replace an equivalent verified view at a stable cue, with the same selection and playhead. Defer a disruptive replacement until replay.
- **Save for offline replay.** Write a manifest with the response, drawings, script, source references, versions, assets, deterministic inputs, descriptions and fallback stills. Store audio, raw marks and schedules separately. Commit the manifest only after its required resources are present. Keep reading legacy `turn.drawings` strings and `turn.audio[].events`. Missing audio permits a silent replay. Opening a saved lesson must never invoke a model or a paid service.
- **Respect privacy and cost.** Show active destinations before generation. Send the teacher selected source material, the optional illustrator a minimal brief, the reviewer only the necessary frames and claims, and the narrator only the script. A remote teacher still receives the selected source when the voice runs locally. Do not silently switch providers. For fully local operation use on-device adapters and bundled assets, with no external connections. Keep document-derived art private to its document.
- **Support the chosen language.** The current UI limits Qwen 4, ElevenLabs narration and the local voice selector to English. Keep the existing Codex language choices. Test Egyptian Arabic and mixed Arabic/English timing before advertising precise phrase playback there. Shape Arabic with Readex Pro, isolate mixed-direction text and preserve physical direction and plot axes. Provide captions, keyboard access, reduced motion and accurate descriptions for each state.

| Change | Recompute | Reuse |
|---|---|---|
| Voice or speech settings | Audio, alignment, schedule | Validated drawing, facts, source, script |
| Effect choice or level | Effect bindings or mix only | Narration, word timings, geometry and captions |
| Wording or dialect | Changed clips, spoken ranges, captions, translation-dependent layout and cue checks | Geometry and facts that still apply |
| Input, source or assumption | Affected expressions, marks, labels, claims, descriptions and dependent narration | Unaffected assets, views and clips |
| Font, viewport or zoom | Layout, hit areas, connectors and pointer positions | Subject state, original audio, media position |
| Missing renderer | Fallback selection from a stored still and text, or an explicit unsupported state | Source, saved turn and valid unaffected views |

Key caches by immutable content, input revisions and the relevant renderer, solver, compiler, font, locale or voice versions. A schedule belongs to one recording and one script revision.

## Release tests

In the 23 December standalone prototype checks, the square and ball examples passed 100 randomized state comparisons each in local Chrome. After intervening jumps the diagram, plot marker, displayed value, caption and table returned to the same state. All nine table selections matched their expected values. Both examples played through at 2×, paused, replayed and resumed after exploration. Layout checks covered 320, 375 and 728 pixels. These historical checks used no model calls. The new library still needs its own tests.

The following are proposed requirements for the app.

- **Mathematical correctness.** Include a removable discontinuity, a pole at zero, negative values on a log axis, a square root with a restricted domain, division by a variable, an inequality reversed by negative scaling and a matrix with incompatible shapes. Require a justified result or an explicit unsupported state.
- **Linked views.** Change one input, seek mid-transition and resize the stage. Require every visible representation, hit target and accessible description to use the same revision. Test nonlinear interpolation, missing data versus zero, source-row selection and an edit that invalidates speech.
- **Generalization.** Test a direct first answer with no drawing, a silent still, several composed views, a nonnumeric lesson, one unknown renderer and a disabled network. Run with a small text-only teacher as well as larger models. Compare normalized meaning separately from visual style.
- **Meaning.** Require all fixed regression cases to pass, including swapped probabilities, a less likely outcome, mirrored waves summing to zero, DNS cache expiry, a returned coat-check ticket, valve direction and the year-three withdrawal. For the existing savings example, EGP 1,728 becomes EGP 864 immediately after a half withdrawal. Any wrong sign, quantity, direction or object count blocks that scene.
- **Timing.** Compare visible changes against manually marked audio onsets across several recordings. Target 95th-percentile absolute error of at most 100 ms at normal speed for aligned recordings. Measure live and estimated modes separately. Test 0.75×, 1×, 1.5× and 2×, 100 random seeks, repeated phrases, silence, buffering, interruptions, clip joins and a ten-minute lesson. Require the same evaluated state for the same media time across play, seek and reload.
- **Sound effects.** Run [the timing and lifecycle tests](../Tests/effects.test.cjs) with `node --test Sketchling/Tests/effects.test.cjs`. In both offline demos, verify onset, duration and end cues, independent mute, missing samples, preview, a mid-stroke pause, rapid seeking and switching scenes. Verify no repeated impact after a redraw. Measure audible output against visible contact on speakers and headphones separately from when the browser requested playback.
- **Art.** Freeze 24 briefs with identical facts and narration, half requiring subjects withheld from the library. Mix people, physical mechanisms, everyday metaphors, data and abstract ideas. Randomize left/right presentation against saved Qwen SVGs. Have three reviewers rate recognizability, composition, continuity and teaching clarity from 1–5, first silent and then with narration. Aim for a median of at least 4 on each axis and a majority tie or win on at least 9 of 12 briefs in **each** half. Count fallbacks and failed generations. Report built-in-only and illustrator-assisted results separately.
- **Operation.** Track time to first usable frame and first sound, per-scene retries, fallback rate, calls, cost and cache hits by provider. Compare with the existing player using the same device and documents. Require zero remote calls for offline replay, no blank states and no late result changing another turn.

### Pilot before changing defaults

Use matched versions of each brief with the same source, teacher, voice, language and time budget. Randomize the format across learners or counterbalance with different but comparable tasks so nobody is tested twice on the same answer. Score the new case without showing the solution. Report prior knowledge, errors, skips, time and the number of participants. Separate a quick lookup’s accuracy and time from a lesson’s transfer score.

- **Area.** After the doubling example, ask what happens when both sides triple. Expect nine original areas, with a reason. Check width alone separately.
- **Sessions.** After sign-out, ask whether keeping a copied cookie restores access to the deleted server session in the example. Expect a failed lookup, even though the identifier remains.
- **Savings.** Start from EGP 1,000 at 20% compounded annually. After three years withdraw half. The remaining EGP 864 earns EGP 172.80 the following year, reaching EGP 1,036.80. Compare the explanation with and without a bar chart.
- **Quantum mechanics.** At one detector position, illustrate two coherent contributions with equal magnitudes and opposite phases. Add the amplitudes before squaring the magnitude. The result is zero at that point. Ask what changes when the two phases agree. Keep the example local to the chosen point and label the assumptions. Do not infer a measured distribution from a schematic sketch.

Set the acceptable learning margin and sample size before running the comparison. Expand the default only when the accuracy and accessibility checks pass and the comparison supports either better transfer or comparable transfer with less learner time. Report inconclusive results honestly. A shorter lesson or a prettier frame alone cannot establish better learning.

## Illustration quality and a timed story

Free illustration remains a first-class renderer. This example spells out the art-specific choices that a general plotting or typesetting engine cannot make.

**Illustrator.** Resolve each requested object locally first. A stronger text model can construct unfamiliar forms from vector parts, and an SVG-capable model can contribute a bounded drawing of a missing object. Supply just the object brief, pose, required anchors, palette and view box. Reuse the result across the lesson. A model needs neither image input nor knowledge of SVG to direct a supported lesson.

**Reviewer.** Always run geometric and factual checks locally. If an enabled model can see images, it can also judge recognizability and composition. A reviewer can request a change to a part or its placement. It cannot change the lesson's facts, wording or voice.

### A story with two possible outcomes

The illustration adapter will import this prototype’s `scene.v1` story into `drawing.v1`. Its entities become subject nodes, its placements become view bindings and its three distinct story operations become typed events in the shared timeline. The prototype is independent of the production `show_steps` format. The lesson owns the spoken text. In this example `intro` introduces the two places, `odds` contains both percentages in one sentence, `check` says “We look once” and `result` says “This time, we find her under the table.” The example supplies the probabilities and one observation. A document lesson would carry page and quote references for sourced claims.

```json
{
  "version": "scene.v1",
  "id": "hiding",
  "alt": "One cat could be on the sofa or under the table.",
  "layout": "two-places",
  "entities": {
    "cat": { "asset": "cat.curled" },
    "sofa": { "asset": "sofa", "slot": "left" },
    "table": { "asset": "table", "slot": "right" }
  },
  "facts": {
    "source": "worked-example",
    "chance": { "sofa": 0.25, "table": 0.75 },
    "observed": "table"
  },
  "initial": [
    { "id": "on-seat", "entity": "cat", "at": "sofa.seat", "role": "possible" },
    { "id": "below", "entity": "cat", "at": "table.under", "role": "possible" }
  ],
  "cues": [
    { "step": "odds", "phrase": "twenty-five", "op": "showChance", "target": "sofa" },
    { "step": "odds", "phrase": "seventy-five", "op": "showChance", "target": "table" },
    { "step": "check", "phrase": "look", "op": "inspect", "target": "cat" },
    { "step": "result", "phrase": "find", "op": "resolve", "fact": "observed" }
  ]
}
```

The two placements reference one cat. Use a shared SVG symbol and two named instances. `showChance` reads the referenced value once to generate the localized number, arc length and emphasis. `resolve` atomically removes the alternative and both probability marks, then shows one solid cat at the observed place. An observation can be the less likely outcome. Never choose it by taking the larger probability.

Keep the operation set small. General operations include place, attach, reveal, hide, trace, move along a route, point, focus, write and replace. A teaching operation such as `showChance` expands into those primitives with explicit checks. The compiler emits the operations needed to reconstruct each cue and any interpolation between states. The model never has to compute coordinates or durations for a supported composition.

### How to get illustration quality beyond a library of icons

1. **Start with art direction.** Build a versioned Inky style using [the existing identity](../Identity/Inky/identity.txt) and [sketch guidance](../UI/sketch.md). Use large silhouettes, rounded curves, controlled highlights and shadows, a shared ground line and one focal action. Reserve iris for attention and coral for the subject where possible. Keep Inky clear of the lesson. Give the model two relevant composition examples, including what changes from one frame to the next.
2. **Curate reusable illustrated parts.** Start with the development examples and keep the unfamiliar evaluation subjects out of the catalog. Each asset has a tight local view box, named attachment points, bounds for occupied and empty space, available poses, color roles, a thumbnail, provenance and a version. A sofa exposes a seat. A table exposes an empty region under its top. A cat exposes a contact point. Place the cat against those constraints and test head clearance. Reuse the same silhouette and colors across turns.
3. **Compose unfamiliar subjects.** Let the model describe named parts, their relations and the silhouette. Support curves, tapered strokes, rounded solids, mirroring, repetition, clipping, joints and layering. For a new bicycle pump, specify a barrel, a plunger that slides inside it, a handle attached to the plunger and a hose attached to the base. The engine constrains the travel and keeps the hose attached. This is useful even with a text-only local model.
4. **Allow original vector art.** If the library and part vocabulary cannot express a subject, ask the selected illustrator for an isolated asset or a grouped composition with named regions. Parse it into allowed geometry, fit it to its box, assign semantic anchors, render it and review it. Allow expressive Bézier paths, fills and shading. Keep labels, quantities, motion and timing under host control. Cache accepted artwork within the document. Promote assets to the shared collection only after design and provenance review. If the result fails, use an honest labeled schematic or the original illustration.
5. **Choose a composition and measure it.** Offer comparison, single subject, process, cutaway and free arrangement. Generate a few candidate layouts on the existing 640 × 360 stage. Reject unintended overlap, off-canvas content, wrong contact and impossible scale. Rank survivors by focal size, whitespace, connector crossings and movement from the preceding state. Measure actual shaped text after fonts load. Simplify the background or split a crowded scene before shrinking labels. Keep a safe [320 × 180 layered fallback](../Engine/src/visuals.rs).
6. **Calculate the parts that teach.** Plot numeric data, derive the balance after a withdrawal, sample the two waves and their sum, and route flow through open valves in code. Use typed values, units and a small set of supported formulas. Keep the illustration around those results. A renderer can check arithmetic and consistency against a supplied claim. An unsupported claim still needs source review.

For a draw-on effect, store intended stroke order separately from filled silhouettes. Trace an authored centerline using normalized path length, then reveal its fill or details. Use a short grouped reveal for a filled object with no sensible pen path. Place Inky's pencil at the evaluated point on the same path. Preserve Arabic shaping and formula layout by revealing shaped words or complete terms.

### Timing reference

[Open the interactive recording](./sketchling-svg-timing.html). This is a hand-assembled reference using adapted Qwen cat, sofa and table artwork, the existing Inky poses and a local macOS speech recording. It runs offline and reads the same `scene.v1` example printed above. The room layout is hand-authored and the reference supports just `showChance`, `inspect` and `resolve`. It does not call a model or generate new artwork.

In a local Chrome check, forward and backward seeks, pause, 2× playback and replay all reached the intended states. Two separate visual checks changed the supplied facts while silent. Swapping the probabilities reversed the arcs and emphasis. Changing only the observation to the unlikely sofa moved the check mark there and left exactly one cat. A real lesson would also need updated narration when those facts change.

| Audio position | Spoken cue | Expected canvas |
|---:|---|---|
| 0.000 s | “One cat” | Two hypothetical placements of the same cat, both odds unknown |
| 3.223 s | “twenty-five” | Reveal the sofa's 25% |
| 6.056 s | “seventy-five” | Reveal 75% under the table, with a longer arc and stronger emphasis |
| 9.109 s | “look” | Inspect the two possibilities without revealing the outcome |
| 11.045 s | “find” | Leave one solid cat under the table and clear the odds |

The 12.576-second sample had 36 raw word markers and 35 distinct word starts. At 6.056 s the engine marked both “seventy-” and “seventy-five” at source offset 99. Using the verified range `[99,111)` once keeps the following words aligned. These are recording-specific measurements. A different voice produces a new timeline.

### Keep bad pictures out of the lesson

The earlier cat SVG made 25% look stronger than 75%. A shape count and a CSS selector for each step both miss this error. Check three things before promoting new art.

| Check | Examples | Recovery |
|---|---|---|
| Safety and structure | Parse untrusted model output into typed data. Allowlist elements and attributes, local references and transforms. Reject scripts, events, external URLs, embedded HTML, arbitrary CSS, recursion, nonfinite values and excessive path or node counts. Namespace IDs per scene. | Reject the candidate before mounting it. Render only host-generated SVG. Run old saved SVGs through a compatibility sanitizer. |
| Meaning across time | Validate object references, role counts, value order, units, source links and transition preconditions. Check that the two probabilities sum to one, a resolved cat appears once, and a returned ticket is gone. | Recompute deterministic values and placements. Send a targeted diagnostic back for one repair if needed. Keep facts immutable during art repair. |
| Visible result | Render every settled state and sample transitions. Inspect foreground pixels, label bounds, contrast, visibility after masking and agreement between thumbnails, playback and seek. Include a case where the background completes last. | Try another layout, then one optional vision pass over numbered frames. Accept a typed change such as moving a label or replacing one part only after rerunning checks. Fall back to the last verified picture. |

Cap initial generation at two attempts per scene including repair, with an optional single visual review. Keep incomplete model markup off the live canvas. To show drawing progress, reveal completed, validated layers only. If an asset arrives late, evaluate it at the current audio position offscreen and swap it atomically at a stable cue. Defer a distracting replacement until replay. The reader should never lose a working picture while waiting for an upgrade.
