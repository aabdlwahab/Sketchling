//! A board that a language model writes: named things, links, numbers and
//! views, and the spoken steps that change them. The compiler checks every
//! reference, quote and number, then returns a portable `drawing.v1` record.
//! Problems are reported together, so one correction can fix them all.
use crate::formula::{self, Expr};
use serde::Deserialize;
use serde_json::{Value, json};
use std::collections::{BTreeMap, HashMap, HashSet};

mod tidy;

/// How much text fits. A form stops a model at the limit even in the middle of a
/// word, so the form allows half as much again. Text that was cut off is then
/// always too long here, and never reaches the reader.
const NOTE: usize = 60;
const MESSAGE: usize = 44;
const LABEL: usize = 44;
const fn over(most: usize) -> usize {
    most + most / 2
}

pub const NAME: &str = "board@1";
pub const ICONS: [&str; 48] = [
    "none", "person", "people", "doctor", "computer", "phone", "browser", "server", "database",
    "cloud", "document", "folder", "code", "key", "lock", "ticket", "mail", "message", "coin",
    "money", "bank", "card", "house", "building", "factory", "shop", "box", "truck", "clock",
    "calendar", "book", "gear", "battery", "bulb", "magnet", "flask", "scale", "sun", "drop",
    "flame", "snow", "leaf", "cell", "heart", "brain", "atom", "wave", "earth",
];

