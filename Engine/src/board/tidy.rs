//! Slips that have only one sensible meaning are put right here, so a teacher is
//! only asked again about mistakes that need a decision.
use super::*;

pub(super) fn tidy(board: &mut Board) {
    name_the_parts(board);
    draw_once(board);
    count_the_steps(board);
    walk_without_distances(board);
    simulate_once(board);
    model_alone(board);
    use_the_real_object(board);
    face_the_cut(board);
    separate_view_names(board);
    declare_the_drive(board);
    start_strokes_at_rest(board);
}

fn target(change: &mut Change) -> &mut String {
    match change {
        Change::Pose { what, .. }
        | Change::Draw { what, .. }
        | Change::Show { what, .. }
        | Change::Remove { what, .. }
        | Change::Send { what, .. }
        | Change::Set { what, .. }
        | Change::Mark { what, .. }
        | Change::Note { what, .. }
        | Change::Focus { what, .. }
        | Change::Underline { what, .. } => what,
    }
}
fn view_id(view: &mut View) -> &mut String {
    match view {
        View::Formula { id, .. }
        | View::Plot { id, .. }
        | View::Bars { id, .. }
        | View::Table { id, .. }
        | View::Quote { id, .. }
        | View::Spatial { id, .. }
        | View::Simulation { id, .. }
        | View::Assembly { id, .. }
        | View::Picture { id, .. } => id,
    }
}
/// Every id except those of the views.
fn names(board: &Board) -> HashSet<String> {
    let mut all: HashSet<String> = board.numbers.iter().map(|n| n.id.clone()).collect();
    all.extend(board.things.iter().map(|t| t.id.clone()));
    all.extend(board.links.iter().map(|l| l.id.clone()));
    for v in &board.views {
        match v {
            View::Assembly { parts, .. } => all.extend(parts.iter().map(|p| p.id.clone())),
            View::Picture { items, .. } => all.extend(items.iter().map(|i| i.id.clone())),
            _ => {}
        }
    }
    all
}
/// A new id that nothing else uses.
fn free(base: &str, end: &str, taken: &HashSet<String>) -> String {
    let base: String = base.chars().take(24 - end.len()).collect();
    let mut id = format!("{base}{end}");
    let mut n = 2;
    while taken.contains(&id) {
        id = format!("{}{n}", base.chars().take(22 - end.len()).collect::<String>() + end);
        n += 1;
    }
    id
}

/// Rows of a table are written table.2. "machine.2" is the same for a machine, a
/// picture or bars: the second part, object or bar in the list.
fn name_the_parts(board: &mut Board) {
    let lists: HashMap<String, Vec<String>> = board.views.iter().filter_map(|v| match v {
        View::Assembly { id, parts, .. } => Some((id.clone(), parts.iter().map(|p| p.id.clone()).collect())),
        View::Picture { id, items, .. } => Some((id.clone(), items.iter().map(|i| i.id.clone()).collect())),
        View::Bars { id, numbers, .. } => Some((id.clone(), numbers.clone())),
        _ => None,
    }).collect();
    for what in board.steps.iter_mut().flat_map(|s| &mut s.changes).map(target) {
        let part = what.trim().split_once('.').and_then(|(view, n)| lists.get(view)?.get(n.parse::<usize>().ok()?.checked_sub(1)?));
        if let Some(id) = part.cloned() {
            *what = id;
        }
    }
}

