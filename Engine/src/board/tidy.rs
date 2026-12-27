//! Slips that have only one sensible meaning are put right here, so a teacher is
//! only asked again about mistakes that need a decision.
use super::*;

pub(super) fn tidy(board: &mut Board) {
    draw_once(board);
    separate_view_names(board);
    declare_the_drive(board);
    start_strokes_at_rest(board);
}

fn target(change: &mut Change) -> &mut String {
    match change {
        Change::Draw { what, .. }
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
        for change in board.steps.iter_mut().flat_map(|s| &mut s.changes) {
            let shown = matches!(change, Change::Show { .. } | Change::Underline { .. });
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