/// What the caller knows about the lesson. Without it (an edited request) the
/// board is an author's own, so its numbers have no document to agree with.
#[derive(Default, Deserialize)]
#[serde(default)]
pub struct Context {
    pub pages: Vec<String>,
    pub question: String,
    /// Earlier questions, answers and boards. Their numbers may be used again.
    pub seen: String,
    pub pictures: bool,
    pub depth: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Board {
    #[serde(default, rename = "composition")]
    _composition: Option<String>,
    #[serde(default, rename = "goal")]
    _goal: Option<String>,
    title: String,
    #[serde(default)]
    numbers: Vec<Number>,
    #[serde(default)]
    layout: Option<String>,
    #[serde(default)]
    things: Vec<Thing>,
    #[serde(default)]
    links: Vec<Link>,
    #[serde(default)]
    views: Vec<View>,
    #[serde(default)]
    steps: Vec<Step>,
    answer: String,
    #[serde(default)]
    source: Option<Quote>,
    #[serde(default)]
    next: Vec<String>,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Number {
    id: String,
    label: String,
    #[serde(default)]
    unit: Option<String>,
    is: Origin,
    #[serde(default)]
    value: Option<f64>,
    #[serde(default)]
    formula: Option<String>,
}
#[derive(Deserialize, Clone, Copy, PartialEq)]
#[serde(rename_all = "lowercase")]
enum Origin {
    Document,
    Example,
    Calculated,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Thing {
    id: String,
    label: String,
    #[serde(default)]
    icon: Option<String>,
    #[serde(default)]
    note: Option<String>,
    #[serde(default)]
    side: Option<String>,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Link {
    id: String,
    from: String,
    to: String,
    #[serde(default)]
    label: Option<String>,
}
#[derive(Deserialize, Clone)]
#[serde(deny_unknown_fields)]
struct Quote {
    page: usize,
    quote: String,
}
#[derive(Deserialize)]
#[serde(tag = "kind", rename_all = "lowercase", deny_unknown_fields)]
enum View {
    Formula {
        id: String,
        number: String,
    },
    Plot {
        id: String,
        x: String,
        y: String,
    },
    Bars {
        id: String,
        numbers: Vec<String>,
    },
    Table {
        id: String,
        head: Vec<String>,
        rows: Vec<Vec<String>>,
    },
    Quote {
        id: String,
        page: usize,
        quote: String,
    },
    Assembly {
        id: String,
        drive: String,
        parts: Vec<crate::assembly::Part>,
    },
    Picture {
        id: String,
        idea: String,
        #[serde(default)]
        items: Vec<crate::assets::Item>,
    },
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Step {
    say: String,
    #[serde(default, rename = "do")]
    changes: Vec<Change>,
}
#[derive(Deserialize)]
#[serde(tag = "op", rename_all = "lowercase", deny_unknown_fields)]
enum Change {
    Draw { on: String, what: String },
    Show {
        on: String,
        what: String,
    },
    Remove {
        on: String,
        what: String,
    },
    Send {
        on: String,
        what: String,
        #[serde(default)]
        text: Option<String>,
        #[serde(default)]
        back: bool,
    },
    Set {
        on: String,
        what: String,
        to: f64,
    },
    Mark {
        on: String,
        what: String,
        #[serde(rename = "as")]
        tone: String,
    },
    Note {
        on: String,
        what: String,
        text: String,
    },
    Focus {
        on: String,
        what: String,
    },
    Underline {
        on: String,
        what: String,
        text: String,
    },
}

#[derive(Clone, Copy, PartialEq)]
enum Kind {
    Input,
    Derived,
    Thing,
    Link,
    Quote,
    Table(usize),
    Asset,
    View,
}

fn most_steps(depth: &str) -> usize {
    match depth {
        "quick" => 6,
        "follow-up" => 7,
        "deep" => 14,
        _ => 10,
    }
}

pub fn instructions(depth: &str) -> &'static str {
    match depth {
        "quick" => {
            "Quick: answer the question and show the one thing that makes it true. 3 to 6 short steps."
        }
        "follow-up" => {
            "Follow-up: answer only this question. Use words alone when one or two sentences settle it. Otherwise draw 2 to 7 steps, starting from the board the reader is looking at: keep its ids, names, icons and numbers, and change only what the question changes."
        }
        "deep" => {
            "Deep dive: 8 to 14 steps. Show the mechanism, work one full example, then change a condition and show where the idea stops holding."
        }
        _ => {
            "Detailed: 5 to 10 steps. Show the mechanism with one worked example, then what changes when one condition changes."
        }
    }
}

fn normal(word: &str) -> String {
    word.chars()
        .filter(|c| c.is_alphanumeric())
        .map(|c| match c {
            'أ' | 'إ' | 'آ' | 'ٱ' => 'ا',
            'ى' => 'ي',
            'ة' => 'ه',
            '٠'..='٩' => char::from_digit(c as u32 - '٠' as u32, 10).unwrap(),
            other => other,
        })
        .flat_map(char::to_lowercase)
        .collect()
}
/// The first and last word of a phrase inside a sentence.
fn find_phrase(words: &[String], phrase: &str, from: usize) -> Option<(usize, usize)> {
    let wanted: Vec<String> = phrase
        .split_whitespace()
        .map(normal)
        .filter(|w| !w.is_empty())
        .collect();
    if wanted.is_empty() || wanted.len() > words.len() {
        return None;
    }
    let hit = |at: &usize| words[*at..*at + wanted.len()] == wanted[..];
    let last = words.len() - wanted.len();
    (from..=last)
        .find(hit)
        .or_else(|| (0..=last).find(hit))
        .map(|at| (at, at + wanted.len() - 1))
}

/// Finds a quote even when spaces, line breaks or quotation marks differ, and
/// returns the page's own text.
fn find_quote(page: &str, quote: &str) -> Option<String> {
    fn fold(text: &str) -> Vec<(usize, char)> {
        let mut out: Vec<(usize, char)> = Vec::new();
        for (at, c) in text.char_indices() {
            let c = match c {
                // Any quotation mark will do. The reader gets the page's own text.
                '’' | '‘' | '“' | '”' | '"' | '«' | '»' => '\'',
                '–' | '—' | '−' => '-',
                c if c.is_whitespace() => ' ',
                c => c,
            };
            if c == ' ' && out.last().is_none_or(|l| l.1 == ' ') {
                continue;
            }
            out.extend(c.to_lowercase().map(|c| (at, c)));
        }
        while out.last().is_some_and(|l| l.1 == ' ') {
            out.pop();
        }
        out
    }
    let (page_chars, wanted) = (fold(page), fold(quote.trim()));
    if wanted.is_empty() || wanted.len() > page_chars.len() {
        return None;
    }
    let at = page_chars
        .windows(wanted.len())
        .position(|w| w.iter().map(|c| c.1).eq(wanted.iter().map(|c| c.1)))?;
    let start = page_chars[at].0;
    let last = page_chars[at + wanted.len() - 1].0;
    let end = last + page[last..].chars().next()?.len_utf8();
    Some(page[start..end + sentence_rest(&page[..end], &page[end..])].to_owned())
}

/// Teachers sometimes stop a quote a few words early, often just before a
/// quotation mark. Returns how many more bytes finish that sentence, or 0 when
/// it is already complete or its end is far away.
fn sentence_rest(quote: &str, rest: &str) -> usize {
    let stop = |c: char| matches!(c, '.' | '!' | '?' | '؟' | '…');
    let closing = |c: char| matches!(c, '"' | '”' | '’' | '\'' | ')' | '»');
    if quote.trim_end_matches(closing).ends_with(stop) {
        return 0;
    }
    let mut chars = rest.char_indices().take(48).peekable();
    while let Some((at, c)) = chars.next() {
        if c == '\n' {
            return 0;
        }
        let after = rest[at + c.len_utf8()..].trim_start_matches(closing);
        if stop(c) && after.chars().next().is_none_or(char::is_whitespace) {
            return rest.len() - after.len();
        }
    }
    0
}

/// Numbers written with digits, such as 1,728 or ٢٠. Digits inside a name
/// (S42, B2B) are not amounts.
fn numerals(text: &str, joined: bool) -> Vec<(f64, String, bool)> {
    let chars: Vec<char> = text
        .chars()
        .map(|c| match c {
            '٠'..='٩' => char::from_digit(c as u32 - '٠' as u32, 10).unwrap(),
            '٬' => ',',
            '٫' => '.',
            c => c,
        })
        .collect();
    let mut found = Vec::new();
    let mut at = 0;
    while at < chars.len() {
        if !chars[at].is_ascii_digit() {
            at += 1;
            continue;
        }
        let named = at > 0 && (chars[at - 1].is_alphabetic() || chars[at - 1] == '_');
        let from = at;
        while at < chars.len()
            && (chars[at].is_ascii_digit()
                || (matches!(chars[at], ',' | '.')
                    && chars.get(at + 1).is_some_and(|c| c.is_ascii_digit())))
        {
            at += 1;
        }
        // 42 000, with an ordinary or a narrow space between groups of three.
        let digits = |i: usize| chars[i..].iter().take_while(|c| c.is_ascii_digit()).count();
        if joined && at - from <= 3 && chars[from..at].iter().all(char::is_ascii_digit) {
            while matches!(chars.get(at), Some(' ' | '\u{a0}' | '\u{2009}' | '\u{202f}')) && digits(at + 1) == 3 {
                at += 4;
            }
            if chars.get(at) == Some(&'.') && digits(at + 1) > 0 {
                at += 1 + digits(at + 1);
            }
        }
        if named {
            continue;
        }
        let shown: String = chars[from..at].iter().collect();
        let before: String = chars[from.saturating_sub(16)..from].iter().collect();
        let before = before.to_lowercase();
        let rough = ["about", "around", "nearly", "roughly", "almost", "over", "~", "حوالي", "تقريبا"]
            .iter()
            .any(|w| before.contains(w));
        if let Ok(value) = shown.replace([',', ' ', '\u{a0}', '\u{2009}', '\u{202f}'], "").parse::<f64>() {
            found.push((value, shown, rough));
        }
    }
    found
}

pub fn shown(value: f64) -> String {
    let digits = if value.abs() >= 1000. || value == value.round() {
        0
    } else if value.abs() >= 1. {
        2
    } else {
        4
    };
    let text = format!("{value:.digits$}");
    let text = if text.contains('.') {
        text.trim_end_matches('0').trim_end_matches('.')
    } else {
        &text
    };
    let (sign, text) = text.strip_prefix('-').map_or(("", text), |t| ("-", t));
    let (whole, part) = text.split_once('.').unwrap_or((text, ""));
    let mut grouped = String::new();
    for (i, c) in whole.chars().enumerate() {
        if i > 0 && (whole.len() - i).is_multiple_of(3) {
            grouped.push(',');
        }
        grouped.push(c);
    }
    if !part.is_empty() {
        grouped = format!("{grouped}.{part}");
    }
    format!("{sign}{grouped}")
}

/// Every amount the board or the document can vouch for.
struct Known(Vec<f64>);
impl Known {
    fn covers(&self, (value, text, rough): &(f64, String, bool)) -> bool {
        if *value <= 10. && value.fract() == 0. || *value == 100. {
            return true;
        }
        let decimals = text.split_once('.').map_or(0, |p| p.1.len()) as i32;
        let near = 0.5 * 10f64.powi(-decimals) + 1e-9;
        self.0.iter().any(|k| {
            let far = (k.abs() - value).abs();
            far <= near || (*rough && far <= 0.05 * k.abs())
        })
    }
}

/// `lenient` is for the last attempt: it drops the pieces that are still
/// wrong instead of losing the whole explanation.
pub fn compile(
    request: Value,
    context: Option<&Context>,
    lenient: bool,
) -> Result<Value, Vec<String>> {
    let mut board: Board = match serde_path_to_error::deserialize(&request) {
        Ok(board) => board,
        Err(error) => return Err(vec![format!("{error}")]),
    };
    tidy::tidy(&mut board);
    let none = Context::default();
    let ctx = context.unwrap_or(&none);
    let mut bad: Vec<String> = Vec::new();
    let some = |text: &Option<String>| {
        text.as_deref()
            .map(str::trim)
            .filter(|t| !t.is_empty())
            .map(str::to_owned)
    };
    let length = |bad: &mut Vec<String>, what: String, text: &str, most: usize| {
        let count = text.trim().chars().count();
        if count == 0 {
            bad.push(format!("{what} is empty"));
        } else if count > most && !lenient {
            bad.push(format!("{what} has {count} characters; use at most {most}"));
        }
    };
    length(&mut bad, "title".into(), &board.title, 100);
    length(&mut bad, "answer".into(), &board.answer, 900);

    // The passage behind the answer, checked against the document itself.
    let passage = |bad: &mut Vec<String>, what: &str, page: usize, quote: &str| -> Option<(usize, String)> {
        if quote.trim().is_empty() {
            return None;
        }
        if context.is_none() {
            return Some((page.max(1), quote.trim().to_owned()));
        }
        if quote.chars().count() > 600 {
            bad.push(format!("{what} is too long; quote at most 600 characters"));
            return None;
        }
        let at = page.saturating_sub(1);
        let order = std::iter::once(at).chain((0..ctx.pages.len()).filter(|i| *i != at));
        for i in order {
            if let Some(text) = ctx.pages.get(i).and_then(|p| find_quote(p, quote)) {
                return Some((i + 1, text));
            }
        }
        bad.push(format!(
            "{what} is not in the document. Copy the words exactly, without \"…\""
        ));
        None
    };
    let mut optional = Vec::new();
    let source = board
        .source
        .as_ref()
        .and_then(|s| passage(&mut optional, "source.quote", s.page, &s.quote))
        .map(|(page, quote)| {
            let text = ctx.pages.get(page - 1).cloned().unwrap_or(quote.clone());
            json!({"page":page,"text":text,"quote":quote})
        });
    let next: Vec<&str> = board
        .next
        .iter()
        .map(|q| q.trim())
        .filter(|q| !q.is_empty() && q.chars().count() <= 140)
        .take(3)
        .collect();

    let mut unit = json!({"title":board.title.trim(),"answer":board.answer.trim(),"next":next});
    if let Some(source) = source {
        unit["source"] = source;
    }
    // An answer in words is complete on its own.
    if board.steps.is_empty() {
        bad.append(&mut optional);
        if matches!(ctx.depth.as_str(), "quick" | "detailed" | "deep") {
            bad.push("this is the first lesson on this document, so it needs a drawing. Add steps and at least one view or two things".into());
        }
        let known = Known(said(ctx));
        check_numbers(&mut bad, context, &known, "answer", &board.answer, "");
        return if bad.is_empty() || lenient && !board.answer.trim().is_empty() {
            Ok(unit)
        } else {
            Err(bad)
        };
    }

    // Names. One list, so every change can point at anything by its id.
    let mut kinds: HashMap<String, Kind> = HashMap::new();
    let mut name = |bad: &mut Vec<String>, id: &str, kind: Kind| {
        let plain = id.len() <= 24
            && id.starts_with(|c: char| c.is_ascii_alphabetic())
            && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '_');
        if !plain {
            bad.push(format!(
                "id \"{id}\" must be a letter, then letters, digits or _ (24 at most)"
            ));
        } else if kind == Kind::Asset && kinds.get(id) == Some(&Kind::Thing) {
            bad.push(format!("\"{id}\" appears in both things and picture.items. For an illustrated scene set things and links to [] and keep only picture.items. The steps can target item IDs directly."));
        } else if id == "map" || kinds.insert(id.to_owned(), kind).is_some() {
            bad.push(format!("id \"{id}\" is used twice; give each view, number, thing, link and picture item a unique id"));
        }
    };
    let most = [
        ("numbers", board.numbers.len(), 10),
        ("things", board.things.len(), 8),
        ("links", board.links.len(), 12),
        ("views", board.views.len(), 3),
        ("steps", board.steps.len(), most_steps(&ctx.depth).max(if context.is_none() { 14 } else { 0 })),
    ];
    for (what, count, limit) in most {
        if count > limit {
            bad.push(format!("{what} has {count} items; use at most {limit}"));
        }
    }
    for n in &board.numbers {
        let kind = if n.is == Origin::Calculated { Kind::Derived } else { Kind::Input };
        name(&mut bad, &n.id, kind);
        length(&mut bad, format!("the label of {}", n.id), &n.label, LABEL);
    }
    for t in &board.things {
        name(&mut bad, &t.id, Kind::Thing);
        length(&mut bad, format!("the label of {}", t.id), &t.label, LABEL);
        let count = t.note.as_deref().unwrap_or("").trim().chars().count();
        if count > NOTE {
            optional.push(format!("the note under {} is too long to show; say it in a few words, at most 40 characters", t.id));
        }
        if t.side.as_deref().unwrap_or("").trim().chars().count() > 24 {
            optional.push(format!("the side of {} is too long; use one or two words", t.id));
        }
    }
    for l in &board.links {
        name(&mut bad, &l.id, Kind::Link);
    }
    for v in &board.views {
        match v {
            View::Formula { id, .. } | View::Plot { id, .. } | View::Bars { id, .. } => name(&mut bad, id, Kind::View),
            View::Picture {id,items,..} => {
                name(&mut bad, id, Kind::View);
                for item in items { name(&mut bad, &item.id, Kind::Asset); }
            }
            View::Assembly {id,parts,..} => {
                name(&mut bad,id,Kind::View);
                for p in parts { name(&mut bad,&p.id,Kind::Asset); }
            }
            View::Quote { id, .. } => name(&mut bad, id, Kind::Quote),
            View::Table { id, rows, .. } => name(&mut bad, id, Kind::Table(rows.len())),
        }
    }

    // Numbers and formulas.
    let doc = Known(said(ctx));
    let mut values: BTreeMap<String, f64> = BTreeMap::new();
    let mut trees: Vec<(usize, Expr)> = Vec::new();
    let mut example = false;
    for (i, n) in board.numbers.iter().enumerate() {
        let id = &n.id;
        if some(&n.unit).is_some_and(|u| u.chars().count() > 14) {
            bad.push(format!("the unit of {id} is too long; use a short unit such as EGP, ms or %"));
        }
        if n.is == Origin::Calculated {
            match some(&n.formula).map(|f| formula::parse(&f)) {
                Some(Ok(tree)) => trees.push((i, tree)),
                Some(Err(error)) => bad.push(format!("the formula of {id}: {error}")),
                None => bad.push(format!("{id} is calculated, so it needs a formula")),
            }
            continue;
        }
        example |= n.is == Origin::Example;
        match n.value {
            Some(v) if v.is_finite() && v.abs() <= 1e12 => {
                let percent = (v * 100., shown(v * 100.), false);
                if n.is == Origin::Document
                    && context.is_some()
                    && !doc.covers(&(v.abs(), shown(v.abs()), false))
                    && !doc.covers(&percent)
                    // 2 litres are 2,000 ml, and 500 g are 0.5 kg.
                    && ![1000., 0.001].iter().any(|k| doc.covers(&((v * k).abs(), shown((v * k).abs()), false)))
                {
                    bad.push(format!("{id} = {} is not in the document; if you chose it yourself, set \"is\" to \"example\"", shown(v)));
                }
                values.insert(id.clone(), v);
            }
            _ => bad.push(format!("{id} needs a value")),
        }
    }
    // Put calculated numbers after the ones they use.
    let mut order: Vec<(usize, Expr)> = Vec::new();
    let mut ready: HashSet<String> = values.keys().cloned().collect();
    while !trees.is_empty() {
        let (now, later): (Vec<_>, Vec<_>) = trees.into_iter().partition(|(_, tree)| {
            let mut names = Vec::new();
            tree.names(&mut names);
            names.iter().all(|n| ready.contains(*n))
        });
        if now.is_empty() {
            for (i, tree) in &later {
                let mut names = Vec::new();
                tree.names(&mut names);
                names.retain(|n| !ready.contains(*n));
                bad.push(format!(
                    "the formula of {} uses {}, which is not a number that can be worked out first",
                    board.numbers[*i].id,
                    names.join(", ")
                ));
            }
            break;
        }
        ready.extend(now.iter().map(|(i, _)| board.numbers[*i].id.clone()));
        order.extend(now);
        trees = later;
    }
    let work_out = |values: &mut BTreeMap<String, f64>| -> Option<String> {
        let mut broken = None;
        for (i, tree) in &order {
            let id = &board.numbers[*i].id;
            let value = tree.value(values);
            if !value.is_finite() && broken.is_none() {
                broken = Some(id.clone());
            }
            values.insert(id.clone(), value);
        }
        broken
    };
    if let Some(id) = work_out(&mut values) {
        bad.push(format!("{id} has no value at the start; check for division by zero"));
    }
    let uses = |id: &str| -> Vec<String> {
        // Inputs that a calculated number depends on, directly or not.
        let mut names: Vec<String> = vec![id.to_owned()];
        for (i, tree) in order.iter().rev() {
            if names.iter().any(|n| n == &board.numbers[*i].id) {
                let mut deps = Vec::new();
                tree.names(&mut deps);
                for dep in deps {
                    if !names.iter().any(|n| n == dep) {
                        names.push(dep.to_owned());
                    }
                }
            }
        }
        names
    };

    // Relationships and views.
    let is = |id: &str, kind: Kind| kinds.get(id) == Some(&kind);
    let number = |id: &str| is(id, Kind::Input) || is(id, Kind::Derived);
    let ids = |list: &[&str]| list.join(", ");
    let number_ids: Vec<&str> = board.numbers.iter().map(|n| n.id.as_str()).collect();
    let thing_ids: Vec<&str> = board.things.iter().map(|n| n.id.as_str()).collect();
    for l in &board.links {
        for end in [&l.from, &l.to] {
            if !is(end, Kind::Thing) {
                bad.push(format!("link {} uses \"{end}\", which is not a thing. Things: {}", l.id, ids(&thing_ids)));
            }
        }
        if l.from == l.to {
            bad.push(format!("link {} joins {} to itself; show that with a note instead", l.id, l.from));
        }
        if let Some(label) = some(&l.label) {
            length(&mut bad, format!("the label of link {}", l.id), &label, LABEL);
        }
    }
    let layout = board.layout.as_deref().unwrap_or("row");
    if !matches!(layout, "row" | "cycle" | "stack" | "hub" | "sides") {
        bad.push("layout must be row, cycle, stack, hub or sides".into());
    }
    let mut views: Vec<Value> = Vec::new();
    if !board.things.is_empty() {
        views.push(json!({"id":"map","kind":"map@1","layout":layout,
            "things":thing_ids,"links":board.links.iter().map(|l| &l.id).collect::<Vec<_>>()}));
    }
    let mut quotes: HashMap<&str, String> = HashMap::new();
    let mut picture = false;
    for v in &board.views {
        // On the last attempt a view that is still wrong is left out.
        let bad = if lenient { &mut optional } else { &mut bad };
        match v {
            View::Formula { id, number: n } => {
                if is(n, Kind::Derived) {
                    views.push(json!({"id":id,"kind":"formula@1","ref":n}));
                } else {
                    bad.push(format!("view {id}: a formula view needs a calculated number, not \"{n}\""));
                }
            }
            View::Plot { id, x, y } => {
                if is(x, Kind::Input) && is(y, Kind::Derived) && uses(y).iter().any(|n| n == x) {
                    views.push(json!({"id":id,"kind":"curve@1","x":x,"y":y}));
                } else {
                    bad.push(format!("view {id}: a plot needs y to be a calculated number whose formula uses x, and x to be a number with a value"));
                }
            }
            View::Bars { id, numbers } => {
                let units: HashSet<Option<String>> = numbers
                    .iter()
                    .filter_map(|n| board.numbers.iter().find(|m| m.id == *n))
                    .map(|n| some(&n.unit))
                    .collect();
                let different: HashSet<&String> = numbers.iter().collect();
                if !(1..=6).contains(&numbers.len()) || different.len() != numbers.len() || numbers.iter().any(|n| !number(n)) {
                    bad.push(format!("view {id}: bars need 1 to 6 different number ids. Numbers: {}", ids(&number_ids)));
                } else if units.len() > 1 {
                    bad.push(format!("view {id}: all bars must have the same unit"));
                } else {
                    views.push(json!({"id":id,"kind":"bars@1","numbers":numbers}));
                }
            }
            View::Table { id, head, rows } => {
                let wide = head.len();
                if !(2..=5).contains(&wide) || !(1..=7).contains(&rows.len()) || rows.iter().any(|r| r.len() != wide) {
                    bad.push(format!("view {id}: a table needs 2 to 5 headings and 1 to 7 rows, each with one cell per heading"));
                } else if head.iter().chain(rows.iter().flatten()).any(|c| c.chars().count() > if lenient { over(48) } else { 48 }) {
                    bad.push(format!("view {id}: keep every table cell within 48 characters"));
                } else {
                    views.push(json!({"id":id,"kind":"grid@1","head":head,"rows":rows}));
                }
            }
            View::Quote { id, page, quote } => {
                if let Some((page, text)) = passage(bad, &format!("view {id}: the quote"), *page, quote) {
                    views.push(json!({"id":id,"kind":"passage@1","page":page,"text":text}));
                    quotes.insert(id, text);
                }
            }
            View::Assembly { id, drive, parts } => {
                if picture || context.is_some() && !ctx.pictures || !is(drive,Kind::Input) {
                    bad.push(format!("view {id}: {}", if picture { "use one picture or assembly at most".to_owned() }
                        else if context.is_some() && !ctx.pictures { "assemblies are not available; use things instead".into() }
                        else { format!("its drive \"{drive}\" must be the id of a number in numbers that has a value. Add it there and move it with \"set\"") }));
                } else {
                    picture=true;
                    for p in parts.iter().filter(|p| p.label.trim().chars().count() > 40) {
                        bad.push(format!("the label of {} is too long; use at most 40 characters", p.id));
                    }
                    match crate::assembly::compile(id,drive,parts) {
                        Ok(view)=>views.push(view),
                        Err(reason)=>bad.push(format!("view {id}: {reason}")),
                    }
                }
            }
            View::Picture { id, idea, items } => {
                if picture || context.is_some() && !ctx.pictures {
                    bad.push(format!("view {id}: {}", if picture { "use one picture at most" } else { "pictures are not available; use things instead" }));
                } else {
                    picture = true;
                    match crate::assets::compile(id, idea, items, |n| is(n, Kind::Input)) {
                        Ok(view) => views.push(view),
                        Err(error) => bad.push(format!("view {id}: {error}")),
                    }
                }
            }
        }
    }
    // A map of the same parts only repeats the machine above it.
    let named: HashSet<String> = board.views.iter().filter_map(|v| match v {
        View::Assembly { parts, .. } => Some(parts.iter().map(|p| p.label.trim().to_lowercase())),
        _ => None,
    }).flatten().collect();
    let twice = board.things.iter().filter(|t| named.contains(&t.label.trim().to_lowercase())).count();
    if twice > 1 && twice * 2 >= board.things.len() {
        optional.push("things repeats the parts of the assembly. Set things and links to [] and point the steps at the parts".into());
    }
    let optional_picture = |v: &Value| v["kind"] == "picture@1" &&
        v["items"].as_array().is_none_or(|items| items.iter().all(|i| i["asset"]=="custom"));
    if views.iter().all(optional_picture) {
        bad.push("the board has nothing to draw. Add things or a view; a picture alone is not enough because it may fail".into());
    }

    // Spoken steps. Every change happens on a word.
    struct Event {
        id: String,
        step: usize,
        word: usize,
        until: usize,
        body: Value,
    }
    let mut events: Vec<Event> = Vec::new();
    let mut script = Vec::new();
    let mut targets: HashMap<String, Vec<f64>> = HashMap::new();
    let mut reached = values.clone();
    let mut lost: Vec<String> = Vec::new();
    let mut called: HashMap<&str, &str> = HashMap::new();
    called.extend(board.numbers.iter().map(|n| (n.id.as_str(), n.label.as_str())));
    called.extend(board.things.iter().map(|t| (t.id.as_str(), t.label.as_str())));
    called.extend(board.links.iter().filter_map(|l| Some((l.id.as_str(), l.label.as_deref()?))));
    for v in &board.views {
        match v {
            View::Assembly { parts, .. } => called.extend(parts.iter().map(|p| (p.id.as_str(), p.label.as_str()))),
            View::Picture { items, .. } => called.extend(items.iter().map(|i| (i.id.as_str(), i.label.as_str()))),
            _ => {}
        }
    }
    let live: HashSet<&str> = views.iter().filter_map(|v| v["id"].as_str()).collect();
    // The objects of a view that could not be drawn are not there either.
    let absent: HashSet<&str> = board.views.iter().flat_map(|v| match v {
        View::Assembly { id, parts, .. } if !live.contains(id.as_str()) => parts.iter().map(|p| p.id.as_str()).collect(),
        View::Picture { id, items, .. } if !live.contains(id.as_str()) => items.iter().map(|i| i.id.as_str()).collect(),
        _ => vec![],
    }).collect();
    let whole = if thing_ids.is_empty() { live.iter().next().copied().filter(|_| live.len() == 1) } else { Some("map") };
    for (s, step) in board.steps.iter().enumerate() {
        let at = s + 1;
        let say = step.say.split_whitespace().collect::<Vec<_>>().join(" ");
        length(&mut bad, format!("step {at}: say"), &say, 340);
        let words: Vec<String> = say.split_whitespace().map(normal).collect();
        // A model that avoids quotation marks sometimes stops right before one.
        let ends = |t: &str| t.trim_end().chars().last().is_some_and(|c| !c.is_alphanumeric());
        if !ends(&say) && board.steps.iter().any(|s| ends(&s.say)) {
            optional.push(format!("step {at} stops in the middle of a sentence: \"{say}\". Finish it, and write quoted words without quotation marks"));
        }
        script.push(json!({"say":say}));
        if step.changes.len() > 6 {
            optional.push(format!("step {at} has {} changes; use at most 6", step.changes.len()));
        }
        let mut last = 0;
        for change in step.changes.iter().take(6) {
            let mut wrong = |text: String| optional.push(format!("step {at}: {text}"));
            let (on, what) = match change {
                Change::Draw { on, what }
                | Change::Show { on, what }
                | Change::Remove { on, what }
                | Change::Send { on, what, .. }
                | Change::Set { on, what, .. }
                | Change::Mark { on, what, .. }
                | Change::Note { on, what, .. }
                | Change::Focus { on, what }
                | Change::Underline { on, what, .. } => (on, what.trim()),
            };
            // Egyptian speech often joins “and” or “so” to a noun, e.g.
            // والكنبة. The cue الكنبة still names that whole spoken word.
            // Prefer an exact match and keep quotation matching unchanged.
            let cue = find_phrase(&words, on, last).or_else(|| {
                if !on.trim_start().starts_with("ال") {
                    return None;
                }
                ['و', 'ف'].into_iter().find_map(|prefix| {
                    find_phrase(&words, &format!("{prefix}{}", on.trim_start()), last)
                })
            })
            .or_else(|| tidy::near_phrase(&say, on, last));
            let (word, until) = match cue {
                Some(found) => found,
                None if on.trim().is_empty() => (last, last),
                // The wrong words only cost a moment of timing. Use the place where
                // the sentence names the target, or continue from the last change.
                None => {
                    lost.push(format!("step {at}: \"on\" must copy words from this step's sentence; \"{on}\" is not in it"));
                    called.get(what).and_then(|name| tidy::named(&say, name)).unwrap_or((last, last))
                }
            };
            // A table row is written table.2.
            let (root, row) = match what.split_once('.') {
                Some((root, row)) => (root, row.trim_start_matches("row").parse::<usize>().ok()),
                None => (what, None),
            };
            // "cycle" or "all" is not the name of anything. It means the whole drawing.
            let (what, root) = match whole.filter(|_| !kinds.contains_key(root) && matches!(change, Change::Show { .. } | Change::Focus { .. })) {
                Some(all) => (all, all),
                None => (what, root),
            };
            let Some(kind) = kinds.get(root).copied().or((root == "map" && !thing_ids.is_empty()).then_some(Kind::View)) else {
                wrong(format!("there is nothing called \"{what}\""));
                continue;
            };
            if matches!(kind, Kind::View | Kind::Quote | Kind::Table(_)) && !live.contains(root) || absent.contains(root) {
                continue; // Its own problem is already listed.
            }
            if what.contains('.') && !matches!((kind, row), (Kind::Table(rows), Some(row)) if (1..=rows).contains(&row)) {
                wrong(format!("\"{what}\" is not a table row; write the table's id, a dot and the row number"));
                continue;
            }
            let is_row = what.contains('.');
            let target = if is_row { format!("{root}.{}", row.unwrap()) } else { root.to_owned() };
            let body = match change {
                Change::Draw { .. } if matches!(kind, Kind::Thing | Kind::Link | Kind::Asset) => json!({"op":"draw"}),
                Change::Draw { .. } => {
                    wrong(format!("draw sketches one thing, link, picture object or assembly part, not \"{what}\"; use show for a view"));
                    continue;
                }
                // A number has no picture of its own. Showing it means looking at it.
                Change::Show { .. } if matches!(kind, Kind::Input | Kind::Derived) => json!({"op":"focus"}),
                Change::Show { .. } => json!({"op":"show"}),
                Change::Remove { .. } if matches!(kind, Kind::Thing | Kind::Link | Kind::Asset) => json!({"op":"remove"}),
                Change::Remove { .. } => {
                    wrong(format!("only a thing, asset or link can be removed, not \"{what}\""));
                    continue;
                }
                Change::Send { text, back, .. } if kind == Kind::Link => {
                    // The voice says the same thing, so a long message may travel without words.
                    json!({"op":"send","text":some(text).filter(|t| t.chars().count() <= MESSAGE),"back":back})
                }
                Change::Send { .. } => {
                    let links: Vec<&str> = board.links.iter().map(|l| l.id.as_str()).collect();
                    wrong(format!("send needs the id of a link, not \"{what}\". Links: {}", ids(&links)));
                    continue;
                }
                Change::Set { to, .. } if kind == Kind::Input && to.is_finite() && to.abs() <= 1e12 => {
                    targets.entry(target.clone()).or_default().push(*to);
                    reached.insert(target.clone(), *to);
                    work_out(&mut reached);
                    json!({"op":"set","to":to})
                }
                // "h1 becomes 64" when h1 already works out as 64 only points at it.
                Change::Set { to, .. } if kind == Kind::Derived
                    && reached.get(root).is_some_and(|v| (v - to).abs() <= (v.abs() * 0.005).max(0.005)) => json!({"op":"focus"}),
                Change::Set { .. } => {
                    wrong(format!("set changes a number that has a value, not \"{what}\"; calculated numbers follow by themselves"));
                    continue;
                }
                Change::Mark { tone, .. } if matches!(tone.as_str(), "good" | "bad" | "new" | "plain") => {
                    // Links and whole views have no colors of their own. Point at them.
                    if matches!(kind, Kind::Link | Kind::View | Kind::Quote) || matches!(kind, Kind::Table(_)) && !is_row {
                        json!({"op":"focus"})
                    } else {
                        json!({"op":"mark","as":tone})
                    }
                }
                Change::Mark { .. } => {
                    wrong("mark must be good, bad, new or plain".into());
                    continue;
                }
                Change::Note { text, .. } if kind == Kind::Thing => {
                    if text.trim().chars().count() > NOTE {
                        if !lenient {
                            wrong(format!("the note \"{text}\" is too long; use at most 40 characters"));
                        }
                        continue;
                    }
                    json!({"op":"note","text":text.trim()})
                }
                // Parts and numbers have no small text. The voice says it anyway.
                Change::Note { .. } if matches!(kind, Kind::Asset | Kind::Input | Kind::Derived) => json!({"op":"focus"}),
                Change::Note { .. } => {
                    wrong(format!("note changes the small text under a thing, not \"{what}\""));
                    continue;
                }
                Change::Focus { .. } => json!({"op":"focus"}),
                Change::Underline { text, .. } => {
                    let Some(quote) = quotes.get(root) else {
                        wrong(format!("underline needs the id of a quote view, not \"{what}\""));
                        continue;
                    };
                    let inside: Vec<String> = quote.split_whitespace().map(normal).collect();
                    match find_phrase(&inside, text, 0) {
                        Some((a, b)) => json!({"op":"underline","words":[a,b]}),
                        None => {
                            wrong(format!("underline must copy words from the quote; \"{text}\" is not in it"));
                            continue;
                        }
                    }
                }
            };
            last = last.max(word);
            let mut body = body;
            body["target"] = json!(target);
            events.push(Event { id: String::new(), step: s, word, until, body });
        }
    }
    // When most cues are wrong, the changes may belong to other sentences.
    if lost.len() * 2 > board.steps.iter().map(|s| s.changes.len()).sum() {
        optional.append(&mut lost);
    }
    // "Look at the crate" may come a word before the crate is drawn. Bring the
    // drawing forward, so nothing is pointed at while it is still missing.
    let reveals = |e: &Event| e.body["op"] == "show" || e.body["op"] == "draw";
    let mut seen: HashSet<String> = HashSet::new();
    for i in 0..events.len() {
        if !reveals(&events[i]) || !seen.insert(events[i].body["target"].to_string()) {
            continue;
        }
        let first = events
            .iter()
            .filter(|e| e.step == events[i].step && e.body["target"] == events[i].body["target"])
            .map(|e| e.word)
            .min();
        events[i].word = first.unwrap_or(events[i].word);
    }
    // Setting a number to the value it already has shows nothing. Leave it out,
    // unless it is all that the step does.
    let mut now = values.clone();
    let mut idle: Vec<usize> = Vec::new();
    events.sort_by_key(|e| (e.step, e.word));
    for (i, e) in events.iter().enumerate().filter(|(_, e)| e.body["op"] == "set") {
        let (id, to) = (e.body["target"].as_str().unwrap(), e.body["to"].as_f64().unwrap());
        if now.insert(id.to_owned(), to) == Some(to) && events.iter().any(|o| o.step == e.step && o.body["op"] != "set") {
            idle.push(i);
        }
    }
    for i in idle.into_iter().rev() {
        events.remove(i);
    }
    // The voice may point at numbers that no view contains. When they belong
    // together they get bars, and a single result gets its formula.
    let given = |id: &str| is(id, Kind::Input) || is(id, Kind::Derived);
    let made_of = |id: &str| -> Vec<&str> {
        let mut names = vec![];
        if let Some((_, tree)) = order.iter().find(|(i, _)| board.numbers[*i].id == id) {
            tree.names(&mut names);
        }
        names
    };
    let on_board = |views: &[Value], id: &str| views.iter().any(|v| {
        let whole = |key: &str| v[key].as_str().is_some_and(|n| n == id || made_of(n).contains(&id));
        whole("ref") || whole("y") || v["x"] == id || v["drive"] == id
            || v["numbers"].as_array().is_some_and(|l| l.iter().any(|n| n == id))
            || v["items"].as_array().is_some_and(|l| l.iter().any(|i| i["drive"] == id))
    });
    let points = |e: &Event| (e.body["op"] == "focus" || e.body["op"] == "mark") && e.body["target"].as_str().is_some_and(given);
    let lone = |e: &Event| !events.iter().any(|o| o.step == e.step && !o.body["target"].as_str().is_some_and(given));
    let lost = events.iter().find(|e| points(e) && lone(e) && !on_board(&views, e.body["target"].as_str().unwrap()));
    if let Some(first) = lost.filter(|_| board.views.len() < 3) {
        let unit = |id: &str| board.numbers.iter().find(|n| n.id == id).and_then(|n| some(&n.unit));
        let about = unit(first.body["target"].as_str().unwrap());
        let named: Vec<&str> = number_ids.iter().copied()
            .filter(|id| unit(id) == about && events.iter().any(|e| points(e) && e.body["target"] == *id))
            .take(6).collect();
        let id = if kinds.contains_key("amounts") { "amounts_view" } else { "amounts" };
        let view = if named.len() > 1 {
            Some(json!({"id":id,"kind":"bars@1","numbers":named}))
        } else if is(named[0], Kind::Derived) {
            Some(json!({"id":id,"kind":"formula@1","ref":named[0]}))
        } else {
            None
        };
        if let Some(view) = view.filter(|_| !kinds.contains_key(id)) {
            let (step, word) = events.iter().filter(|e| points(e) && named.iter().any(|n| e.body["target"] == *n))
                .map(|e| (e.step, e.word)).min().unwrap();
            views.push(view);
            events.push(Event { id: String::new(), step, word, until: word, body: json!({"op":"show","target":id}) });
        }
    }
    events.sort_by_key(|e| (e.step, e.word, !reveals(e)));
    for (i, e) in events.iter_mut().enumerate() {
        e.id = format!("e{}", i + 1);
    }
    let moving: HashSet<usize> = events.iter().map(|e| e.step).collect();
    let still = board.steps.len() - moving.len();
    if still * 2 > board.steps.len() {
        optional.push(format!("{still} of {} steps change nothing on the board. Give each step a change the reader can see", board.steps.len()));
    }
    let changed: HashSet<&str> = events.iter().filter(|e| e.body["op"] == "show" || e.body["op"] == "draw").filter_map(|e| e.body["target"].as_str()).collect();
    let early = views.iter().filter(|v| !optional_picture(v)).filter_map(|v| v["id"].as_str());
    let first = events.iter().any(|e| e.step == 0 && (e.body["op"] == "show" || e.body["op"] == "draw"));
    if !first
        && early.clone().all(|id| changed.contains(id) || id == "map" && thing_ids.iter().all(|t| changed.contains(t)))
    {
        optional.push("the board is empty during step 1. Show something in step 1, or leave it visible from the start".into());
    }

    // Follow the numbers through every step, so the words can be checked.
    let mut known = doc.0.clone();
    let mut literals = Vec::new();
    order.iter().for_each(|(_, tree)| tree.literals(&mut literals));
    known.extend(&literals);
    let mut now = values.clone();
    known.extend(now.values());
    let mut points: Vec<BTreeMap<String, f64>> = vec![now.clone()];
    for e in &events {
        if e.body["op"] == "set" {
            let id = e.body["target"].as_str().unwrap().to_owned();
            now.insert(id.clone(), e.body["to"].as_f64().unwrap());
            if let Some(broken) = work_out(&mut now) {
                bad.push(format!("step {}: {broken} has no value when {id} = {}", e.step + 1, shown(now[&id])));
            }
            known.extend(now.values());
            points.push(now.clone());
        }
    }
    for at in &points {
        order.iter().for_each(|(_, tree)| tree.steps(at, &mut literals));
    }
    literals.retain(|v| v.is_finite());
    known.extend(&literals);
    let mut subject: Vec<Value> = Vec::new();
    let mut used: HashSet<String> = order
        .iter()
        .flat_map(|(_, tree)| {
            let mut names = Vec::new();
            tree.names(&mut names);
            names.into_iter().map(str::to_owned).collect::<Vec<_>>()
        })
        .collect();
    for v in &views {
        if let Some(parts) = v["parts"].as_array() {
            used.insert(v["drive"].as_str().unwrap().to_owned());
            for part in parts {
                subject.push(json!({"kind":"asset","id":part["id"],"label":part["label"],"view":v["id"]}));
            }
        }
        if let Some(items) = v["items"].as_array() {
            for item in items {
                if let Some(drive) = item["drive"].as_str().filter(|s| !s.is_empty()) {
                    used.insert(drive.to_owned());
                }
                subject.push(json!({"kind":"asset","id":item["id"],"label":item["label"],"view":v["id"]}));
            }
        }
    }
    for n in &board.numbers {
        let Some(value) = values.get(&n.id).copied().filter(|_| n.is != Origin::Calculated) else {
            continue;
        };
        let mut all = vec![value];
        all.extend(targets.get(&n.id).into_iter().flatten());
        let whole = all.iter().all(|v| v.fract() == 0.) && all.iter().any(|v| v.abs() <= 60. && *v != 0.);
        let motion = views.iter().any(|v|v["kind"]=="assembly@1" && v["drive"]==n.id);
        let (lo, hi) = if motion {
            let lo=all.iter().copied().fold(f64::INFINITY,f64::min);
            let hi=all.iter().copied().fold(f64::NEG_INFINITY,f64::max);
            if hi<=lo { bad.push(format!("the assembly never moves: {0} stays at {1}. Add a \"set\" on {0} with a different value, in the step where the machine moves",n.id,shown(value))); }
            (lo,hi)
        } else {span(&all, some(&n.unit).as_deref() == Some("%"), whole)};
        let step = if whole { 1. } else { nice((hi - lo) / 100.) };
        subject.push(json!({"id":n.id,"kind":"input","label":n.label.trim(),"unit":some(&n.unit).unwrap_or_default(),
            "origin":if n.is == Origin::Document {"document"} else {"example"},
            "initial":value,"range":[lo,hi],"step":step,"explore":used.contains(&n.id)}));
        // "After two years" may be said while the board moves from one to three.
        let lo = all.iter().copied().fold(f64::INFINITY, f64::min);
        let hi = all.iter().copied().fold(f64::NEG_INFINITY, f64::max);
        if whole && used.contains(&n.id) && hi > lo && hi - lo <= 100. {
            for base in &points {
                let mut v = lo;
                while v <= hi {
                    let mut at = base.clone();
                    at.insert(n.id.clone(), v);
                    work_out(&mut at);
                    known.extend(at.values().filter(|x| x.is_finite()));
                    v += 1.;
                }
            }
        }
    }
    for (i, tree) in &order {
        let n = &board.numbers[*i];
        subject.push(json!({"id":n.id,"kind":"derived","label":n.label.trim(),"unit":some(&n.unit).unwrap_or_default(),"expr":tree.json()}));
    }
    // A share such as 0.2 is often said as 20 percent (and vice versa), and a
    // gap between consecutive steps (like one year's interest) as a difference.
    let mut step_vals: Vec<f64> = points.iter().flat_map(|p| p.values().copied()).collect();
    step_vals.extend(known.iter().copied().filter(|v| v.is_finite()).take(200));
    let mut extra = Vec::new();
    for a in &step_vals {
        extra.push(a * 100.);
        extra.push(a / 100.);
        extra.push(1. + a / 100.);
        extra.push(1. - a / 100.);
    }
    // Not the middle steps of a formula: 300 - 1.8 is on no board and in no document.
    let mut fixed: Vec<f64> = Vec::new();
    for v in doc.0.iter().copied().chain(points.iter().flat_map(|p| p.values().copied())).filter(|v| v.is_finite()) {
        if fixed.len() < 80 && !fixed.contains(&v) {
            fixed.push(v);
        }
    }
    for a in &fixed {
        for b in &fixed {
            extra.push(a - b);
        }
    }
    known.extend(extra);
    let known = Known(known);
    let here: Vec<String> = points
        .last()
        .into_iter()
        .flatten()
        .map(|(id, v)| format!("{id} = {}", shown(*v)))
        .collect();
    let here = if here.is_empty() { String::new() } else { format!(" Numbers on the board: {}.", here.join(", ")) };
    // A sentence that names a result has to say that result.
    let first_state = &points[0];
    let mut state = first_state.clone();
    let vouched = Known([doc.0.clone(), literals, points.iter().flat_map(|p| p.values().copied()).collect()].concat());
    let results = |values: &BTreeMap<String, f64>| -> Vec<(String, String, f64)> {
        order.iter().filter_map(|(i, _)| {
            let n = &board.numbers[*i];
            Some((n.label.clone(), some(&n.unit).unwrap_or_default(), *values.get(&n.id)?))
        }).collect()
    };
    for (s, step) in board.steps.iter().enumerate() {
        let before = results(&state);
        for e in events.iter().filter(|e| e.step == s && e.body["op"] == "set") {
            state.insert(e.body["target"].as_str().unwrap().to_owned(), e.body["to"].as_f64().unwrap());
        }
        work_out(&mut state);
        disagreements(&mut bad, &vouched, &format!("step {}", s + 1), &step.say, &[before, results(&state)]);
    }
    let mut wrong_answer = Vec::new();
    disagreements(&mut wrong_answer, &vouched, "answer", &board.answer, &[results(&state), results(first_state)]);
    bad.extend(wrong_answer.iter().cloned());
    if lenient {
        // The reader is told which amounts nobody could confirm.
        let said = board.steps.iter().map(|s| s.say.as_str()).chain([board.answer.as_str()]).collect::<Vec<_>>().join(" ; ");
        let mut open: Vec<String> = Vec::new();
        for (_, amount, _) in if context.is_some() { unconfirmed(&known, &said) } else { vec![] } {
            if !open.contains(&amount) {
                open.push(amount);
            }
        }
        if !open.is_empty() {
            unit["unchecked"] = json!(open);
        }
    }
    let num_target = if lenient { &mut optional } else { &mut bad };
    for (s, step) in board.steps.iter().enumerate() {
        check_numbers(num_target, context, &known, &format!("step {}", s + 1), &step.say, &here);
        for change in &step.changes {
            if let Change::Note { text, .. } | Change::Send { text: Some(text), .. } = change {
                check_numbers(num_target, context, &known, &format!("step {}", s + 1), text, &here);
            }
        }
    }
    check_numbers(num_target, context, &known, "title", &board.title, &here);
    check_numbers(num_target, context, &known, "answer", &board.answer, &here);
    for t in &board.things {
        let text = format!("{} {}", t.label, t.note.as_deref().unwrap_or(""));
        check_numbers(num_target, context, &known, &t.id, &text, &here);
        let icon = some(&t.icon).filter(|i| i != "none" && ICONS.contains(&i.as_str()));
        subject.push(json!({"id":t.id,"kind":"thing","label":t.label.trim(),"icon":icon,"note":some(&t.note).filter(|n| n.chars().count() <= NOTE),"side":some(&t.side)}));
    }
    for l in &board.links {
        subject.push(json!({"id":l.id,"kind":"link","from":l.from,"to":l.to,"label":some(&l.label)}));
    }
    for v in &board.views {
        if let View::Assembly { parts, .. } = v {
            for p in parts { check_numbers(num_target, context, &known, &p.id, &p.label, &here); }
        }
        if let View::Picture { items, .. } = v {
            for item in items {
                check_numbers(num_target, context, &known, &item.id, &item.label, &here);
            }
        }
        if let View::Table { id, head, rows } = v {
            let cells = head.iter().chain(rows.iter().flatten()).cloned().collect::<Vec<_>>().join(" ; ");
            check_numbers(num_target, context, &known, &format!("table {id}"), &cells, &here);
        }
    }

    if !lenient {
        bad.append(&mut optional);
    }
    if !bad.is_empty() {
        bad.dedup();
        bad.truncate(10);
        // Nothing can be drawn, but the answer may still be right. Its numbers
        // must be, because no picture shows where they come from.
        let mut doubts = wrong_answer;
        check_numbers(&mut doubts, context, &known, "answer", &board.answer, "");
        return if lenient && doubts.is_empty() && !board.answer.trim().is_empty() { Ok(unit) } else { Err(bad) };
    }
    let effects = effects(events.iter().map(|e| (e.id.as_str(), e.step, &e.body)));
    let alt = script.iter().filter_map(|s| s["say"].as_str()).collect::<Vec<_>>().join(" ");
    let events: Vec<Value> = events
        .into_iter()
        .map(|e| {
            let mut body = json!({"id":e.id,"at":[e.step,e.word]});
            if e.until > e.word {
                body["until"] = json!([e.step, e.until]);
            }
            body.as_object_mut().unwrap().extend(e.body.as_object().unwrap().clone());
            body
        })
        .collect();
    unit["script"] = json!(script);
    unit["drawing"] = json!({"version":"drawing.v1","composition":NAME,"id":"board",
        "origin":if context.is_none() {"authored"} else if example {"example"} else {"document"},
        "subject":subject,"views":views,"events":events,"effects":effects,"alt":alt});
    Ok(unit)
}

/// The numbers written in the document, the question and earlier answers.
fn said(ctx: &Context) -> Vec<f64> {
    ctx.pages
        .iter()
        .chain([&ctx.question, &ctx.seen])
        // "Room 12 300 seats" may be one number or two, so both count.
        .flat_map(|text| [numerals(text, true), numerals(text, false)].concat())
        .map(|n| n.0)
        .collect()
}

/// Amounts that neither the document nor the board can vouch for.
fn unconfirmed(known: &Known, text: &str) -> Vec<(f64, String, bool)> {
    let wrong = |joined: bool| -> Vec<_> { numerals(text, joined).into_iter().filter(|n| !known.covers(n)).collect() };
    if wrong(false).is_empty() { Vec::new() } else { wrong(true) }
}

/// "You need 4 boards" while the board works out 5 boards needed. Looks for the
/// name of a result in a sentence, next to an amount in its unit that is not
/// that result and that nothing else vouches for.
fn disagreements(bad: &mut Vec<String>, vouched: &Known, place: &str, text: &str, states: &[Vec<(String, String, f64)>]) {
    // €2 503.90 is one amount.
    let mut words: Vec<String> = Vec::new();
    for word in text.split_whitespace() {
        let group = word.chars().take_while(char::is_ascii_digit).count() == 3;
        let digits = |w: &String| w.chars().rev().take_while(char::is_ascii_digit).count();
        match words.last_mut().filter(|w| group && (1..=3).contains(&digits(w))) {
            Some(last) => *last = format!("{last},{word}"),
            None => words.push(word.to_owned()),
        }
    }
    let plain: Vec<String> = words.iter().map(|w| normal(w)).collect();
    // board, boards; need, needed.
    let same = |a: &str, b: &str| {
        let short = a.chars().count().min(b.chars().count());
        short >= 4 && a.chars().zip(b.chars()).take_while(|(x, y)| x == y).count() >= short.min(5)
    };
    let amounts = numerals(text, true);
    let exact = |v: f64, (value, shown, rough): &(f64, String, bool)| {
        let far = (v.abs() - value).abs();
        let decimals = shown.split_once('.').map_or(0, |p| p.1.len()) as i32;
        far <= 0.5 * 10f64.powi(-decimals) + 1e-9 || *rough && far <= 0.05 * v.abs()
    };
    for (i, (label, unit, value)) in states[0].iter().enumerate() {
        let here: Vec<f64> = states.iter().map(|s| s[i].2).chain([*value]).filter(|v| v.is_finite()).collect();
        let name: Vec<String> = label.split_whitespace().map(normal).filter(|w| w.chars().count() >= 4).collect();
        let vague = |w: &str| ["after", "before", "hour", "hours", "year", "years", "month", "months", "first", "second", "third", "step"].contains(&w);
        if here.is_empty() || label.chars().any(char::is_numeric) || !name.iter().any(|w| !vague(w))
            || !name.iter().all(|w| plain.iter().any(|p| same(w, p)))
            || amounts.iter().any(|a| here.iter().any(|v| exact(*v, a) || exact(*v * 100., a)))
        {
            continue;
        }
        let mut wrong = None;
        for (at, word) in words.iter().enumerate() {
            let next = plain.get(at + 1).map(String::as_str).unwrap_or("");
            for a in numerals(word, false) {
                let in_unit = if unit.is_empty() {
                    a.0.fract() == 0. && here.iter().all(|v| v.fract() == 0. && v.abs() <= 1000.) && name.iter().any(|w| same(w, next))
                } else {
                    let symbol = !unit.chars().any(char::is_alphanumeric);
                    symbol && (word.contains(unit.as_str()) || words.get(at + 1).is_some_and(|w| w.starts_with(unit.as_str())))
                        || !symbol && (next == normal(unit) || same(next, &normal(unit)))
                };
                // A count of things is exact: a price of 4.50 says nothing about 4 boards.
                let known = vouched.0.iter().any(|k| {
                    if unit.is_empty() { (k.abs() - a.0).abs() < 1e-9 } else { exact(*k, &(a.0, a.1.clone(), false)) }
                });
                if in_unit && !known {
                    wrong = Some(a.1);
                }
            }
        }
        if let Some(amount) = wrong {
            bad.push(format!("{place} says {amount}, but on the board \"{label}\" is {}{}{unit}. Work it out again and make the words and the numbers agree",
                shown(here[here.len() - 2]), if unit.is_empty() { "" } else { " " }));
        }
    }
}

fn check_numbers(
    bad: &mut Vec<String>,
    context: Option<&Context>,
    known: &Known,
    place: &str,
    text: &str,
    here: &str,
) {
    if context.is_none() {
        return;
    }
    {
        for n in unconfirmed(known, text) {
            bad.push(format!(
                "{place} says {}, which is not in the document and is not a number on the board. Correct it, or add it to numbers with a formula.{here}",
                n.1
            ));
        }
    }
}

/// How far a slider or a plot may go around the values the lesson uses.
fn span(all: &[f64], percent: bool, whole: bool) -> (f64, f64) {
    let lo = all.iter().copied().fold(f64::INFINITY, f64::min);
    let hi = all.iter().copied().fold(f64::NEG_INFINITY, f64::max);
    let (mut from, mut to) = if hi > lo {
        (lo - 0.25 * (hi - lo), hi + 0.25 * (hi - lo))
    } else if hi == 0. {
        (0., 10.)
    } else {
        (hi - 0.75 * hi.abs(), hi + hi.abs())
    };
    if lo >= 0. {
        from = from.max(0.);
    }
    if percent && lo >= 0. && hi <= 100. {
        to = to.min(100.);
    }
    if whole {
        (from, to) = (from.ceil().min(lo), to.ceil().max(hi));
        if lo >= 1. {
            from = from.max(1.);
        }
    } else {
        let grid = nice((to - from) / 100.);
        (from, to) = (((from / grid).round() * grid).min(lo), ((to / grid).round() * grid).max(hi));
    }
    (from, to)
}
fn nice(raw: f64) -> f64 {
    let base = 10f64.powf(raw.abs().max(1e-12).log10().floor());
    let share = raw / base;
    base * if share <= 1. { 1. } else if share <= 2. { 2. } else if share <= 5. { 5. } else { 10. }
}

/// One quiet sound per step at most, for the change that matters.
fn effects<'a>(events: impl Iterator<Item = (&'a str, usize, &'a Value)>) -> Vec<Value> {
    let mut best: BTreeMap<usize, (u8, Value)> = BTreeMap::new();
    for (id, step, body) in events {
        let (rank, sound, gain) = match (body["op"].as_str(), body["as"].as_str()) {
            (Some("remove"), _) => (6, "erase", 0.7),
            (Some("mark"), Some("bad")) => (6, "landing", 0.5),
            (Some("draw"), _) => (5, "pencil", 0.48),
            (Some("set"), _) => (4, "dial", 0.7),
            (Some("send"), _) => (3, "sweep", 0.45),
            (Some("mark"), Some("good")) | (Some("note"), _) => (2, "stamp", 0.85),
            (Some("show"), _) | (Some("mark"), Some("new")) => (1, "pop", 0.55),
            (Some("focus" | "underline"), _) => (0, "tap", 0.45),
            _ => continue,
        };
        if best.get(&step).is_none_or(|b| b.0 < rank) {
            let when = if sound == "pencil" { "during" } else { "start" };
            best.insert(step, (rank, json!({"event":id,"sound":sound,"when":when,"gain":gain})));
        }
    }
    best.into_values().map(|b| b.1).collect()
}

/// The form a model fills in. Fields are in the order they should be thought
/// about: facts and objects first, then the words and what they change.
pub fn form(depth: &str, pictures: bool) -> Value {
    let id = json!({"type":"string","pattern":"^[a-zA-Z][a-zA-Z0-9_]{0,23}$"});
    let text = |most: usize| json!({"type":"string","minLength":1,"maxLength":most});
    let maybe = |most: usize| json!({"type":"string","maxLength":most});
    let object = |fields: Value| {
        let names: Vec<String> = fields.as_object().unwrap().keys().cloned().collect();
        json!({"type":"object","properties":fields,"required":names,"additionalProperties":false})
    };
    let one = |word: &str| json!({"type":"string","enum":[word]});
    let list = |item: Value, least: usize, most: usize| json!({"type":"array","minItems":least,"maxItems":most,"items":item});
    let mut views = vec![
        object(json!({"kind":one("formula"),"id":id,"number":id})),
        object(json!({"kind":one("plot"),"id":id,"x":id,"y":id})),
        object(json!({"kind":one("bars"),"id":id,"numbers":list(id.clone(),1,6)})),
        object(json!({"kind":one("table"),"id":id,"head":list(text(over(48)),2,5),"rows":list(list(text(over(48)),2,5),1,7)})),
        object(json!({"kind":one("quote"),"id":id,"page":{"type":"integer","minimum":1},"quote":text(600)})),
    ];
    if pictures {
        let item = object(json!({"id":id,"asset":{"type":"string","enum":crate::assets::names()},
            "label":text(60),"at":text(50),"drive":maybe(24)}));
        views.push(object(json!({"kind":one("picture"),"id":id,"idea":text(300),"items":list(item,1,6)})));
        let part=object(json!({"id":id,"label":text(over(40)),
            "shape":{"type":"string","enum":crate::assembly::SHAPES},
            "color":{"type":"string","enum":crate::assembly::COLORS},
            "joint":{"type":"string","enum":crate::assembly::JOINTS},"parent":maybe(24),
            "x":{"type":"number"},"y":{"type":"number"},"w":{"type":"number"},"h":{"type":"number"},"travel":{"type":"number"}}));
        views.push(object(json!({"kind":one("assembly"),"id":id,"drive":id,"parts":list(part,2,12)})));
    }
    let target = json!({"type":"string","pattern":"^[a-zA-Z][a-zA-Z0-9_]{0,23}(\\.[1-7])?$"});
    let on = text(60);
    let change = |op: &str, more: Value| {
        let mut fields = json!({"on":on,"op":one(op),"what":target});
        fields.as_object_mut().unwrap().extend(more.as_object().unwrap().clone());
        object(fields)
    };
    let changes = json!({"anyOf":[
        change("show", json!({})),
        change("draw", json!({})),
        change("send", json!({"text":maybe(over(MESSAGE)),"back":{"type":"boolean"}})),
        change("set", json!({"to":{"type":"number"}})),
        change("mark", json!({"as":{"type":"string","enum":["good","bad","new","plain"]}})),
        change("note", json!({"text":text(over(NOTE))})),
        change("remove", json!({})),
        change("focus", json!({})),
        change("underline", json!({"text":text(120)})),
    ]});
    let number = json!({"anyOf":[
        object(json!({"id":id,"label":text(over(32)),"unit":maybe(14),"is":{"type":"string","enum":["document","example"]},"value":{"type":"number"}})),
        object(json!({"id":id,"label":text(over(32)),"unit":maybe(14),"is":one("calculated"),"formula":text(160)})),
    ]});
    let mut schema = object(json!({
        "goal":text(400),
        "title":text(100),
        "numbers":list(number,0,10),
        "layout":{"type":"string","enum":["row","cycle","stack","hub","sides"]},
        "things":list(object(json!({"id":id,"label":text(over(LABEL)),"icon":{"type":"string","enum":ICONS.as_slice()},"note":maybe(over(NOTE)),"side":maybe(over(24))})),0,8),
        "links":list(object(json!({"id":id,"from":id,"to":id,"label":maybe(over(LABEL))})),0,12),
        "views":list(json!({"anyOf":views}),0,3),
        "steps":list(object(json!({"say":text(340),"do":list(changes,0,6)})),0,most_steps(depth)),
        "answer":text(900),
        "source":{"anyOf":[object(json!({"page":{"type":"integer","minimum":1},"quote":text(600)})),{"type":"null"}]},
        "next":list(text(140),0,3),
    }));
    if pictures {
        schema["properties"]["things"]["description"] = json!(
            "Map nodes only. Use [] for an illustrated scene. Declare illustrated objects once in picture.items."
        );
        schema["properties"]["links"]["description"] = json!(
            "Connections between map nodes. Use [] for an illustrated scene."
        );
    }
    schema
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn effects_pick_one_action_per_step_and_only_loop_drawing() {
        let events = [
            ("a", 0, json!({"op":"focus"})),
            ("b", 0, json!({"op":"show"})),
            ("c", 1, json!({"op":"draw"})),
            ("d", 1, json!({"op":"set"})),
            ("e", 2, json!({"op":"set"})),
            ("f", 3, json!({"op":"remove"})),
            ("g", 4, json!({"op":"mark","as":"good"})),
            ("h", 5, json!({"op":"mark","as":"plain"})),
        ];
        let cues = effects(events.iter().map(|(id, step, event)| (*id, *step, event)));
        let sounds: Vec<_> = cues.iter().map(|c| c["sound"].as_str().unwrap()).collect();
        assert_eq!(sounds, ["pop", "pencil", "dial", "erase", "stamp"]);
        for cue in cues {
            assert_eq!(cue["when"] == "during", cue["sound"] == "pencil");
        }
    }

    fn savings_ctx() -> Context {
        Context {
            pages: vec![
                "A savings account earns 20% interest compounded annually. The initial deposit is EGP 1,000. After three years the balance is EGP 1,728.".into(),
            ],
            question: "How does compound interest grow 1,000 EGP over 3 years?".into(),
            seen: String::new(),
            pictures: false,
            depth: "quick".into(),
        }
    }

    #[test]
    fn compiles_math_board_with_derived_numbers_and_views() {
        let board = json!({
            "goal": "Show compound growth on 1,000 EGP at 20% over 3 years.",
            "title": "Compound interest over 3 years",
            "numbers": [
                {"id":"deposit","label":"Deposit","unit":"EGP","is":"document","value":1000},
                {"id":"rate","label":"Annual rate","unit":"%","is":"document","value":20},
                {"id":"years","label":"Years","unit":"yr","is":"document","value":1},
                {"id":"balance","label":"Balance","unit":"EGP","is":"calculated","formula":"deposit * (1 + rate / 100)^years"}
            ],
            "layout": "row",
            "things": [
                {"id":"acct","label":"Savings account","icon":"bank","note":"1,000 EGP","side":""}
            ],
            "links": [],
            "views": [
                {"kind":"formula","id":"eq","number":"balance"},
                {"kind":"plot","id":"growth","x":"years","y":"balance"},
                {"kind":"bars","id":"cmp","numbers":["deposit","balance"]}
            ],
            "steps": [
                {"say":"Start with 1,000 EGP earning 20% each year, reaching 1,200 after year 1.","do":[
                    {"on":"1,000","op":"focus","what":"acct"}
                ]},
                {"say":"By year 3, interest on earlier interest brings the balance to 1,728 EGP.","do":[
                    {"on":"year 3","op":"set","what":"years","to":3},
                    {"on":"1,728","op":"mark","what":"balance","as":"good"}
                ]}
            ],
            "answer": "Compounding 1,000 EGP at 20% annually grows to 1,200, 1,440, and 1,728 EGP after 3 years.",
            "source": {"page": 1, "quote": "After three years the balance is EGP 1,728."},
            "next": ["What happens after 6 years?"]
        });
        let unit = compile(board, Some(&savings_ctx()), false).unwrap();
        assert_eq!(unit["drawing"]["composition"], NAME);
        assert_eq!(unit["drawing"]["views"].as_array().unwrap().len(), 4); // map + 3 views
        assert_eq!(unit["drawing"]["events"].as_array().unwrap().len(), 3);
        assert!(!unit["drawing"]["effects"].as_array().unwrap().is_empty());
        assert_eq!(unit["source"]["page"], 1);
    }

    #[test]
    fn compiles_process_board_with_send_remove_table_and_quote_underline() {
        let ctx = Context {
            pages: vec![
                "Signing out deletes the record on the server. If the record is missing, the server answers 401. The cookie may stay in the browser, but it no longer opens anything.".into(),
            ],
            question: "Why does the cookie fail after sign-out?".into(),
            seen: String::new(),
            pictures: false,
            depth: "quick".into(),
            ..Default::default()
        };
        let board = json!({
            "goal": "Show why the browser cookie stops working after sign-out.",
            "title": "Why the old cookie fails",
            "numbers": [],
            "layout": "sides",
            "things": [
                {"id":"browser","label":"Browser","icon":"browser","note":"Holds cookie","side":"Client"},
                {"id":"server","label":"Server","icon":"server","note":"Stores session","side":"Server"},
                {"id":"record","label":"Session record","icon":"key","note":"Active","side":"Server"}
            ],
            "links": [
                {"id":"req","from":"browser","to":"server","label":"Cookie lookup"}
            ],
            "views": [
                {"kind":"table","id":"states","head":["Step","Cookie","Record"],"rows":[["Signed in","Present","Present"],["Signed out","Present","Deleted"]]},
                {"kind":"quote","id":"q1","page":1,"quote":"Signing out deletes the record on the server."}
            ],
            "steps": [
                {"say":"Signing out deletes the record on the server while the cookie stays.","do":[
                    {"on":"deletes","op":"remove","what":"record"},
                    {"on":"record","op":"underline","what":"q1","text":"deletes the record"}
                ]},
                {"say":"On the next request the browser sends the cookie and the server rejects it.","do":[
                    {"on":"sends","op":"send","what":"req","text":"Session ID","back":false},
                    {"on":"rejects","op":"send","what":"req","text":"401","back":true},
                    {"on":"rejects","op":"mark","what":"states.2","as":"bad"}
                ]}
            ],
            "answer": "Sign-out removes only the server's session record, so the old browser cookie no longer matches.",
            "source": {"page": 1, "quote": "Signing out deletes the record on the server."},
            "next": []
        });
        let unit = compile(board, Some(&ctx), false).unwrap();
        let events = unit["drawing"]["events"].as_array().unwrap();
        assert_eq!(events.len(), 5);
        assert!(events.iter().any(|e| e["op"] == "underline" && e["words"] == json!([2, 4])));
        assert!(events.iter().any(|e| e["op"] == "mark" && e["target"] == "states.2"));
    }

    #[test]
    fn supports_words_only_follow_up_and_rejects_hallucinated_numbers() {
        let ctx = Context { depth: "follow-up".into(), ..savings_ctx() };
        let words = json!({"goal":"Confirm rate","title":"Interest rate","numbers":[],"layout":"row","things":[],"links":[],"views":[],"steps":[],
            "answer":"Yes, the annual rate is 20%.","source":null,"next":[]});
        // The first lesson on a document is always drawn, unless nothing else worked.
        assert!(compile(words.clone(), Some(&savings_ctx()), false).unwrap_err()[0].contains("needs a drawing"));
        assert!(compile(words, Some(&savings_ctx()), true).is_ok());
        let ok = compile(json!({
            "goal": "Confirm rate",
            "title": "Interest rate",
            "numbers": [],
            "layout": "row",
            "things": [],
            "links": [],
            "views": [],
            "steps": [],
            "answer": "Yes, the annual rate is 20%.",
            "source": {"page": 1, "quote": "20% interest compounded annually"},
            "next": []
        }), Some(&ctx), false).unwrap();
        assert!(ok.get("drawing").is_none());

        let bad = compile(json!({
            "goal": "Wrong number",
            "title": "Bad math",
            "numbers": [],
            "layout": "row",
            "things": [],
            "links": [],
            "views": [],
            "steps": [],
            "answer": "After three years you have 9,999 EGP.",
            "source": null,
            "next": []
        }), Some(&ctx), false);
        assert!(bad.is_err());
        assert!(bad.unwrap_err().iter().any(|e| e.contains("9,999")));
    }

    #[test]
    fn arabic_phrases_and_numerals_match_cleanly() {
        let ctx = Context {
            pages: vec!["الإيداع الأولي ١٠٠٠ جنيه بمعدل ٢٠٪ سنوياً.".into()],
            question: "اشرح الفائدة".into(),
            seen: String::new(),
            pictures: false,
            depth: "quick".into(),
        };
        let board = json!({
            "goal": "شرح الفائدة",
            "title": "الإيداع والفائدة",
            "numbers": [
                {"id":"dep","label":"الإيداع","unit":"EGP","is":"document","value":1000}
            ],
            "layout": "row",
            "things": [
                {"id":"bank","label":"البنك","icon":"bank","note":"1,000 EGP","side":""}
            ],
            "links": [],
            "views": [],
            "steps": [
                {"say":"نبدأ بمبلغ ١٠٠٠ جنيه في البنك بمعدل 20%.","do":[
                    {"on":"البنك","op":"focus","what":"bank"}
                ]}
            ],
            "answer": "نبدأ بمبلغ 1,000 جنيه بمعدل 20%.",
            "source": null,
            "next": []
        });
        assert!(compile(board, Some(&ctx), false).is_ok());
    }

    #[test]
    fn a_quote_that_stops_a_few_words_early_is_finished() {
        let page = "If the bank declines, the terminal shows \"Try another card\". Rate: 2.5 percent a year. A very long sentence keeps going far beyond what anyone would call a few missing words here.\nTitle\nBody";
        let find = |q: &str| find_quote(page, q).unwrap();
        assert_eq!(find("If the bank declines, the terminal shows"), "If the bank declines, the terminal shows \"Try another card\".");
        assert_eq!(find("rate: 2"), "Rate: 2.5 percent a year.");
        assert_eq!(find("Rate: 2.5 percent a year."), "Rate: 2.5 percent a year.");
        assert_eq!(find("A very long sentence"), "A very long sentence");
        assert_eq!(find("Title"), "Title");
        assert_eq!(find("shows 'Try another card'"), "shows \"Try another card\".");
        assert_eq!(find_quote("هل يعود المال؟ نعم", "هل يعود").unwrap(), "هل يعود المال؟");
    }

    fn battery(steps: Value) -> Value {
        json!({"title":"Battery","numbers":[
                {"id":"start","label":"Start","unit":"Wh","is":"example","value":80},
                {"id":"rate","label":"Loss","unit":"%","is":"example","value":20},
                {"id":"h1","label":"After 1 h","unit":"Wh","is":"calculated","formula":"start*(1-rate/100)"},
                {"id":"h2","label":"After 2 h","unit":"Wh","is":"calculated","formula":"h1*(1-rate/100)"},
                {"id":"h3","label":"After 3 h","unit":"Wh","is":"calculated","formula":"h2*(1-rate/100)"}],
            "things":[{"id":"battery","label":"Battery"},{"id":"lamp","label":"Lamp"}],
            "links":[{"id":"power","from":"battery","to":"lamp","label":"powers"}],
            "views":[{"kind":"formula","id":"calc","number":"h3"}],"steps":steps,"answer":"It fades."})
    }

    #[test]
    fn text_that_was_cut_off_never_reaches_the_reader() {
        let cut = "Each tick removes 20 % of what's left, not 20 % of the full charge it st";
        let mut r = battery(json!([{"say":"The battery powers the lamp.","do":[{"op":"send","what":"power","text":cut,"on":"powers"},{"op":"note","what":"lamp","text":cut,"on":"lamp"}]}]));
        r["things"][0]["note"] = json!(cut);
        let problems = compile(r.clone(), None, false).unwrap_err().join("; ");
        for part in ["the note under battery is too long", "step 1: the note"] {
            assert!(problems.contains(part), "{part}: {problems}");
        }
        // The last attempt leaves such a text out instead of showing half of it.
        let kept = compile(r.clone(), None, true).unwrap();
        let shown = json!([kept["drawing"]["subject"], kept["drawing"]["events"]]).to_string();
        assert!(!shown.contains("Each tick"), "{shown}");
        r["things"][0]["note"] = json!("Loses 20 % of what is left every hour");
        r["steps"][0]["do"] = json!([{"op":"send","what":"power","text":"20% of 51.2 = 10.24 Wh gone","on":"powers"}]);
        assert!(compile(r, None, false).unwrap()["drawing"].to_string().contains("10.24 Wh gone"));
        // The form lets a model finish what this check then measures.
        let form = form("quick", true);
        assert_eq!(form["properties"]["things"]["items"]["properties"]["note"]["maxLength"], over(NOTE));
    }

    #[test]
    fn numbers_the_voice_points_at_get_a_place_on_the_board() {
        let steps = json!([
            {"say":"The battery starts full.","do":[{"op":"draw","what":"battery","on":"battery"},{"op":"set","what":"start","to":80,"on":"full"}]},
            {"say":"After one hour 64 is left.","do":[{"op":"set","what":"h1","to":64,"on":"64"}]},
            {"say":"After two hours 51.2 is left.","do":[{"op":"show","what":"h2","on":"51.2"}]},
            {"say":"After three hours 40.96 is left.","do":[{"op":"mark","what":"h3","as":"good","on":"40.96"},{"op":"mark","what":"calc","as":"good","on":"left"}]}]);
        let unit = compile(battery(steps), None, false).unwrap();
        let d = &unit["drawing"];
        assert_eq!(d["views"].as_array().unwrap().last().unwrap(), &json!({"id":"amounts","kind":"bars@1","numbers":["h1","h2","h3"]}));
        let ops: Vec<String> = d["events"].as_array().unwrap().iter().map(|e| format!("{} {} {}", e["at"][0], e["op"].as_str().unwrap(), e["target"].as_str().unwrap())).collect();
        // Setting the start to 80 again is left out, and whole views are focused instead of marked.
        assert_eq!(ops, ["0 draw battery", "1 show amounts", "1 focus h1", "2 focus h2", "3 mark h3", "3 focus calc"]);
        // A wrong result is still a mistake, and so is a number with the wrong value.
        let wrong = battery(json!([{"say":"After one hour 60 is left.","do":[{"op":"set","what":"h1","to":60,"on":"60"}]}]));
        assert!(compile(wrong, None, false).unwrap_err().join(" ").contains("calculated numbers follow"));
        // One result alone gets its formula. A number that is on the board needs nothing.
        let views = |what: &str| {
            let r = battery(json!([{"say":"Look at the result here.","do":[{"op":"focus","what":what,"on":"result"}]}]));
            compile(r, None, false).unwrap()["drawing"]["views"].as_array().unwrap().iter().map(|v| v["id"].as_str().unwrap().to_owned()).collect::<Vec<_>>()
        };
        assert_eq!(views("h1"), ["map", "calc", "amounts"]);
        assert_eq!(views("h3"), ["map", "calc"]);
        assert_eq!(views("rate"), ["map", "calc"]);
    }

    #[test]
    fn a_view_and_its_main_part_may_share_a_name() {
        let r = json!({"title":"Tank","answer":"It fills.","numbers":[{"id":"time","label":"Time","unit":"min","is":"example","value":0}],
            "views":[{"kind":"assembly","id":"tank","drive":"time","parts":[
                {"id":"tank","label":"Tank","shape":"tank","color":"steel","joint":"fill","parent":"","x":0,"y":0,"w":100,"h":120,"travel":0},
                {"id":"ball","label":"Ball","shape":"disc","color":"coral","joint":"slideY","parent":"tank","x":0,"y":50,"w":14,"h":14,"travel":-110}]}],
            "steps":[{"say":"Here is the tank.","do":[{"op":"show","what":"tank","on":"tank"},{"op":"focus","what":"tank","on":"tank"}]},{"say":"It fills up.","do":[{"op":"set","what":"time","to":40,"on":"fills"}]}]});
        let d = compile(r, None, false).unwrap()["drawing"].clone();
        assert_eq!((&d["views"][0]["id"], &d["events"][0]["target"], &d["events"][1]["target"]), (&json!("tank_view"), &json!("tank_view"), &json!("tank")));
    }

    #[test]
    fn an_object_listed_as_a_card_too_is_drawn_once() {
        let mut r = json!({"title":"Gears","answer":"They turn.","numbers":[{"id":"turn","label":"Turn","unit":"°","is":"example","value":0}],
            "things":[{"id":"driver","label":"Driver"},{"id":"driven","label":"Driven"}],"links":[{"id":"l","from":"driver","to":"driven","label":"turns"}],
            "views":[{"kind":"assembly","id":"m","drive":"turn","parts":[
                {"id":"driver","label":"Driver","shape":"gear","color":"blue","joint":"rotate","parent":"","x":0,"y":0,"w":12,"h":12,"travel":90},
                {"id":"driven","label":"Driven","shape":"gear","color":"coral","joint":"mesh","parent":"driver","x":0,"y":0,"w":24,"h":24,"travel":0}]}],
            "steps":[{"say":"The driver turns the other gear.","do":[{"op":"set","what":"turn","to":90,"on":"turns"},{"op":"note","what":"driven","text":"Half as far","on":"gear"}]}]});
        let d = compile(r.clone(), None, false).unwrap()["drawing"].clone();
        assert_eq!(d["views"].as_array().unwrap().len(), 1);
        assert_eq!((&d["events"][1]["op"], &d["events"][1]["target"]), (&json!("focus"), &json!("driven")));
        // The same with other ids, and a message along an arrow that the motion replaces.
        r["things"] = json!([{"id":"a","label":"driver"},{"id":"b","label":"Driven"}]);
        r["links"] = json!([{"id":"l","from":"a","to":"b","label":"turns"}]);
        r["steps"][0]["do"] = json!([{"op":"send","what":"l","text":"","on":"turns"},{"op":"set","what":"turn","to":90,"on":"turns"},{"op":"focus","what":"b","on":"gear"}]);
        let d = compile(r, None, false).unwrap()["drawing"].clone();
        let targets: Vec<&str> = d["events"].as_array().unwrap().iter().map(|e| e["target"].as_str().unwrap()).collect();
        assert_eq!((targets, d["views"].as_array().unwrap().len()), (vec!["turn", "driven"], 1));
    }

    #[test]
    fn numbers_may_have_spaces_between_thousands() {
        let read = |t: &str, joined| numerals(t, joined).into_iter().map(|n| n.0).collect::<Vec<_>>();
        assert_eq!(read("It costs €42 000 a year, or 1\u{202f}234\u{a0}567.5 in all.", true), [42000., 1234567.5]);
        assert_eq!(read("In 2024 500 people paid 12 30 times.", true), [2024., 500., 12., 30.]);
        let pay = |page: &str, say: &str| {
            let ctx = Context { pages: vec![page.into()], depth: "quick".into(), ..Default::default() };
            compile(json!({"title":"Pay","answer":say,"numbers":[{"id":"pay","label":"Pay","unit":"€","is":"document","value":42000},{"id":"month","label":"Month","unit":"€","is":"calculated","formula":"pay/12"}],
                "views":[{"kind":"formula","id":"f","number":"month"}],"steps":[{"say":say,"do":[{"op":"focus","what":"f","on":"month"}]}]}), Some(&ctx), false)
        };
        assert!(pay("The salary is €42 000 per year.", "Divide 42,000 by 12 to get 3 500 a month.").is_ok());
        assert!(pay("The salary is €42 000 per year.", "Divide 42,000 by 12 to get 3 900 a month.").is_err());
        assert!(pay("Room 42 000 has seats.", "Room 42 has 000 seats this month.").is_ok());
    }

    #[test]
    fn the_last_attempt_keeps_what_is_right() {
        let steps = json!([{"say":"The battery powers the lamp.","do":[{"op":"send","what":"power","on":"powers"},{"op":"focus","what":"mix","on":"lamp"}]}]);
        let mut r = battery(steps);
        r["views"] = json!([{"kind":"formula","id":"calc","number":"h3"},{"kind":"bars","id":"mix","numbers":["start","rate"]}]);
        assert!(compile(r.clone(), None, false).unwrap_err().join(" ").contains("same unit"));
        let d = compile(r.clone(), None, true).unwrap()["drawing"].clone();
        assert_eq!((d["views"].as_array().unwrap().len(), d["events"].as_array().unwrap().len()), (2, 1));
        // The objects of a picture that is left out go with it, or the lesson cannot open.
        let mut scene = r.clone();
        scene["views"] = json!([{"kind":"formula","id":"calc","number":"h3"},{"kind":"picture","id":"room","idea":"A lift","items":[{"id":"base","asset":"custom","label":"Lift frame","at":"floor","drive":""},{"id":"arm","asset":"custom","label":"Steel arm","at":"base.top","drive":""}]}]);
        scene["steps"][0]["do"] = json!([{"op":"send","what":"power","on":"powers"},{"op":"draw","what":"arm","on":"lamp"},{"op":"focus","what":"cycle","on":"battery"}]);
        assert!(compile(scene.clone(), None, false).unwrap_err()[0].contains("not in the asset list. Leave the picture out"));
        let d = compile(scene, None, true).unwrap()["drawing"].clone();
        let targets: Vec<&str> = d["events"].as_array().unwrap().iter().map(|e| e["target"].as_str().unwrap()).collect();
        assert_eq!(targets, ["map", "power"]);
        // With nothing left to draw, a checked answer in words is still worth having.
        r["things"] = json!([]);
        r["links"] = json!([]);
        r["views"].as_array_mut().unwrap().remove(0);
        let ctx = Context { pages: vec!["A battery holds 80 Wh and loses 20% an hour.".into()], depth: "quick".into(), ..Default::default() };
        r["answer"] = json!("It drops to 64 Wh after an hour.");
        let words = compile(r.clone(), Some(&ctx), true).unwrap();
        assert!(words.get("drawing").is_none() && words["answer"] == r["answer"]);
        r["answer"] = json!("It drops to 617 Wh after an hour.");
        assert!(compile(r, Some(&ctx), true).is_err());
    }

    #[test]
    fn a_middle_step_does_not_vouch_for_a_difference() {
        let ctx = Context { pages: vec!["Dowels are 30 cm long. The bar is 300 cm. Each cut loses 0.2 cm.".into()], question: "How many dowels?".into(), ..Default::default() };
        let bar = |answer: &str, lenient: bool| {
            compile(json!({"title":"Dowels","answer":answer,
                "numbers":[{"id":"bar","label":"Bar","unit":"cm","is":"document","value":300},{"id":"d","label":"Dowel","unit":"cm","is":"document","value":30},{"id":"k","label":"Kerf","unit":"cm","is":"document","value":0.2},
                    {"id":"nine","label":"Used for nine","unit":"cm","is":"calculated","formula":"9*d+8*k"},{"id":"ten","label":"Used for ten","unit":"cm","is":"calculated","formula":"10*d+9*k"}],
                "things":[],"links":[],"views":[{"kind":"formula","id":"f","number":"nine"},{"kind":"formula","id":"t","number":"ten"}],
                "steps":[{"say":"Nine dowels use 271.6 cm.","do":[{"op":"focus","what":"f","on":"dowels"}]},{"say":"Ten would use 301.8 cm.","do":[{"op":"focus","what":"t","on":"Ten"}]}]}), Some(&ctx), lenient)
        };
        assert!(bar("Nine fit, with 28.4 cm left over.", false).is_ok());
        assert!(bar("Ten dowels need 298.2 cm.", false).unwrap_err()[0].contains("298.2"));
        assert_eq!(bar("Ten dowels need 298.2 cm.", true).unwrap()["unchecked"], json!(["298.2"]));
    }

    #[test]
    fn the_voice_cannot_disagree_with_the_board() {
        let ctx = Context { pages: vec!["A shelf is 120 cm long. Boards are 30 cm long and need 2 cm of overlap at each joint. A board costs €4.50.".into()], depth: "quick".into(), ..Default::default() };
        let shelf = |last: &str, answer: &str, lenient: bool| {
            compile(json!({"title":"Shelf","answer":answer,"numbers":[
                {"id":"shelf","label":"Shelf length","unit":"cm","is":"document","value":120},{"id":"board","label":"Board length","unit":"cm","is":"document","value":30},
                {"id":"overlap","label":"Overlap per joint","unit":"cm","is":"document","value":2},{"id":"price","label":"Price per board","unit":"€","is":"document","value":4.5},
                {"id":"boards","label":"Boards needed","unit":"","is":"calculated","formula":"ceil((shelf-overlap)/(board-overlap))"},
                {"id":"total","label":"Total cost","unit":"€","is":"calculated","formula":"boards*price"}],
                "views":[{"kind":"formula","id":"f","number":"boards"},{"kind":"formula","id":"t","number":"total"}],
                "steps":[{"say":"Each extra board adds 28 cm.","do":[{"op":"focus","what":"f","on":"board"}]},{"say":last,"do":[{"op":"focus","what":"t","on":"board"}]}]}), Some(&ctx), lenient)
        };
        let good = "At €4.50 per board, 5 boards bring the total cost to €22.50.";
        assert_eq!(shelf(good, "You need 5 boards, so it costs €22.50.", false).err(), None);
        assert_eq!(shelf("One board costs €4.50, and the total cost comes from all of them.", "You need 5 boards.", false).err(), None);
        // Qwen really taught this. No other check minds a small number.
        let wrong = shelf("At €4.50 per board, the total cost is €18.00.", "You need 4 boards.", false).unwrap_err().join(" ");
        assert!(wrong.contains("step 2 says 18.00, but on the board \"Total cost\" is 22.5 €"), "{wrong}");
        assert!(wrong.contains("answer says 4, but on the board \"Boards needed\" is 5."), "{wrong}");
        // Not even the last attempt may teach it, unless the answer in words is right.
        assert!(shelf("At €4.50 per board, the total cost is €18.00.", "You need 4 boards.", true).is_err());
        assert!(shelf("At €4.50 per board, the total cost is €18.00.", "You need 5 boards.", true).unwrap().get("drawing").is_none());
        // What nobody could confirm is named on the last attempt.
        let unsure = shelf("At €4.50 per board, 777 people could buy one.", "You need 5 boards.", true).unwrap();
        assert_eq!((&unsure["unchecked"], shelf(good, "You need 5 boards.", true).unwrap().get("unchecked")), (&json!(["777"]), None));
    }

    #[test]
    fn a_cue_that_is_nearly_in_the_sentence_still_lands_on_its_words() {
        let near = tidy::near_phrase;
        assert_eq!(near("Here is a pulley with a weight hanging on each side.", "weight on each side", 0), Some((6, 10)));
        let say = "The loss shrinks each hour—16, then 12.8, then 10.24—because less is left.";
        assert_eq!((near(say, "16", 0), near(say, "10.24", 5)), (Some((4, 4)), Some((8, 8))));
        assert_eq!(near("The arm turns.", "arm swings", 0), None);
        assert_eq!(near("The arm is held and it slowly but surely turns.", "arm turns", 0), None);
        assert_eq!(near("The arm turns.", "", 0), None);
    }

    #[test]
    fn schema_preserves_key_order_and_pictures_flag() {
        let plain = form("detailed", false);
        let keys: Vec<&String> = plain["properties"].as_object().unwrap().keys().collect();
        assert_eq!(keys, ["goal","title","numbers","layout","things","links","views","steps","answer","source","next"]);
        let view_kinds = plain["properties"]["views"]["items"]["anyOf"].as_array().unwrap().len();
        let with_pic = form("detailed", true)["properties"]["views"]["items"]["anyOf"].as_array().unwrap().len();
        assert_eq!(with_pic, view_kinds + 2);
    }
}