/// A picture object or machine part that is also listed as a card is one object.
/// Keep the drawn one. The motion shows what the arrows between the cards said.
fn draw_once(board: &mut Board) {
    // Cards with other ids but the names of the parts are those parts too.
    let parts: HashMap<String, String> = board.views.iter().filter_map(|v| match v {
        View::Assembly { parts, .. } => Some(parts.iter().map(|p| (p.label.trim().to_lowercase(), p.id.clone()))),
        _ => None,
    }).flatten().collect();
    let part = |t: &Thing| parts.get(&t.label.trim().to_lowercase()).cloned();
    if board.things.iter().all(|t| part(t).is_some()) {
        let same: HashMap<String, String> = board.things.iter().map(|t| (t.id.clone(), part(t).unwrap())).collect();
        for t in &mut board.things {
            t.id = same[&t.id].clone();
        }
        for end in board.links.iter_mut().flat_map(|l| [&mut l.from, &mut l.to]) {
            if let Some(id) = same.get(end.as_str()) {
                *end = id.clone();
            }
        }
        for what in board.steps.iter_mut().flat_map(|s| &mut s.changes).map(target) {
            if let Some(id) = same.get(what.trim()) {
                *what = id.clone();
            }
        }
    }
    let mut drawn: HashSet<String> = HashSet::new();
    for v in &board.views {
        match v {
            View::Assembly { parts, .. } => drawn.extend(parts.iter().map(|p| p.id.clone())),
            View::Picture { items, .. } => drawn.extend(items.iter().map(|i| i.id.clone())),
            _ => {}
        }
    }
    let twice: HashSet<String> = board.things.iter().filter(|t| drawn.contains(&t.id)).map(|t| t.id.clone()).collect();
    board.things.retain(|t| !twice.contains(&t.id));
    let gone: HashSet<String> = board.links.iter().filter(|l| twice.contains(&l.from) || twice.contains(&l.to)).map(|l| l.id.clone()).collect();
    board.links.retain(|l| !gone.contains(&l.id));
    for step in &mut board.steps {
        step.changes.retain_mut(|c| !gone.contains(target(c).trim()));
    }
}

/// Other moving views are driven by a listed number, so a teacher may list one for
/// the steps of a simulation too. When nothing else uses it, it is that counter.
fn count_the_steps(board: &mut Board) {
    let sims: Vec<String> = board.views.iter().filter_map(|v| match v {
        View::Simulation { id, .. } => Some(id.clone()),
        _ => None,
    }).collect();
    let [sim] = &sims[..] else { return };
    let sets = |board: &Board| -> HashSet<String> {
        board.steps.iter().flat_map(|s| &s.changes).filter_map(|c| match c {
            Change::Set { what, .. } => Some(what.trim().to_owned()),
            _ => None,
        }).collect()
    };
    let set = sets(board);
    if set.contains(sim) || set.contains(&step_id(sim)) {
        return;
    }
    let used = |id: &str| board.numbers.iter().filter_map(|n| n.formula.as_ref()).any(|f| f.split(|c: char| !c.is_alphanumeric() && c != '_').any(|w| w == id))
        || board.views.iter().any(|v| match v {
            View::Formula { number, .. } => number == id,
            View::Plot { x, y, .. } => x == id || y == id,
            View::Bars { numbers, .. } => numbers.iter().any(|n| n == id),
            View::Assembly { drive, .. } | View::Spatial { drive, .. } => drive == id,
            View::Picture { items, .. } => items.iter().any(|i| i.drive == id),
            _ => false,
        });
    let free: Vec<&String> = set.iter().filter(|id| !used(id)).collect();
    let [counter] = free[..] else { return };
    let counter = counter.clone();
    board.numbers.retain(|n| n.id != counter);
    for what in board.steps.iter_mut().flat_map(|s| &mut s.changes).map(target).filter(|w| w.trim() == counter) {
        *what = sim.clone();
    }
}

/// Without distances there is no shortest path to work out, only a walk level by
/// level. With a goal every connection counts as one.
fn walk_without_distances(board: &mut Board) {
    for v in &mut board.views {
        let View::Simulation { method, values, with, .. } = v else { continue };
        if method != "shortest_path" || values.iter().any(|e| e.len() > 2 && e[2] != 1.) {
            continue;
        }
        if with.iter().flatten().count() < 2 {
            *method = "breadth_first_search".into();
        } else {
            values.iter_mut().filter(|e| e.len() == 2).for_each(|e| e.push(1.));
        }
    }
}

