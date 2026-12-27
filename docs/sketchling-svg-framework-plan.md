# Sketchling · Unified drawing library

Revised plan · 27 December 2026 · [Engineering reference](./sketchling-drawing-library-reference.md)

**Available now.** [Try eighteen examples offline](./Sketchling-Drawing-Library.html) or choose **Explore drawings** in the Mac app. [Room](./Sketchling-Drawing-Library.html#objects) shows how objects from a library of 269 fit together. [Tank](./Sketchling-Drawing-Library.html#tank) is a machine built from connected parts, [Cache](./Sketchling-Drawing-Library.html#cache) is a map that Inky draws by hand, and [3D Fault](./Sketchling-Drawing-Library.html#fault) is a model you can turn. [3D Convolution](./Sketchling-Drawing-Library.html#convolution) is one of 43 layers and algorithms that the engine really carries out, and [3D Network](./Sketchling-Drawing-Library.html#network) is a map of solid computing parts. Every Board lesson is played and checked before the learner sees it, and the teacher gets one round to fix what the check finds. The [evaluation](./Sketchling-evaluation.html) shows Qwen 4 on twelve unfamiliar documents, three times each. The Mac app supports Board and Chapters, local request editing and an optional Qwen preview for one missing object. The [authoring guide](../Drawing/README.md) covers asset IDs, attachment points, limits and tests.

**Let any language model teach on one evolving board.** The model describes the idea and what changes. The library draws it, keeps the numbers and labels consistent, and lets the learner point at any meaningful part. The same drawing works as a still, a narrated explanation, or an interactive example.

Start with a question. A direct answer can stand on its own. When a picture helps, keep it on screen and change only what the next sentence explains. Add another view when it answers a question the first one leaves open.

### Teaching a long document

Paste the whole text or import the original file. Sketchling has no fixed character, file size or PDF page limit. Very large files still need enough memory and disk space on your Mac. Scanned pages may take longer because text recognition runs locally.

When the source is too large for one reading pass, Sketchling sends it to the selected teacher in sections. It combines the resulting notes into a single outline, then retrieves original passages for each topic and follow-up. The notes are for planning only. The library retains the full extracted text and links to the original page numbers. Reading sections takes extra model requests and time. To revisit a specific passage, include its page number or a distinctive phrase in your question.

Sketchling reads the source and plans a sequence of questions before teaching a long document. **Board** builds one evolving board per question. **Chapters** gives each question its own set of scenes. Quick focuses on the main result, Detailed covers the method and evidence, and Deep dive adds technical reasoning, alternative explanations and limits. The length depends on the material. There is no fixed running time.

**The big idea** comes first at every depth. Inky starts with an everyday question, animates one change and explains what the viewer just saw. For a paper about a model that reuses the same layers, you might watch someone reread the same clues to solve a riddle. Inky connects the second look to the model running the same layers again. Later topics cover the technical terms, measurements and limits. Short passages get a simple opening within the same explanation.

Start a new lesson or choose **Explain the entire document** in an older long lesson. A request such as “explain the entire paper” starts a new walkthrough at the selected depth. A specific follow-up stays with the current topic. Asking while more topics are being prepared pauses generation. Choose **Continue from topic** in the outline to finish the remaining topics.

The first topic plays while later ones are prepared. Each finished topic is saved, so the lesson can be reopened after an interruption. Choose a ready question in the outline to replay it. The current topic has its own timeline. A local voice can record one topic ahead. Paid narration starts when a topic is played. A walkthrough makes a planning request and separate teaching requests to the selected model, so longer lessons use more of the provider's allowance.

### Looking up a missing concept

Select **Web off** on the home screen or in Conversation. Choose **Ask me first** to review a proposed search and select **Search** or **Skip**. Choose **Search automatically** to let Inky look up missing background on its own. Select **Document only** to turn lookup off. Sketchling starts with lookup off each time you launch it.

The selected teaching model still receives your document. For a lookup, Sketchling sends a short English search phrase to Wikipedia and OpenAlex. The phrase can reveal your topic. Use **Ask me first** when the material is sensitive. A walkthrough can plan up to three distinct searches. The opening can use one when the central idea itself is unclear. Short explanations and follow-up questions may need an extra model request to decide whether a search will help.

Open **Online references** beneath an answer to read saved excerpts and visit the original sources. Page links still point to your document. If you skip a search or the services are unavailable, the lesson continues using the document.

[Sound effects](#sound-effects-for-animated-svg) · [First release](#first-release) · [Build order](#implementation-sequence) · [Try the linked drawings](./sketchling-linked-visuals.html) · [Try the narrated cat](./sketchling-svg-timing.html)

## What the learner sees

**“Why does doubling the side of a square give me four times the area?”**

Inky draws a square with two-metre sides. “You double the width **and** the height.” The original stays outlined in one corner as the square grows to four metres on each side. Inky says, “Four copies of the original square fit inside.” The dividing lines appear on “four copies.” Inky can stop there.

| What the learner does next | What Sketchling does |
|---|---|
| Points at one tile and asks “How big is this one?” | Highlights the tile. “It’s the original two-by-two square, so it covers four square metres.” Keeps the drawing. |
| Asks “Where does the exponent come from?” | Adds `A = s × s = s²`. Highlights each factor with its edge, then the exponent with both edges. |
| Asks “Does it always grow that fast?” | Adds a plot of area against side length. Dragging the side moves the point. At three metres the area reads nine square metres everywhere. |
| Asks “What if I only double the width?” | Opens a rectangle from the original square. The width changes to four and height stays at two. Two tiles cover eight square metres. Return restores the original square and the exact playback position. |

The [linked demo](./sketchling-linked-visuals.html) shows the arithmetic, synchronized views and seeking. The conversation, selective addition of views and rectangle branch above are proposed behavior.

## How Inky chooses an explanation

| The learner needs to… | Start with… | Add more when… |
|---|---|---|
| Find a fact or interpret a clause | A direct answer, the relevant source words and their consequence | A condition or exception changes the answer |
| Understand a mechanism | One drawing with the cause and effect visible | A hidden part, change over time or alternate path needs its own view |
| Solve a problem | One worked example with the key operation highlighted | The learner wants the general rule, a harder case or practice |
| Compare alternatives | Two cases with the same scale, labels and starting conditions | Another variable would change the decision |
| Correct a mistaken prediction | The point where that prediction fails, then the reason | The learner needs a counterexample or wants to try again |
| Learn a long document | A short map of questions and the answer to the central one | A question has an independent goal worth revisiting, or the learner requests a full walkthrough |

**Quick** answers the immediate question. **Detailed** adds the reasoning and a useful example. **Deep dive** explores assumptions, limits and alternatives. All three may stay on the same board. An explicit request for a diagram or a full walkthrough takes precedence. For practice, offer a skippable question about a changed case, then feedback based on the response.

This is a product choice informed by [research on meaningful steps](https://doi.org/10.1007/s10648-018-9456-4), [timing words with pictures](https://doi.org/10.3102/00346543211052329) and [worked examples](https://doi.org/10.1007/s10648-023-09745-1). Those studies leave the best number of pictures for a particular learner open. Test that decision in Sketchling.

## What belongs in the library

**One subject, several ways to show it, one clock.** A side length lives in one place. The square, equation, plot, table and spoken values refer to it by ID. A story can use the same structure with people, places and events. A source passage can retain its exact words and gain highlights.

| Part | Owns |
|---|---|
| Teacher, outside the library | Question, evidence, depth, wording, optional checks and choice of useful views |
| Drawing library | Named objects, values, relationships, reusable constructions, layout, drawing, selection and the state at any point in time |
| Optional illustrator | An isolated missing asset or pose. The library checks it and supplies factual labels, quantities and motion. |
| Narrator | Audio and timing evidence for the chosen script. Switching voices retimes the drawing without redrawing it. |
| Effects player | Optional sounds tied to drawing events. The host supplies approved clips and an independent volume control. |
| Sketchling or another host | Provider choices, permissions, conversation, files, navigation and playback controls |

A small text model can request “square, side 2 m, double it, show the original tiles” using constrained choices. A stronger model can assemble named parts or propose original vector artwork. Both use the same drawing library. **Qwen’s best drawings remain the art benchmark.** Choose bundled artwork, a local illustrator or Qwen independently of the teacher. Use only providers the user has enabled.

The same library can render a labeled still without a lesson, play a saved drawing without a model, or drive the board from a slider without speech. See the [proposed interface](./sketchling-drawing-library-reference.md#library-interface).

## How the drawing library grows

Use SVG by default for scalable artwork. Keep text selectable, typeset equations and let dense plots or 3D views use a specialized renderer. All share the same clock and selection IDs.

Build the library at three levels. Each level reuses the selection, timing, accessibility and export behavior of the previous one.

1. **Drawing primitives** include paths, filled shapes, text, groups, anchors, connectors, clips and transforms. These give Inky a consistent style and let it build new subjects from parts.
2. **Specialized renderers** apply rules for each subject. An equation exposes individual terms, a plot samples a function over a domain, a diagram preserves connectivity, and an illustration keeps a hand attached to a handle.
3. **Reusable compositions** combine those pieces for a teaching purpose. Split a square into copies, trace a request through a cache, compare two outcomes, or walk through a proof. The model names the objects and supplies the relevant facts. Each composition includes a worked example, a fallback and tests.

For a new subject, try composing the existing tools first. A bicycle pump needs constrained movement and labeled parts. Predicting the pressure inside it also needs a physical model with explicit assumptions. Until that model exists, Inky can show how the mechanism works and clearly limit the claim. The [coverage map](./sketchling-drawing-library-reference.md#what-can-be-shown) includes handwriting, maps, code, statistics, scientific diagrams, 3D, media and simulations.

## Sound effects for animated SVG

**Let the model name the action and the sound.** “Brush the pencil across the paper while the square grows” and “play a soft thump when the ball lands” describe two different timing needs. The player follows the same events as the drawing. Change the voice, language or pace and the effects follow the new timing.

The [square and ball](./sketchling-linked-visuals.html) and [cat](./sketchling-svg-timing.html) demos include a working [effects player](../Drawing/effects.js). Press **Play** to hear the mix. While paused, press a sound’s name to audition it. The **Sound effects** switch leaves narration alone. These demos work offline. Mac Board lessons also bind effects to eligible drawing events.

| Action | What the learner hears |
|---|---|
| Grow the square, then show its four copies | Pencil texture during the resize, followed by a single tap when the divisions appear |
| Follow the ball from launch to landing | A short rush of air at launch and a thump at ground contact |
| Inspect the two hiding places | Identical taps for the two percentages, a sweep for the magnifier, then a tap on the observed outcome |

Use sound when it helps a learner notice motion, contact or a meaningful change. Leave other moments quiet. Keep the voice clear and every important fact visible or captioned. A shared event triggers one sound even when a drawing, graph and formula all change together. The SVG remains portable and silent on its own. The lesson player supplies the [sound track and controls](./sketchling-drawing-library-reference.md#sound-effects-for-animated-svg).

## First release

**Use the same player in the Mac app and on an offline test page.** Start with saved requests, recorded speech and bundled art. Run the four fixed cases offline with Qwen switched off. Test live providers separately.

| Case | What must work |
|---|---|
| A source question | A plain answer with a verified quote and no drawing, including on the first turn. It saves, reopens and can be read aloud. |
| A square | A single formula or drawing, an optional linked view, changing a value, pointing at a part, and returning from a follow-up. |
| One cat in two possible places | A reusable illustrated scene with two hypotheses, timed percentages and one observed outcome. Swapping the odds must preserve the observation. |
| A browser cookie after sign-out | A process diagram where the cookie stays visible and the server record disappears. A follow-up can replay the failed lookup on that diagram. |

Use the [existing session example](../Tests/mistral/topics.json) for the cookie. These cases exercise plain language, calculation, art and discrete events. Defer a general algebra system, a full simulation engine, professional illustration tools and a rewrite of every legacy renderer.

## Implementation sequence

| Order | Deliverable | How we know it works |
|---|---|---|
| 1 · Establish the contract | Freeze the four cases above. Define the versioned drawing record, scene IDs, static rendering and selection. Wrap current drawing primitives and one process layout. | A saved drawing and a still can be produced without a teacher, voice, document library or network. Legacy fixtures still open. |
| 2 · Synchronize drawing, voice and effects | Add the square, linked views, cat composition and phrase anchors. Connect the prototype effects player to the common clock. | Every view and caption agrees after seeking. Pausing stops sound, scrubbing skips old impacts, and resuming a stroke restores its texture. |
| 3 · Connect the tutor | Introduce flexible responses behind a format switch. Connect Codex, Qwen and a text-only teacher. Test Codex voice, ElevenLabs and local narration independently. Carry exact selections into follow-ups. | All four cases work in the app. Swapping teachers preserves the facts. Swapping voices reuses the art. An interrupted reply cannot overwrite the new one. |
| 4 · Prove quality before making it the default | Run the old and new approaches on the same source questions. Test the existing quantum lesson, savings example and English and Egyptian Arabic samples. | Learners can apply the explanation to a new case. Check accuracy, timing, illustration quality, startup delay and cost separately. Keep the old player available. |
| 5 · Expand by demand | Migrate the remaining legacy kinds, add one specialist view through the documented extension interface, then integrate another host such as Yonder. | The new view needs no player changes. A host without that view can show a safe still and explanation. |

## Release tests

Before switching the default, run three checks.

- **Can we trust it?** Block a drawing for wrong values, invalid transitions, missing source evidence for a claimed quote or unsafe artwork. Preserve the verified text or a simpler valid drawing. Require repeatable replay and zero network calls for saved lessons.
- **Can the learner use it?** Compare the same question under the existing fixed format and the proposed flexible format. Hold the teacher, voice, source and study time constant. Score an unaided question with a changed example. Record the time to the first useful explanation and whether a follow-up resolved the difficulty.
- **Does it look and sound right?** Compare drawings of unfamiliar subjects with Qwen examples in a blind review. Measure each visual change against its spoken phrase and each sound against the visible action. Check speech clarity with effects on and off. Count failed attempts and fallbacks. [Detailed test protocol](./sketchling-drawing-library-reference.md#release-tests)

**First engineering task.** Load the square and the cookie in the same player. Set the side to three metres and verify that the area reads nine. Jump to just before and after sign-out and verify that only the server record disappears. Both checks should work offline without a model call.

---

The original ElevenLabs walkthrough, not kept here, explains the 23 December design. Its twelve chapters belong to that recording. The revised plan above governs new work. The [engineering reference](./sketchling-drawing-library-reference.md) retains the earlier examples, synchronization notes, migration details and acceptance criteria.