/// A map of the items a simulation already moves ("Computer 1", "Slot 2") only
/// shrinks it. A map of the system around it says something new and stays.
fn simulate_once(board: &mut Board) {
    let sims: Vec<_> = board.views.iter().filter_map(|v| match v {
        View::Simulation { id, method, values, with, labels } => Some((id.clone(), crate::worked::moves_items(method), 
            // Its slots and places are on the board too, not only the values it was given.
            crate::worked::run(method, values, with, labels).map(|s| s.told(s.last as f64)).unwrap_or_default(), labels.clone())),
        _ => None,
    }).collect();
    let [(sim, items, data, labels)] = &sims[..] else { return };
    let plain = |t: &str| t.trim().to_lowercase();
    let same = |t: &Thing| {
        let said = numerals(&t.label, false);
        labels.iter().any(|l| !l.trim().is_empty() && plain(l) == plain(&t.label))
            || *items && !said.is_empty() && said.iter().all(|n| data.contains(&n.0))
    };
    if board.things.is_empty() || board.things.iter().filter(|t| same(t)).count() * 2 < board.things.len() {
        return;
    }
    let gone = board.links.drain(..).map(|l| l.id).chain(board.things.drain(..).map(|t| t.id)).map(|id| (id, sim.clone())).collect();
    point_at(board, sim, gone);
}

/// A 3D model is the whole scene. Cards for its parts would only shrink it and
/// say the same again. What was done to a card points at the model instead.
fn model_alone(board: &mut Board) {
    let Some((model, labels)) = board.views.iter().find_map(|v| match v {
        View::Spatial { id, labels, .. } => Some((id.clone(), labels.clone())),
        _ => None,
    }) else { return };
    // A card with the name of a part is that part. Any other is the whole model.
    let mut gone: HashMap<String, String> = board.links.drain(..).map(|l| (l.id, model.clone())).collect();
    for t in board.things.drain(..) {
        let part = labels.iter().position(|l| l.trim().to_lowercase() == t.label.trim().to_lowercase());
        gone.insert(t.id, part.map_or(model.clone(), |i| format!("{model}.{}", i + 1)));
    }
    point_at(board, &model, gone);
}

/// What was done to something that left the board points at the view that shows it.
fn point_at(board: &mut Board, model: &str, mut gone: HashMap<String, String>) {
    gone.remove(model);
    let shows = |c: &mut Change| matches!(c, Change::Show { .. } | Change::Draw { .. }) && target(c).trim() == model;
    let mut seen = false;
    for step in &mut board.steps {
        let mut pointed: HashSet<String> = HashSet::new();
        let mut visible = seen || step.changes.iter_mut().any(shows);
        step.changes.retain_mut(|c| {
            let Some(what) = gone.get(target(c).trim()).cloned() else { return true };
            let on = match c {
                Change::Pose { on, .. } | Change::Draw { on, .. } | Change::Show { on, .. } | Change::Remove { on, .. }
                | Change::Send { on, .. } | Change::Set { on, .. } | Change::Mark { on, .. } | Change::Note { on, .. }
                | Change::Focus { on, .. } | Change::Underline { on, .. } => on.clone(),
            };
            let first = pointed.insert(what.clone());
            // The first card to appear brings in the model.
            *c = if std::mem::replace(&mut visible, true) { Change::Focus { on, what } } else { Change::Show { on, what: model.to_owned() } };
            first
        });
        seen = visible;
    }
}

/// "Barked gives most weight to dog" beside scores in which barked looks at itself.
/// A teacher makes such scores up, so the two change places. Scores that are in the
/// document stay, and the teacher hears about the difference.
pub(super) fn score_what_the_voice_says(board: &mut Board, document: &[f64]) {
    let says: Vec<String> = board.steps.iter().map(|s| s.say.clone()).chain([board.answer.clone()]).collect();
    for v in &mut board.views {
        let View::Simulation { method, values, labels, .. } = v else { continue };
        // A softmax of one word's scores for all the words shows a single row of the same.
        let one = method == "softmax" && values.len() == 1;
        if !(one || method == "attention" && values.len() == labels.len()) || values.iter().any(|r| r.len() != labels.len()) {
            continue;
        }
        for (from, to) in says.iter().filter_map(|t| most_attention(t, labels)) {
            let row = &mut values[if one { 0 } else { from }];
            let best = (0..row.len()).fold(0, |a, b| if row[b] > row[a] { b } else { a });
            // A row with a single score says nothing yet. That needs new scores.
            if row[best] > row[to] && row.iter().filter(|x| **x != 0.).count() > 1 && !row.iter().any(|x| x.abs() > 1. && document.contains(x) || x.fract() != 0. && document.contains(x)) {
                row.swap(best, to);
            }
        }
    }
}

/// What people call the computing objects besides their own names. The second list
/// also has other meanings, so those need another computing part beside them.
const CALLED: [(&str, &str); 38] = [
    ("load balancer", "load_balancer"), ("balancer", "load_balancer"), ("cache", "cache"), ("redis", "cache"), ("firewall", "firewall"),
    ("router", "router"), ("gpu", "gpu"), ("cpu", "cpu"), ("processor", "cpu"), ("ram", "ram"), ("laptop", "laptop"),
    ("compiler", "compiler"), ("api", "api"), ("hash table", "hash_table"), ("hash map", "hash_table"), ("linked list", "linked_list"),
    ("message queue", "message_queue"), ("virtual machine", "virtual_machine"), ("logic gate", "logic_gate"),
    ("convolution", "conv_layer"), ("convolutional", "conv_layer"), ("conv", "conv_layer"), ("max pooling", "pooling_layer"),
    ("average pooling", "pooling_layer"), ("dense layer", "dense_layer"), ("fully connected", "dense_layer"), ("softmax", "softmax"),
    ("relu", "activation"), ("activation function", "activation"), ("layer norm", "normalization"), ("batch norm", "normalization"),
    ("lstm", "lstm_cell"), ("embedding", "embedding"), ("positional encoding", "word_position"), ("self attention", "attention"),
    ("multi head attention", "attention"), ("neural network", "neural_network"), ("dataset", "dataset"),
];
const PERHAPS: [(&str, &str); 38] = [
    ("queue", "message_queue"), ("disk", "disk"), ("ssd", "disk"), ("sensor", "sensor"), ("antenna", "antenna"), ("robot", "robot"),
    ("packet", "packet"), ("program", "program"), ("function", "function"), ("container", "container"), ("thread", "thread"),
    ("kernel", "kernel"), ("bug", "bug"), ("test", "test"), ("array", "array"), ("matrix", "matrix"), ("stack", "stack"),
    ("tree", "tree"), ("graph", "graph"), ("tokens", "text_tokens"), ("tensor", "tensor"), ("pooling", "pooling_layer"),
    ("pool", "pooling_layer"), ("flatten", "flatten_layer"), ("dense", "dense_layer"), ("activation", "activation"),
    ("attention", "attention"), ("mask", "mask"), ("normalization", "normalization"), ("dropout", "dropout"), ("recurrent", "recurrent_cell"),
    ("upsampling", "upsampling"), ("encoder", "encoder"), ("decoder", "decoder"), ("loss", "loss"), ("optimizer", "optimizer"),
    ("model", "model"), ("memory", "ram"),
];

/// A form lets a model finish only names that are in it, so "pos" for a payment
/// terminal ended as a part of a network. One such object among other things, with
/// a name that says nothing like it, is left out. These four are everyday things.
fn leave_out_a_stray_part(board: &mut Board, related: impl Fn(&Thing, &str) -> bool) {
    let mut kinds: Vec<&str> = board.things.iter().filter_map(|t| t.icon.as_deref()).filter(|i| computing(i)).collect();
    kinds.sort();
    kinds.dedup();
    let [one] = kinds[..] else { return };
    let one = one.to_owned();
    let own = ICONS.iter().position(|i| *i == one).is_some_and(|at| at >= 48) && !["laptop", "robot", "sensor", "antenna"].contains(&&one[..]);
    if own && !board.things.iter().any(|t| related(t, &one)) {
        board.things.iter_mut().filter(|t| t.icon.as_deref() == Some(&one)).for_each(|t| t.icon = None);
    }
}

/// "Load Balancer" drawn as a server is a slip when it has an object of its own.
/// An icon that is in the name, such as the server of a web server, was meant.
fn use_the_real_object(board: &mut Board) {
    let words = |t: &str| -> Vec<String> {
        t.split(|c: char| !c.is_alphanumeric()).map(normal).filter(|w| !w.is_empty()).map(|w| match w.strip_suffix('s') {
            Some(one) if one.len() > 3 && !one.ends_with(['s', 'u']) => one.to_owned(),
            _ => w,
        }).collect()
    };
    let has = |all: &[String], name: &str| {
        let name = words(name);
        all.windows(name.len()).any(|w| w == name)
    };
    leave_out_a_stray_part(board, |t, icon| [words(&t.label), words(&t.id)].iter().any(|w| {
        words(icon).iter().any(|part| part.len() > 2 && part != "layer" && w.contains(part)) || CALLED.iter().chain(&PERHAPS).any(|(name, object)| *object == icon && has(w, name))
    }));
    for list in [&CALLED[..], &PERHAPS[..]] {
        let beside = board.things.iter().filter(|t| t.icon.as_deref().is_some_and(computing)).count();
        for t in &mut board.things {
            let icon = t.icon.as_deref().unwrap_or("none").to_owned();
            let named = [words(&t.label), words(&t.id)];
            // An object of computing is only replaced by one that is in the name for sure.
            let own = ICONS.iter().position(|i| *i == icon).is_none_or(|at| at >= 48);
            let meant = matches!(&icon[..], "person" | "people" | "doctor") || own && list[0] == PERHAPS[0];
            if meant || named.iter().any(|w| has(w, &icon)) || list[0] == PERHAPS[0] && beside == 0 {
                continue;
            }
            let object = named.iter().find_map(|w| list.iter().filter(|(name, _)| has(w, name)).max_by_key(|(name, _)| name.len()));
            if let Some((_, object)) = object {
                t.icon = Some((*object).to_owned());
            }
        }
    }
}

/// A cut face can only be counted and compared when seen straight on. Turn to it
/// after the last tilt when the teacher never moved the camera.
fn face_the_cut(board: &mut Board) {
    let Some((id, drive)) = board.views.iter().find_map(|v| match v {
        View::Spatial { id, model, drive, .. } if model == "cube_slice" => Some((id.clone(), drive.clone())),
        _ => None,
    }) else { return };
    if board.steps.iter().flat_map(|s| &s.changes).any(|c| matches!(c, Change::Pose { .. })) {
        return;
    }
    let tilts = |s: &Step| s.changes.iter().any(|c| matches!(c, Change::Set { what, .. } if what.trim() == drive));
    let Some(last) = board.steps.iter().rposition(tilts) else { return };
    if let Some(step) = board.steps.get_mut(last + 1).filter(|s| s.changes.len() < 6) {
        let on = step.say.split_whitespace().take(3).collect::<Vec<_>>().join(" ");
        step.changes.insert(0, Change::Pose { on, what: id, pose: "inside".into() });
    }
}

/// "tank" may name both the drawing and the tank inside it. Showing it means the
/// drawing. Everything else that is done to it means the tank.
fn separate_view_names(board: &mut Board) {
    let taken = names(board);
    let mut used = taken.clone();
    used.extend(board.views.iter_mut().map(|v| view_id(v).clone()));
    for i in 0..board.views.len() {
        let old = view_id(&mut board.views[i]).clone();
        if !taken.contains(&old) {
            continue;
        }
        let new = free(&old, "_view", &used);
        used.insert(new.clone());
        *view_id(&mut board.views[i]) = new.clone();
        let spatial = matches!(board.views[i], View::Spatial { .. });
        for change in board.steps.iter_mut().flat_map(|s| &mut s.changes) {
            let shown = matches!(change, Change::Show { .. } | Change::Underline { .. } | Change::Pose { .. })
                || spatial && matches!(change, Change::Draw { .. });
            let what = target(change);
            if let Some(row) = what.trim().strip_prefix(&format!("{old}.")) {
                *what = format!("{new}.{row}");
            } else if shown && what.trim() == old {
                *what = new.clone();
            }
        }
    }
}

/// A machine may be moved by a number that was never listed. Its steps say how
/// far it goes and its moving part says what turns, so it can start at rest.
fn declare_the_drive(board: &mut Board) {
    let mut used = names(board);
    let mut missing = Vec::new();
    for view in &mut board.views {
        let View::Assembly { drive, parts, .. } = view else { continue };
        if board.numbers.iter().any(|n| n.id == *drive) {
            continue;
        }
        let ends: Vec<f64> = board.steps.iter().flat_map(|s| &s.changes).filter_map(|c| match c {
            Change::Set { what, to, .. } if what.trim() == drive => Some(*to),
            _ => None,
        }).collect();
        let Some(moving) = parts.iter().find(|p| p.moves()) else { continue };
        if ends.iter().all(|e| *e == 0.) {
            continue;
        }
        let old = drive.clone();
        if used.contains(&old) {
            *drive = free(&old, "_move", &used);
            for change in board.steps.iter_mut().flat_map(|s| &mut s.changes) {
                if matches!(change, Change::Set { .. }) && target(change).trim() == old {
                    *target(change) = drive.clone();
                }
            }
        }
        used.insert(drive.clone());
        let far = ends.iter().fold(0., |a: f64, e| if e.abs() > a.abs() { *e } else { a });
        let degrees = moving.turns_by(far.abs());
        missing.push(Number {
            id: drive.clone(),
            label: moving.label.chars().take(32).collect(),
            unit: degrees.then(|| "°".to_owned()),
            is: Origin::Example,
            value: Some(0.),
            formula: None,
        });
    }
    board.numbers.extend(missing);
}

/// "It takes 40 minutes" is often written as a drive that starts at 40 and is
/// then set to 40. The machine should move from rest up to that value.
fn start_strokes_at_rest(board: &mut Board) {
    for view in &board.views {
        let View::Assembly { drive, .. } = view else { continue };
        let ends: Vec<f64> = board.steps.iter().flat_map(|s| &s.changes).filter_map(|c| match c {
            Change::Set { what, to, .. } if what.trim() == drive => Some(*to),
            _ => None,
        }).collect();
        if let Some(n) = board.numbers.iter_mut().find(|n| n.id == *drive && n.is != Origin::Calculated) {
            if n.value.is_some_and(|v| v != 0. && !ends.is_empty() && ends.iter().all(|e| *e == v)) {
                n.value = Some(0.);
            }
        }
    }
}

/// Where a sentence says the name of something, or its longest word.
pub(super) fn named(say: &str, name: &str) -> Option<(usize, usize)> {
    near_phrase(say, name, 0).or_else(|| {
        let mut words: Vec<&str> = name.split_whitespace().filter(|w| w.chars().count() > 3).collect();
        words.sort_by_key(|w| std::cmp::Reverse(w.chars().count()));
        words.into_iter().find_map(|w| near_phrase(say, w, 0))
    })
}

/// A cue that is nearly in the sentence: "weight on each side" in "a weight
/// hanging on each side", or "16" in "each hour—16, then". Order and every word
/// must match, with at most three words in between.
pub(super) fn near_phrase(say: &str, phrase: &str, from: usize) -> Option<(usize, usize)> {
    let split = |t: &str| -> Vec<(usize, String)> {
        t.split_whitespace()
            .enumerate()
            .flat_map(|(i, w)| {
                w.split(['—', '–', '-', '/', '…']).map(normal).filter(|p| !p.is_empty()).map(|p| (i, p)).collect::<Vec<_>>()
            })
            .collect()
    };
    let (words, wanted) = (split(say), split(phrase));
    let first = &wanted.first()?.1;
    let matched = |start: usize| -> Option<(usize, usize)> {
        let (mut at, mut gap) = (start, 0);
        for (_, want) in &wanted[1..] {
            let skip = words[at + 1..].iter().position(|(_, w)| w == want)?;
            gap += skip;
            at += skip + 1;
        }
        (gap <= 3).then(|| (words[start].0, words[at].0))
    };
    let hits = || (0..words.len()).filter(|i| words[*i].1 == *first).filter_map(matched);
    hits().find(|(at, _)| *at >= from).or_else(|| hits().next())
}
