//! What a board says, next to the passages of the original document that can
//! settle it. The teacher answers questions, and everything it is asked and
//! everything that follows from its answers is decided here:
//!
//! 1. A quick look at every claim. Most are supported by a quote and are done.
//! 2. A closer look at each doubted claim, part by part.
//! 3. Before a part is called wrong: does the quote really rule it out?
//!
//! A quote only counts when its words are in the document. The teacher then words
//! the doubted statements again. New words are checked like the old ones, and
//! only kept when they are better.
use super::*;
use std::borrow::Cow;

/// A document this short is read whole. Longer ones are searched for each claim.
const WHOLE: usize = 20_000;
const PASSAGE: usize = 800;
/// Passages for one request.
const ROOM: usize = 22_000;

#[derive(Default, Deserialize)]
#[serde(default)]
pub struct Source {
    /// The original document, not only the part that the teacher was given.
    pub pages: Vec<String>,
    pub question: String,
    /// What the topic is about. Only used to search.
    pub goal: String,
    /// Outside references the teacher was given. They can support, never contradict.
    pub background: String,
    /// Only what the document contradicts is reported, not what is missing in it.
    /// The first topic compares the idea with everyday things, and a teacher that
    /// saw a picture or only some words knows more than there is to read here.
    pub gentle: bool,
    /// How many questions may be asked at the same time.
    pub together: usize,
}
#[derive(Clone, Debug, PartialEq)]
pub struct Claim {
    pub id: String,
    pub text: String,
}
#[derive(Clone, Debug, PartialEq)]
enum Finding {
    /// Supported by a quote, or nothing the document could settle.
    Fine,
    Wrong { part: String, page: usize, quote: String },
    /// `shows` is what the closer look found instead.
    Open { part: String, shows: String },
    /// The teacher did not answer.
    Missed,
}
enum Asked {
    Quick(Vec<Claim>),
    /// With a real quote that already seemed to clash, when there is one.
    Closer(Vec<(Claim, String)>),
    /// The part in doubt, the quote and what the closer look made of it.
    Clash(Claim, [String; 3]),
}
struct Passage {
    page: usize,
    /// The headings above it, and the caption of a table.
    about: String,
    text: String,
    table: bool,
    /// How many pieces back its table starts.
    back: usize,
    terms: HashMap<String, f64>,
    size: f64,
}
/// The document without spaces and marks, and where each letter came from.
struct Page {
    text: String,
    folded: String,
    places: Vec<(usize, usize)>,
}
pub struct Facts {
    source: Source,
    pages: Vec<Page>,
    passages: Vec<Passage>,
    spread: HashMap<String, usize>,
    usual: f64,
    claims: Vec<Claim>,
    asked: Vec<Asked>,
    /// By the words of the claim, so a repaired board only asks about what changed.
    found: HashMap<String, Finding>,
    /// The board as its teacher wrote it.
    board: Value,
    /// What the lesson made up as an example, in words.
    example: String,
    /// New wording for some claims: what they said, what they say, and the words.
    trial: Option<Vec<(Claim, Claim, String)>>,
    /// One round of new words is enough for what is only missing.
    retried: bool,
}

impl Facts {
    pub fn new(source: Source) -> Facts {
        let pages: Vec<Page> = source.pages.iter().chain([&source.background]).map(|p| Page::new(plain(p).into_owned())).collect();
        let mut passages: Vec<Passage> = pages.iter().enumerate().flat_map(|(i, p)| split(i, &p.text)).collect();
        let mut spread: HashMap<String, usize> = HashMap::new();
        for p in &mut passages {
            for (text, weight) in [(&p.text, 1.), (&p.about, 1.5)] {
                for t in terms(text) {
                    p.size += weight;
                    *p.terms.entry(t).or_default() += weight;
                }
            }
            for t in p.terms.keys() {
                *spread.entry(t.clone()).or_default() += 1;
            }
        }
        let usual = passages.iter().map(|p| p.size).sum::<f64>() / passages.len().max(1) as f64;
        Facts { source, pages, passages, spread, usual, claims: vec![], asked: vec![], found: HashMap::new(), board: Value::Null, example: String::new(), trial: None, retried: false }
    }

    /// The document's own words for a quote, or nothing when it is not in there.
    /// Teachers sometimes join two places. Then the longest real part counts, as
    /// long as it is most of the quote.
    pub fn find(&self, quote: &str) -> Option<(usize, &str)> {
        let words: Vec<&str> = quote.split_whitespace().collect();
        let size = |w: &[&str]| fold(&w.concat()).0.chars().count();
        let (mut best, mut from) = (0..0, 0);
        for to in 1..=words.len() {
            while from < to && self.places(&words[from..to]).next().is_none() {
                from += 1;
            }
            if size(&words[from..to]) > size(&words[best.clone()]) {
                best = from..to;
            }
        }
        let part = &words[best];
        if size(part) * 2 < size(&words) {
            return None;
        }
        // "Fog | 121" is a whole answer. The same letters inside other words are not.
        if size(part) >= 12 {
            return self.places(part).next();
        }
        let split = |t: &str| t.split(|c: char| !c.is_alphanumeric()).filter(|w| !w.is_empty()).map(str::to_lowercase).collect::<Vec<_>>();
        let wanted = split(&part.join(" "));
        let short = wanted.len() > 1 && part.iter().any(|w| w.contains(|c: char| c.is_ascii_digit()));
        self.places(part).find(|f| short && (wanted.len() > 2 || f.1.contains('|')) && split(f.1) == wanted)
    }
    fn places(&self, words: &[&str]) -> impl Iterator<Item = (usize, &str)> {
        let wanted = fold(&words.concat()).0;
        self.pages.iter().enumerate().flat_map(move |(i, p)| {
            let found: Vec<usize> = if wanted.is_empty() { vec![] } else { p.folded.match_indices(&wanted).map(|m| m.0).collect() };
            let size = wanted.len();
            found.into_iter().filter_map(move |at| {
                let place = |byte: usize| p.places.get(p.places.partition_point(|x| x.0 <= byte).checked_sub(1)?).map(|x| x.1);
                let last = place(at + size - 1)?;
                let end = last + p.text[last..].chars().next()?.len_utf8();
                // Not half of a longer number or word.
                let inside = |near: Option<char>, edge: Option<char>| near.zip(edge).is_some_and(|(a, b)| a.is_alphanumeric() && b.is_alphanumeric());
                let from = place(at)?;
                let half = inside(p.text[..from].chars().next_back(), p.text[from..].chars().next()) || inside(p.text[end..].chars().next(), p.text[..end].chars().next_back());
                (!half).then(|| (i + 1, &p.text[from..end]))
            })
        })
    }

    /// The best passages for some words. A ranking or a count is usually settled
    /// by a table, so the best table comes along even when prose matches better.
    fn search(&self, words: &str, around: &str) -> Vec<usize> {
        let topic = format!("{} {}", self.source.question, self.source.goal);
        let mut query: HashMap<String, f64> = HashMap::new();
        for (text, weight) in [(topic.as_str(), 0.2), (around, 0.4), (words, 1.)] {
            query.extend(terms(text).into_iter().map(|t| (t, weight)));
        }
        let count = self.passages.len() as f64;
        let mut ranked: Vec<(f64, usize)> = self.passages.iter().enumerate().filter_map(|(i, p)| {
            let score: f64 = query.iter().filter_map(|(t, weight)| {
                let n = *p.terms.get(t)?;
                let rare = (1. + (count - self.spread[t] as f64 + 0.5) / (self.spread[t] as f64 + 0.5)).ln();
                Some(weight * rare * n * 2.2 / (n + 1.2 * (0.4 + 0.6 * p.size / self.usual)))
            }).sum();
            (score > 0.).then_some((score, i))
        }).collect();
        ranked.sort_by(|a, b| b.0.total_cmp(&a.0).then(a.1.cmp(&b.1)));
        let tables = ranked.iter().skip(4).filter(|r| self.passages[r.1].table).take(2);
        // The first rows of a table say the most about what comes first.
        ranked.iter().take(4).chain(tables).flat_map(|r| [r.1, r.1 - self.passages[r.1].back]).collect()
    }

    /// The passages for some claims, best first until the room is full. A claim in
    /// doubt is also searched for clause by clause.
    fn passages(&self, claims: &[(&str, &str)], room: usize, keep: Option<usize>) -> String {
        let mut chosen: Vec<usize> = Vec::new();
        if self.passages.iter().map(|p| p.text.len()).sum::<usize>() <= WHOLE {
            chosen.extend(0..self.passages.len());
        } else {
            let mut found: Vec<Vec<usize>> = Vec::new();
            for (text, doubt) in claims {
                let text = text.split_once(" on the board: ").map_or(*text, |p| p.1);
                found.push(self.search(text, ""));
                if !doubt.is_empty() {
                    found.extend(clauses(doubt).into_iter().chain(clauses(text)).map(|c| self.search(c, text)));
                }
            }
            chosen.extend(keep);
            let mut left = room;
            for rank in 0..12 {
                for i in found.iter().filter_map(|f| f.get(rank)) {
                    let size = self.passages[*i].text.len();
                    if !chosen.contains(i) && size <= left {
                        left -= size;
                        chosen.push(*i);
                    }
                }
            }
            chosen.sort();
        }
        let mut text = String::from("<<<DOCUMENT\n");
        let mut last = None;
        for i in chosen {
            let p = &self.passages[i];
            if last.is_none_or(|l: usize| l + 1 != i || self.passages[l].about != p.about) {
                let place = if p.page < self.source.pages.len() { format!("Page {}", p.page + 1) } else { "Outside reference".into() };
                text += &format!("\n[{place}{}{}]\n", if p.about.is_empty() { "" } else { " · " }, p.about);
            }
            text += &p.text;
            text.push('\n');
            last = Some(i);
        }
        text += "DOCUMENT>>>\n\n";
        if !self.source.question.trim().is_empty() {
            text += &format!("The learner asked: {}\n\n", self.source.question.trim());
        }
        text
    }

    /// The first questions about a board, or nothing when all of it is settled.
    pub fn start(&mut self, unit: &Value, board: Value) -> Vec<Value> {
        self.board = board;
        self.claims = claims(unit);
        self.trial = None;
        self.found.retain(|_, f| *f != Finding::Missed);
        self.example = made_up(unit);
        self.quick(self.claims.clone())
    }
    /// Questions about new wording for some claims of a board.
    pub fn retry(&mut self, changes: &Value) -> Vec<Value> {
        let tried: Vec<(Claim, Claim, String)> = changes.as_object().into_iter().flatten().filter_map(|(id, text)| {
            let old = self.claims.iter().find(|c| c.id == *id)?.clone();
            let text = text.as_str()?.trim();
            let mut copy = self.board.clone();
            let new = reword(&mut copy, id, text)?;
            (new != old.text).then(|| (old, Claim { id: id.clone(), text: new }, text.to_owned()))
        }).collect();
        let new = tried.iter().map(|t| t.1.clone()).collect();
        self.trial = Some(tried);
        self.retried = true;
        self.quick(new)
    }
    fn quick(&mut self, claims: Vec<Claim>) -> Vec<Value> {
        self.asked.clear();
        let open: Vec<Claim> = claims.into_iter().filter(|c| !self.found.contains_key(&c.text)).collect();
        if open.is_empty() || self.passages.is_empty() {
            return Vec::new();
        }
        let groups = open.len().div_ceil(4).min(self.source.together.max(1));
        let each = open.len().div_ceil(groups);
        let room = ROOM * each.clamp(6, 18) / 6;
        let mut out = Vec::new();
        for group in open.chunks(each) {
            let look: Vec<(&str, &str)> = group.iter().map(|c| (c.text.as_str(), "")).collect();
            let text = format!("{}{}Statements to check:\n{}", self.passages(&look, room, None), self.example, listed(group));
            // Comparing first catches more than judging right after a quote.
            let one = object(json!({"quote":text_form(200),"shows":text_form(220),"verdict":verdict()}));
            let fields: serde_json::Map<String, Value> = group.iter().map(|c| (c.id.clone(), one.clone())).collect();
            out.push(question(text, fields.into()));
            self.asked.push(Asked::Quick(group.to_vec()));
        }
        out
    }

    /// Takes the answers to the last questions, in order, and returns the next ones.
    pub fn answer(&mut self, replies: &[Value]) -> Vec<Value> {
        let mut out = Vec::new();
        let mut doubts: Vec<(Claim, String, String)> = Vec::new();
        let asked = std::mem::take(&mut self.asked);
        for (i, question) in asked.into_iter().enumerate() {
            let reply: Option<Value> = replies.get(i).and_then(Value::as_str).and_then(|r| serde_json::from_str(r).ok());
            let word = |v: &Value| v.as_str().unwrap_or("").trim().to_owned();
            match question {
                Asked::Quick(group) => for c in group {
                    let Some(one) = reply.as_ref().map(|r| &r[&c.id]).filter(|o| o.is_object()) else {
                        self.found.insert(c.text, Finding::Missed);
                        continue;
                    };
                    let real = self.find(&word(&one["quote"])).map(|f| f.1.to_owned());
                    let clash = one["verdict"] == "contradicted";
                    let doubted = match one["verdict"].as_str() {
                        Some("contradicted") => true,
                        // Nothing missing is reported for the first topic, so it need not wait.
                        Some("supported") => (real.is_none() || reserved(&word(&one["shows"]))) && spoken(&c) && !self.source.gentle,
                        Some("not_found") => spoken(&c) && !self.source.gentle,
                        _ => false,
                    };
                    if doubted {
                        doubts.push((c, word(&one["shows"]), real.filter(|_| clash).unwrap_or_default()));
                    } else {
                        self.found.insert(c.text, Finding::Fine);
                    }
                },
                Asked::Closer(group) => for (c, first) in group {
                    let parts = reply.as_ref().and_then(|r| r[&c.id].as_array().cloned()).unwrap_or_default();
                    if parts.is_empty() {
                        self.found.insert(c.text, Finding::Missed);
                        continue;
                    }
                    let real = |p: &Value| self.find(&word(&p["quote"])).map(|f| f.1.to_owned());
                    let wrong = parts.iter().filter(|p| p["verdict"] == "contradicted")
                        .find_map(|p| Some([word(&p["part"]), real(p).or((!first.is_empty()).then(|| first.clone()))?, word(&p["shows"])]));
                    let silent = parts.iter().find(|p| p["verdict"] == "not_found" || p["verdict"] == "contradicted");
                    // One real quote is enough for a sentence whose other parts follow from it.
                    let bare = parts.iter().find(|p| p["verdict"] == "supported").filter(|_| parts.iter().all(|p| real(p).is_none()));
                    if let Some(doubt) = wrong {
                        out.push(self.clash(c, doubt));
                    } else {
                        let open = silent.or(bare).filter(|_| spoken(&c) && !self.source.gentle);
                        self.found.insert(c.text, open.map_or(Finding::Fine, |p| Finding::Open { part: word(&p["part"]), shows: word(&p["shows"]) }));
                    }
                },
                Asked::Clash(c, [part, quote, shows]) => {
                    let page = self.find(&quote).map_or(1, |f| f.0);
                    let finding = match reply.as_ref().and_then(|r| r["clash"].as_str()) {
                        Some("yes") if page <= self.source.pages.len() => Finding::Wrong { part, page, quote },
                        None => Finding::Missed,
                        _ if spoken(&c) && !self.source.gentle => Finding::Open { part, shows },
                        _ => Finding::Fine,
                    };
                    self.found.insert(c.text, finding);
                }
            }
        }
        // One at a time is more careful. A teacher that answers one question after
        // the other gets them together.
        let each = if self.source.together > 1 { 1 } else { doubts.len().max(1) };
        out.extend(doubts.chunks(each).map(|some| self.closer(some)).collect::<Vec<_>>());
        out
    }

    fn closer(&mut self, doubts: &[(Claim, String, String)]) -> Value {
        let part = object(json!({"part":text_form(160),"shows":text_form(300),"quote":text_form(220),"verdict":verdict()}));
        let look: Vec<(&str, &str)> = doubts.iter().map(|d| (d.0.text.as_str(), d.1.as_str())).collect();
        let group: Vec<Claim> = doubts.iter().map(|d| d.0.clone()).collect();
        let text = format!("{}{}Take a closer look, part by part:\n{}", self.passages(&look, ROOM * doubts.len().clamp(3, 6) / 4, None), self.example, listed(&group));
        let fields: serde_json::Map<String, Value> = group.iter().map(|c| (c.id.clone(), json!({"type":"array","minItems":1,"maxItems":4,"items":part}))).collect();
        self.asked.push(Asked::Closer(doubts.iter().map(|d| (d.0.clone(), d.2.clone())).collect()));
        question(text, fields.into())
    }
    fn clash(&mut self, c: Claim, doubt: [String; 3]) -> Value {
        let [part, quote, shows] = &doubt;
        let wanted = fold(quote).0;
        let near = self.passages.iter().position(|p| fold(&p.text).0.contains(&wanted));
        let text = format!("{}{}Statement: {}\nThe part in doubt: {part}\nQuote: {quote}\n\nSomeone says the document proves that part of the statement wrong: \"{shows}\" They may be mistaken. Suppose the passages are true. Say in `why` what the statement and the passages claim, then answer `clash`: `yes` when that part is certainly false, `no` when both can be true or when they are about different things.",
            self.passages(&[(quote, shows), (part, "")], ROOM / 3, near), self.example, c.text);
        self.asked.push(Asked::Clash(c, doubt));
        question(text, json!({"why":text_form(400),"clash":{"type":"string","enum":["yes","no"]}}))
    }

    /// What is known once there are no more questions. After new wording it holds
    /// the board with the words that are better than what they replace.
    pub fn result(&mut self) -> Value {
        if let Some(tried) = self.trial.take() {
            let (mut board, mut kept) = (self.board.clone(), 0);
            for (old, new, text) in tried {
                let better = match self.found.get(&new.text) {
                    Some(Finding::Fine) => true,
                    Some(Finding::Open { .. }) => matches!(self.found.get(&old.text), Some(Finding::Wrong { .. })),
                    _ => false,
                };
                if better && reword(&mut board, &new.id, &text).is_some() {
                    kept += 1;
                }
            }
            return json!({"board":board,"kept":kept});
        }
        let (mut wrong, mut open, mut missed) = (Vec::new(), Vec::new(), 0);
        for c in &self.claims {
            match self.found.get(&c.text) {
                Some(Finding::Wrong { part, page, quote }) => wrong.push(json!({"id":c.id,"text":c.text,"part":part,"page":page,"quote":quote})),
                Some(Finding::Open { part, .. }) => open.push(json!({"id":c.id,"text":c.text,"part":part})),
                Some(Finding::Fine) => {}
                Some(Finding::Missed) | None => missed += 1,
            }
        }
        json!({"claims":self.claims.len(),"wrong":wrong,"open":open,"missed":missed,"fix":self.fix()})
    }

    /// Takes every wrong claim off the board, for when no better words were found.
    /// What a step drew still appears with the sentence next to it.
    pub fn without_wrong(&self) -> Value {
        let mut board = self.board.clone();
        // From the last one, because the others are counted from the start.
        for c in self.claims.iter().rev() {
            if let Some(Finding::Wrong { part, .. }) = self.found.get(&c.text) {
                take_out(&mut board, &c.id, part);
            }
        }
        json!({"board":board})
    }

    /// Asks the teacher for new wording, or nothing when no words can help.
    fn fix(&self) -> Option<Value> {
        let mut text = String::new();
        let mut fields = serde_json::Map::new();
        for c in &self.claims {
            let doubt = match self.found.get(&c.text) {
                Some(Finding::Wrong { part, page, quote }) => format!("Wrong: {part}\n  The document says on page {page}: {quote}"),
                Some(Finding::Open { part, shows }) if !self.retried => format!("Not in the document: {part}\n  A second reader found: {shows}"),
                _ => continue,
            };
            let row = c.id.starts_with("row_");
            if !row && !spoken(c) {
                continue;
            }
            text += &format!("[{}] {}\n  {doubt}\n", c.id, c.text);
            let cues: Vec<&str> = c.id.strip_prefix("step_").and_then(|n| n.parse::<usize>().ok()).into_iter()
                .flat_map(|n| self.board["steps"][n - 1]["do"].as_array().into_iter().flatten()).filter_map(|d| d["on"].as_str()).collect();
            if !cues.is_empty() {
                text += &format!("  The drawing follows these words, so keep them where they are still true: {}\n", cues.join(", "));
            }
            fields.insert(c.id.clone(), text_form(if row { 250 } else { 340 }));
        }
        if fields.is_empty() {
            return None;
        }
        text.insert_str(0, "Your lesson was read again next to the document. Its other sentences are fine, but these statements need new words:\n");
        text += "Write each of them again, in the language of the lesson and about as long as before. Say what the document does say about it, and only that. Keep it easy to listen to and keep its place in the lesson. Do not repeat what the sentence before or after it says. Never mention this check, a page or a quote. For a table row give the new cells in order, separated by |, each under 48 characters.";
        Some(question(text, fields.into()))
    }
}

/// Puts new words in a board. Returns the claim they make, or nothing when they
/// do not fit in that place.
fn reword(board: &mut Value, id: &str, text: &str) -> Option<String> {
    if text.is_empty() {
        return None;
    }
    if let Some(n) = id.strip_prefix("step_") {
        let say = &mut board["steps"].as_array_mut()?.get_mut(n.parse::<usize>().ok()? - 1)?["say"];
        *say = json!(text);
        return Some(text.split_whitespace().collect::<Vec<_>>().join(" "));
    }
    if let Some(n) = id.strip_prefix("answer_") {
        let answer = board["answer"].as_str()?.to_owned();
        let mut all = sentences(&answer);
        *all.get_mut(n.parse::<usize>().ok()? - 1)? = text;
        board["answer"] = json!(all.join(" "));
        return Some(text.to_owned());
    }
    let (table, n) = id.strip_prefix("row_")?.rsplit_once('_')?;
    let view = table_named(board, table)?;
    let cells: Vec<&str> = text.trim_matches(['|', ' ']).split('|').map(str::trim).collect();
    let head: Vec<String> = view["head"].as_array()?.iter().map(|h| h.as_str().unwrap_or("").trim().to_owned()).collect();
    if cells.len() != head.len() || cells.iter().any(|c| c.is_empty() || c.chars().count() > 48) {
        return None;
    }
    *view["rows"].as_array_mut()?.get_mut(n.parse::<usize>().ok()? - 1)? = json!(cells);
    Some(row_claim(&head, &cells))
}
/// The engine may have added "_view" to a name that was used twice.
fn table_named<'a>(board: &'a mut Value, id: &str) -> Option<&'a mut Value> {
    let plain = id.strip_suffix("_view").unwrap_or(id).to_owned();
    board["views"].as_array_mut()?.iter_mut().find(|v| v["kind"] == "table" && (v["id"] == id || v["id"] == plain.as_str()))
}
fn row_claim(head: &[String], cells: &[&str]) -> String {
    format!("Table row on the board: {}", head.iter().zip(cells).map(|(h, c)| format!("{h}: {c}")).collect::<Vec<_>>().join("; "))
}

/// Takes one claim off a board, or leaves it when nothing would be left.
fn take_out(board: &mut Value, id: &str, part: &str) -> Option<()> {
    let at = |n: &str| n.parse::<usize>().ok()?.checked_sub(1);
    if let Some(n) = id.strip_prefix("step_") {
        let steps = board["steps"].as_array_mut()?;
        let n = at(n).filter(|n| *n < steps.len() && steps.len() > 2)?;
        let gone = steps.remove(n);
        let last = n == steps.len();
        let near = &mut steps[if last { n - 1 } else { n }];
        let words: Vec<&str> = near["say"].as_str()?.split_whitespace().collect();
        let cue = if last { words.last()? } else { words.first()? }.to_string();
        let moved = gone["do"].as_array()?.iter().filter(|d| ["show", "draw", "set", "remove"].iter().any(|op| d["op"] == *op)).cloned().map(|mut d| {
            d["on"] = json!(cue);
            d
        });
        let own = near["do"].as_array().cloned().unwrap_or_default();
        near["do"] = if last { own.into_iter().chain(moved).collect() } else { moved.chain(own).collect() };
        return Some(());
    }
    if let Some(n) = id.strip_prefix("answer_") {
        let answer = board["answer"].as_str()?.to_owned();
        let mut all = sentences(&answer);
        let n = at(n).filter(|n| *n < all.len() && all.len() > 1)?;
        all.remove(n);
        board["answer"] = json!(all.join(" "));
        return Some(());
    }
    if let Some((table, n)) = id.strip_prefix("row_").and_then(|r| r.rsplit_once('_')) {
        let view = table_named(board, table)?;
        let table = view["id"].as_str()?.to_owned();
        let rows = view["rows"].as_array_mut()?;
        let n = at(n).filter(|n| *n < rows.len())?;
        rows.remove(n);
        if rows.is_empty() {
            forget(board, &[table]);
            return Some(());
        }
        for step in board["steps"].as_array_mut()? {
            let Some(list) = step["do"].as_array_mut() else { continue };
            let row = |d: &Value| d["what"].as_str().and_then(|w| w.strip_prefix(&format!("{table}."))).and_then(|r| r.trim_start_matches("row").parse::<usize>().ok());
            list.retain(|d| row(d) != Some(n + 1));
            for d in list {
                if let Some(r) = row(d).filter(|r| *r > n + 1) {
                    d["what"] = json!(format!("{table}.{}", r - 1));
                }
            }
        }
        return Some(());
    }
    if let Some(number) = id.strip_prefix("number_") {
        // Everything worked out from it goes too.
        let mut gone = vec![number.to_owned()];
        let list = board["numbers"].as_array()?.clone();
        for _ in 0..list.len() {
            for n in &list {
                let id = n["id"].as_str()?.to_owned();
                let uses = n["formula"].as_str().and_then(|f| formula::parse(f).ok()).is_some_and(|tree| {
                    let mut names = Vec::new();
                    tree.names(&mut names);
                    names.iter().any(|n| gone.iter().any(|g| g == n))
                });
                if uses && !gone.contains(&id) {
                    gone.push(id);
                }
            }
        }
        forget(board, &gone);
        return Some(());
    }
    // A label. Take away the one that says it.
    let said: HashSet<String> = terms(part).into_iter().collect();
    let close = |v: &Value| v.as_str().filter(|t| !t.trim().is_empty()).map_or(0., |t| {
        let words = terms(t);
        words.iter().filter(|w| said.contains(*w)).count() as f64 / words.len().max(1) as f64
    });
    let mut labels: Vec<&mut Value> = Vec::new();
    let Value::Object(fields) = board else { return None };
    for (name, list) in fields.iter_mut() {
        match name.as_str() {
            "things" => labels.extend(list.as_array_mut()?.iter_mut().filter_map(|t| t.get_mut("note"))),
            "steps" => labels.extend(list.as_array_mut()?.iter_mut().filter_map(|s| s.get_mut("do")?.as_array_mut()).flatten().filter_map(|d| d.get_mut("text"))),
            _ => {}
        }
    }
    let best = labels.into_iter().max_by(|a, b| close(a).total_cmp(&close(b))).filter(|l| close(l) >= 0.5)?;
    *best = json!("");
    Some(())
}
/// Removes numbers or views, and everything that points at them.
fn forget(board: &mut Value, gone: &[String]) {
    let is = |v: &Value| v.as_str().is_some_and(|v| gone.iter().any(|g| g == v.split('.').next().unwrap_or("")));
    let mut empty: Vec<String> = Vec::new();
    if let Some(list) = board["numbers"].as_array_mut() {
        list.retain(|n| !is(&n["id"]));
    }
    if let Some(views) = board["views"].as_array_mut() {
        for v in views.iter_mut() {
            if let Some(numbers) = v.get_mut("numbers").and_then(Value::as_array_mut) {
                numbers.retain(|n| !is(n));
            }
        }
        views.retain(|v| {
            let stay = !(is(&v["id"]) || is(&v["number"]) || is(&v["x"]) || is(&v["y"]) || is(&v["drive"]) || v["numbers"].as_array().is_some_and(Vec::is_empty));
            if !stay {
                empty.push(v["id"].as_str().unwrap_or("").to_owned());
            }
            stay
        });
    }
    for step in board["steps"].as_array_mut().into_iter().flatten() {
        if let Some(list) = step["do"].as_array_mut() {
            list.retain(|d| !is(&d["what"]) && !empty.iter().any(|e| d["what"] == e.as_str()));
        }
    }
}

/// The form travels as text, because its fields are filled in the order they are
/// listed and not every host keeps that order.
fn question(text: String, fields: Value) -> Value {
    json!({"text":text,"form":object(fields).to_string()})
}
fn object(fields: Value) -> Value {
    let names: Vec<String> = fields.as_object().unwrap().keys().cloned().collect();
    json!({"type":"object","additionalProperties":false,"properties":fields,"required":names})
}
fn text_form(most: usize) -> Value {
    json!({"type":"string","maxLength":most})
}
fn verdict() -> Value {
    json!({"type":"string","enum":["supported","contradicted","not_found","general"]})
}
fn listed(claims: &[Claim]) -> String {
    claims.iter().map(|c| format!("[{}] {}\n", c.id, c.text)).collect()
}
/// A sentence. Labels, table rows and amounts are too short to be missed in a
/// document, so for those only a contradiction counts.
fn spoken(c: &Claim) -> bool {
    c.id.starts_with("step") || c.id.starts_with("answer")
}
/// A quick look sometimes writes down an objection and passes the claim anyway.
fn reserved(shows: &str) -> bool {
    let shows = shows.to_lowercase();
    ["however", "but the document", "but the passages", "stronger claim", "does not say", "do not say"].iter().any(|w| shows.contains(w))
}
/// Amounts the teacher chose. What follows from them is not in the document.
fn made_up(unit: &Value) -> String {
    let some: Vec<String> = unit["drawing"]["subject"].as_array().into_iter().flatten()
        .filter(|n| n["origin"] == "example" && n["count"] != true)
        .map(|n| format!("{} = {} {}", n["label"].as_str().unwrap_or(""), shown(n["initial"].as_f64().unwrap_or(0.)), n["unit"].as_str().unwrap_or("")).trim().to_owned()).collect();
    let mut text = if some.is_empty() { String::new() } else { format!("Numbers the lesson made up as an example: {}.\n\n", some.join(", ")) };
    for view in unit["drawing"]["views"].as_array().into_iter().flatten().filter(|v| v["kind"] == "worked@1") {
        let rows = |v: &Value| v.as_array().into_iter().flatten().map(|row| row.as_array().into_iter().flatten().filter_map(Value::as_f64).map(shown).collect::<Vec<_>>().join(" ")).collect::<Vec<_>>().join(" / ");
        let values: Vec<String> = [rows(&view["values"]), rows(&view["with"])].into_iter().filter(|v| !v.is_empty()).collect();
        text += &format!("The board also plays out one small example of {} with the values {}. The app worked out every step and result of it correctly. Statements about this example are `general`. How the method itself works is still to be checked.\n\n",
            view["method"].as_str().unwrap_or("").replace('_', " "), values.join(" and "));
    }
    text
}

/// Everything a compiled board says or shows that the document can confirm.
pub fn claims(unit: &Value) -> Vec<Claim> {
    let mut all = Vec::new();
    let mut add = |id: String, text: String| {
        if !text.trim().is_empty() {
            all.push(Claim { id, text: text.trim().to_owned() });
        }
    };
    let list = |v: &Value| v.as_array().cloned().unwrap_or_default();
    let word = |v: &Value| v.as_str().unwrap_or("").trim().to_owned();
    for (i, s) in list(&unit["script"]).iter().enumerate() {
        add(format!("step_{}", i + 1), word(&s["say"]));
    }
    for (i, s) in sentences(unit["answer"].as_str().unwrap_or("")).into_iter().enumerate() {
        add(format!("answer_{}", i + 1), s.to_owned());
    }
    let board = &unit["drawing"];
    let subject = list(&board["subject"]);
    let node = |id: &Value| subject.iter().find(|n| n["id"] == *id).cloned().unwrap_or_default();
    let mut values: HashMap<String, f64> = subject.iter().filter_map(|n| Some((n["id"].as_str()?.to_owned(), n["initial"].as_f64()?))).collect();
    // A bar that starts at 0 and grows to its amount is about that amount.
    for e in list(&board["events"]).iter().filter(|e| e["op"] == "set") {
        if let (Some(id), Some(to)) = (e["target"].as_str(), e["to"].as_f64()) {
            if values.get(id) == Some(&0.) {
                values.insert(id.to_owned(), to);
            }
        }
    }
    for n in subject.iter().filter(|n| n["kind"] == "derived") {
        if let Some(v) = worked_out(&n["expr"], &values) {
            values.insert(word(&n["id"]), v);
        }
    }
    let amount = |id: &str| {
        let n = node(&json!(id));
        let unit = word(&n["unit"]);
        values.get(id).map(|v| format!("{} = {}{}{unit}", word(&n["label"]), shown(*v), if unit.is_empty() || unit == "%" { "" } else { " " }))
    };
    for view in list(&board["views"]) {
        let id = word(&view["id"]);
        let numbers: Vec<String> = [&view["ref"], &view["y"]].into_iter().filter_map(|v| v.as_str().map(str::to_owned))
            .chain(list(&view["numbers"]).iter().map(word)).collect();
        for n in &numbers {
            let mut inputs = Vec::new();
            leaves(n, &subject, &mut inputs);
            // An amount the teacher or the learner made up is an example, not a claim.
            if inputs.is_empty() || inputs.iter().any(|i| node(&json!(i))["origin"] != "document") {
                continue;
            }
            let Some(result) = amount(n) else { continue };
            let from: Vec<String> = inputs.iter().filter(|i| *i != n).filter_map(|i| amount(i)).collect();
            let from = if from.is_empty() { String::new() } else { format!(" (worked out from {})", from.join(", ")) };
            add(format!("number_{n}"), format!("Shown on the board: {result}{from}"));
        }
        let head: Vec<String> = list(&view["head"]).iter().map(word).collect();
        for (i, row) in list(&view["rows"]).iter().enumerate() {
            let cells: Vec<String> = list(row).iter().map(word).collect();
            add(format!("row_{id}_{}", i + 1), row_claim(&head, &cells.iter().map(String::as_str).collect::<Vec<_>>()));
        }
    }
    let mut labels: Vec<String> = Vec::new();
    for n in &subject {
        if n["kind"] == "thing" && n["note"].is_string() {
            labels.push(format!("{}: {}", word(&n["label"]), word(&n["note"])));
        }
    }
    for e in list(&board["events"]) {
        if (e["op"] == "note" || e["op"] == "send") && e["text"].is_string() {
            labels.push(format!("{}: {}", word(&node(&e["target"])["label"]), word(&e["text"])));
        }
    }
    for (i, some) in labels.chunks(3).enumerate() {
        add(format!("labels_{}", i + 1), format!("Labels on the board: {}", some.join("; ")));
    }
    all
}

/// The numbers with a value of their own behind a result.
fn leaves(id: &str, subject: &[Value], out: &mut Vec<String>) {
    fn names(expr: &Value, out: &mut Vec<String>) {
        match expr {
            Value::String(name) => out.push(name.clone()),
            Value::Array(parts) => parts.iter().skip(1).for_each(|p| names(p, out)),
            _ => {}
        }
    }
    let Some(node) = subject.iter().find(|n| n["id"] == id) else { return };
    if node["kind"] != "derived" {
        if !out.iter().any(|o| o == id) {
            out.push(id.to_owned());
        }
        return;
    }
    let mut used = Vec::new();
    names(&node["expr"], &mut used);
    used.iter().filter(|n| *n != id).for_each(|n| leaves(n, subject, out));
}
fn worked_out(expr: &Value, values: &HashMap<String, f64>) -> Option<f64> {
    let known = values.iter().map(|(k, v)| (k.clone(), *v)).collect();
    Expr::read(expr).map(|e| e.value(&known)).filter(|v| v.is_finite())
}

/// The parts of a sentence that may be true or false on their own.
fn clauses(text: &str) -> Vec<&str> {
    let mut out = vec![text];
    for cut in [", ", "; ", " — ", " -- ", ": ", " because ", " while ", " which ", " and ", " but "] {
        out = out.into_iter().flat_map(|t| t.split(cut)).collect();
    }
    out.retain(|t| terms(t).len() > 1);
    out
}
pub fn sentences(text: &str) -> Vec<&str> {
    let mut out = Vec::new();
    let mut from = 0;
    let mut chars = text.char_indices().peekable();
    while let Some((at, c)) = chars.next() {
        let next = chars.peek().map(|n| n.1);
        if matches!(c, '.' | '!' | '?' | '؟' | '。' | '।') && next.is_none_or(char::is_whitespace) {
            // "e.g. this" and "No. 5" go on.
            let last = text[from..at].rsplit(char::is_whitespace).next().unwrap_or("");
            if c == '.' && (last.contains('.') || ["no", "vs", "dr", "mr", "ms", "fig", "eq", "st"].contains(&last.to_lowercase().as_str())) && next.is_some() {
                continue;
            }
            out.push(text[from..at + c.len_utf8()].trim());
            from = at + c.len_utf8();
        }
    }
    out.push(text[from..].trim());
    out.retain(|s| !s.is_empty());
    out
}

impl Page {
    fn new(text: String) -> Page {
        let (folded, places) = fold(&text);
        Page { text, folded, places }
    }
}
/// Letters and digits decide whether a quote is real. Spaces, line breaks, marks
/// around words and the lines of a table do not.
fn fold(text: &str) -> (String, Vec<(usize, usize)>) {
    let mut out = String::with_capacity(text.len());
    let mut places = Vec::new();
    for (at, c) in text.char_indices() {
        let c = match c {
            '’' | '‘' | '“' | '”' | '"' | '\'' | '«' | '»' | '`' | '*' | '|' | '#' => continue,
            '–' | '—' | '−' => '-',
            c if c.is_whitespace() || c == '\u{ad}' || c == '\u{200b}' => continue,
            c => c,
        };
        places.push((out.len(), at));
        out.extend(c.to_lowercase());
    }
    (out, places)
}

/// The words people read in an HTML page. Other text stays as it is.
fn plain(page: &str) -> Cow<'_, str> {
    let ends = ["</p>", "</td>", "</li>", "</div>", "</h2>"].iter().map(|t| page.matches(t).count()).sum::<usize>();
    if ends < 5 {
        return Cow::Borrowed(page);
    }
    let mut out = String::with_capacity(page.len() / 2);
    let mut rest = page;
    while let Some(at) = rest.find('<') {
        letters(&rest[..at], &mut out);
        rest = &rest[at..];
        let body = &rest[1..];
        if body.starts_with("!--") {
            rest = rest.find("-->").map_or("", |e| &rest[e + 3..]);
            continue;
        }
        if !body.starts_with(|c: char| c.is_ascii_alphabetic() || c == '/' || c == '!') {
            out.push('<');
            rest = body;
            continue;
        }
        let (closing, name) = body.strip_prefix('/').map_or((false, body), |b| (true, b));
        let name: String = name.chars().take_while(char::is_ascii_alphanumeric).collect::<String>().to_ascii_lowercase();
        let mut quote = None;
        let end = rest.char_indices().find(|(_, c)| match quote {
            Some(q) => { if *c == q { quote = None; } false }
            None => { if matches!(c, '"' | '\'') { quote = Some(*c); } *c == '>' }
        }).map_or(rest.len(), |(i, _)| i + 1);
        rest = &rest[end..];
        match name.as_str() {
            "script" | "style" | "head" | "svg" | "template" if !closing => {
                let close = format!("</{name}");
                rest = rest.to_ascii_lowercase().find(&close).map_or("", |e| &rest[e..]);
            }
            "td" | "th" if closing => out.push_str(" | "),
            "h1" | "h2" | "h3" | "summary" if !closing => out.push_str("\n# "),
            "h4" | "h5" | "h6" | "dt" if !closing => out.push_str("\n## "),
            "p" | "div" | "li" | "tr" | "h1" | "h2" | "h3" | "h4" | "h5" | "h6" | "table" | "section" | "details" | "summary" | "dt" | "dd"
            | "ul" | "ol" | "pre" | "br" | "thead" | "tbody" | "article" | "blockquote" | "header" | "footer" | "caption" | "figcaption" => out.push('\n'),
            "span" => out.push(' '),
            _ => {}
        }
    }
    letters(rest, &mut out);
    Cow::Owned(out.lines().map(|l| l.split_whitespace().collect::<Vec<_>>().join(" "))
        .filter(|l| !l.trim_matches(['#', '|', ' ']).is_empty()).collect::<Vec<_>>().join("\n"))
}
fn letters(text: &str, out: &mut String) {
    let mut rest = text;
    while let Some(at) = rest.find('&') {
        out.push_str(&rest[..at]);
        rest = &rest[at..];
        let end = rest.char_indices().take(10).find(|c| c.1 == ';').map(|c| c.0);
        let c = end.and_then(|e| match &rest[1..e] {
            "amp" => Some('&'), "lt" => Some('<'), "gt" => Some('>'), "quot" => Some('"'), "apos" => Some('\''),
            "nbsp" => Some(' '), "ndash" => Some('–'), "mdash" => Some('—'), "hellip" => Some('…'), "times" => Some('×'),
            "rsquo" => Some('’'), "lsquo" => Some('‘'), "rdquo" => Some('”'), "ldquo" => Some('“'), "rarr" => Some('→'),
            "middot" => Some('·'), "deg" => Some('°'), "minus" => Some('−'), "le" => Some('≤'), "ge" => Some('≥'),
            code => {
                let code = code.strip_prefix('#')?;
                code.strip_prefix(['x', 'X']).map_or_else(|| code.parse().ok(), |h| u32::from_str_radix(h, 16).ok()).and_then(char::from_u32)
            }
        });
        match (c, end) {
            (Some(c), Some(end)) => { out.push(c); rest = &rest[end + 1..]; }
            _ => { out.push('&'); rest = &rest[1..]; }
        }
    }
    out.push_str(rest);
}

/// Pieces of a page, each with the headings above it. A table keeps its head.
fn split(page: usize, text: &str) -> Vec<Passage> {
    let cut = |text: &str, most: usize| text.chars().take(most).collect::<String>();
    let mut out: Vec<Passage> = Vec::new();
    // The heading, the smaller heading below it, and the line above a table.
    let mut above = [String::new(), String::new(), String::new()];
    let (mut held, mut head, mut table, mut more) = (String::new(), String::new(), false, false);
    let mut back = 0;
    let mut close = |held: &mut String, table: bool, more: bool, above: &[String; 3]| {
        let text = std::mem::take(held);
        if !text.trim().is_empty() {
            back = if table && more { back + 1 } else { 0 };
            let about = above.iter().take(if table { 3 } else { 2 }).filter(|a| !a.is_empty()).cloned().collect::<Vec<_>>().join(" · ");
            out.push(Passage { page, about, text, table, back, terms: HashMap::new(), size: 0. });
        }
    };
    for line in text.lines().map(str::trim).filter(|l| !l.is_empty()) {
        let level = line.chars().take_while(|c| *c == '#').count();
        let title = level > 0 && line[level..].starts_with(' ');
        let row = !title && line.matches('|').count() >= 2;
        if title || row != table {
            close(&mut held, table, more, &above);
            (table, more) = (false, false);
        }
        if title {
            above[level.min(2) - 1] = cut(line[level..].trim(), 160);
            above[level.min(2)..].iter_mut().for_each(String::clear);
        } else if row {
            if line.chars().all(|c| matches!(c, '|' | '-' | ':' | ' ')) {
                continue;
            }
            if !table {
                table = true;
                head = cut(line, 300);
            }
            if !held.is_empty() && held.len() + line.len() > PASSAGE * 2 {
                close(&mut held, true, more, &above);
                held = format!("{head}\n");
                more = true;
            }
            held += &format!("{line}\n");
        } else {
            above[2] = cut(line, 200);
            for piece in if line.len() > PASSAGE { sentences(line) } else { vec![line] } {
                if !held.is_empty() && held.len() + piece.len() > PASSAGE {
                    close(&mut held, false, false, &above);
                }
                held += piece;
                held.push(if piece.len() == line.len() { '\n' } else { ' ' });
            }
        }
    }
    close(&mut held, table, more, &above);
    out
}

const NUMBERS: [&str; 21] = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve",
    "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen", "twenty"];
const EMPTY: [&str; 44] = ["the", "a", "an", "and", "or", "of", "to", "in", "on", "at", "is", "are", "was", "were", "be", "it", "its", "that",
    "this", "these", "those", "with", "for", "from", "by", "as", "so", "but", "not", "no", "has", "have", "had", "can", "which", "what", "how",
    "their", "they", "you", "your", "into", "than", "then"];
/// The words to search by. PUMP-12 counts as itself and as its parts.
fn terms(text: &str) -> Vec<String> {
    let mut out = Vec::new();
    for word in text.split(|c: char| !(c.is_alphanumeric() || matches!(c, '-' | '_' | '.' | ','))) {
        let word = word.trim_matches(['-', '_', '.', ',']);
        if word.is_empty() {
            continue;
        }
        let parts: Vec<&str> = word.split(['-', '_', '.', ',']).filter(|p| !p.is_empty()).collect();
        if parts.len() > 1 {
            out.push(word.replace(',', "").to_lowercase());
        }
        for part in parts {
            let plain = normal(part);
            if plain.is_empty() || EMPTY.contains(&plain.as_str()) {
                continue;
            }
            if let Some(n) = NUMBERS.iter().position(|w| *w == plain) {
                out.push(n.to_string());
                continue;
            }
            // block, blocks, blocked and blocking are one word to a search.
            let short = ["ing", "ed", "es", "s"].iter().find_map(|end| plain.strip_suffix(end).filter(|s| s.chars().count() >= 4 && plain.is_ascii()));
            out.push(short.map_or(plain.clone(), |s| s.trim_end_matches('e').to_owned()));
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    const FERRY: &str = include_str!("../../../Tests/fixtures/facts/ferry.md");

    fn facts(pages: &[&str]) -> Facts {
        Facts::new(Source { pages: pages.iter().map(|p| p.to_string()).collect(), together: 3, ..Default::default() })
    }
    fn said(steps: &[&str], answer: &str) -> (Value, Value) {
        let steps: Vec<Value> = steps.iter().map(|s| json!({"say":s,"do":[]})).collect();
        (json!({"script":steps,"answer":answer}), json!({"steps":steps,"answer":answer}))
    }
    /// Answers every question about a claim with what `teacher` makes of it: the
    /// verdict, the quote and whether they clash. It gets the text of the claim.
    fn play(facts: &mut Facts, mut questions: Vec<Value>, teacher: impl Fn(&str) -> (&'static str, &'static str, &'static str)) -> (Value, usize) {
        let mut asked = 0;
        while !questions.is_empty() {
            let replies: Vec<Value> = questions.iter().map(|q| {
                asked += 1;
                let text = q["text"].as_str().unwrap();
                let form: Value = serde_json::from_str(q["form"].as_str().unwrap()).unwrap();
                if form["properties"]["clash"].is_object() {
                    let claim = text.split("Statement: ").nth(1).unwrap().lines().next().unwrap();
                    return json!(json!({"why":"","clash":teacher(claim).2}).to_string());
                }
                let mut reply = serde_json::Map::new();
                for (id, field) in form["properties"].as_object().unwrap() {
                    let claim = text.split(&format!("[{id}] ")).nth(1).unwrap().lines().next().unwrap();
                    let (verdict, quote, _) = teacher(claim);
                    let one = json!({"verdict":verdict,"quote":quote,"words":claim,"part":claim,"shows":"Something else."});
                    reply.insert(id.clone(), if field["type"] == "array" { json!([one]) } else { one });
                }
                json!(Value::Object(reply).to_string())
            }).collect();
            questions = facts.answer(&replies);
        }
        (facts.result(), asked)
    }
    fn ids(list: &Value) -> Vec<&str> {
        list.as_array().unwrap().iter().map(|c| c["id"].as_str().unwrap()).collect()
    }

    #[test]
    fn a_quote_has_to_be_in_the_document() {
        let facts = facts(&[FERRY, "On page two the *harbour* office says “no change” – for now, with 1,215 crossings."]);
        assert_eq!(facts.find("The harbour office says \"no change\" - for now").map(|f| f.0), Some(2));
        assert_eq!(facts.find("harbour office says no change").map(|f| f.1), Some("harbour* office says “no change"));
        // The first cell and the amount next to it are enough for a table.
        assert!(facts.find("Fog | 121").is_some());
        assert!(facts.find("Fog 121").is_some());
        assert!(facts.find("Fog | 122").is_none());
        assert!(facts.find("were 294").is_none());
        // Not half of a longer number, and not a word that is everywhere.
        assert!(facts.find("with 1,21").is_none());
        assert!(facts.find("the").is_none());
        assert!(facts.find("").is_none());
        // Two places joined: the longer real part counts.
        assert!(facts.find("Keep the Tern for three more years. Sold.").is_some());
        assert!(facts.find("Sell the Tern as soon as a buyer is found in the spring").is_none());
    }

    #[test]
    fn a_web_page_is_read_as_words() {
        let page = "<html><head><title>x</title><style>p{}</style></head><body><h2>Boats &amp; routes</h2><p>Five&nbsp;boats.</p>\
            <table><tr><th>Boat</th><th>Age</th></tr><tr><td title=\"a > b\">Tern</td><td>12</td></tr></table><script>let a='<p>'</script><p>1 < 2</p><p></p></body></html>";
        assert_eq!(plain(page), "# Boats & routes\nFive boats.\nBoat | Age |\nTern | 12 |\n1 < 2");
        assert_eq!(plain("a < b </p> and c"), "a < b </p> and c");
    }

    #[test]
    fn a_long_document_is_searched_and_a_ranking_brings_the_top_of_its_table() {
        let mut text = String::new();
        for i in 0..300 {
            text += &format!("## Station {i}\n\nThe pumps of station {i} were painted in the spring and the fence was repaired after the storm.\n\n");
        }
        text += "## Failures\n\nCounting every pump that stopped:\n\n| Pump | Stops |\n|---|---|\n| North pump | 64 |\n";
        for i in 0..200 {
            text += &format!("| Pump number {i} | {} |\n", 40 - i / 10);
        }
        let mut facts = facts(&[&text]);
        let (unit, board) = said(&["Pump number 180 stopped more often than any other."], "");
        let questions = facts.start(&unit, board);
        let asked = questions[0]["text"].as_str().unwrap();
        assert!(asked.contains("| North pump | 64 |"), "the first rows are missing");
        assert!(asked.contains("| Pump number 180 | 22 |"), "the row itself is missing");
        assert!(asked.contains("Failures · Counting every pump that stopped:"), "the heading is missing");
        assert!(asked.len() < ROOM + 4_000 && text.len() > WHOLE);
    }

    #[test]
    fn a_verdict_needs_a_real_quote_and_a_second_look() {
        let mut facts = facts(&[FERRY]);
        let (unit, board) = said(&["Welcome aboard.", "The Tern should be replaced.", "Fog was the biggest cause.", "The boats are painted blue.", "The Plover is slow."], "Most boats are old.");
        let questions = facts.start(&unit, board);
        let (result, _) = play(&mut facts, questions, |claim| match claim {
            "Welcome aboard." => ("general", "", "no"),
            "The Tern should be replaced." => ("contradicted", "Keep the Tern for three more years.", "yes"),
            "Fog was the biggest cause." => ("supported", "Fog | 121", "no"),
            // Nobody wrote these words, so nothing was shown to be wrong.
            "The Plover is slow." => ("contradicted", "The Plover is the fastest boat of all.", "yes"),
            // A real quote that rules nothing out.
            "Most boats are old." => ("contradicted", "Keep the Tern for three more years.", "no"),
            _ => ("not_found", "", "no"),
        });
        assert_eq!(ids(&result["wrong"]), ["step_2"]);
        assert_eq!(result["wrong"][0]["page"], 1);
        assert_eq!(ids(&result["open"]), ["step_4", "step_5", "answer_1"]);
        assert_eq!((&result["claims"], &result["missed"]), (&json!(6), &json!(0)));
        let fix = result["fix"]["text"].as_str().unwrap();
        assert!(fix.contains("The document says on page 1: Keep the Tern") && !fix.contains("Welcome aboard."));
    }

    #[test]
    fn an_objection_is_looked_at_even_when_the_claim_passed() {
        let row = "Quarry Landing | Plover | 410 | 9,900 | 97%";
        let look = |shows: &str, gentle: bool| {
            let mut facts = facts(&[FERRY]);
            facts.source.gentle = gentle;
            let (unit, board) = said(&["Quarry Landing carries the most people."], "");
            facts.start(&unit, board);
            facts.answer(&[json!(json!({"step_1":{"quote":row,"shows":shows,"verdict":"supported"}}).to_string())]).len()
        };
        assert_eq!(look("It carried 9,900 people. However, two routes carried more.", false), 1);
        assert_eq!(look("It carried 9,900 people, the most of all.", false), 0);
        assert_eq!(look("It carried 9,900 people. However, two routes carried more.", true), 0);
    }

    #[test]
    fn a_closer_look_keeps_the_quote_that_clashed_before() {
        let mut facts = facts(&[FERRY]);
        let (unit, board) = said(&["Quarry Landing was the least punctual route."], "");
        facts.start(&unit, board);
        let row = "Quarry Landing | Plover | 410 | 9,900 | 97%";
        facts.answer(&[json!(json!({"step_1":{"quote":row,"shows":"","verdict":"contradicted"}}).to_string())]);
        let last = facts.answer(&[json!(json!({"step_1":[{"part":"It was the least punctual.","shows":"It had 97%.","quote":"97%","verdict":"contradicted"}]}).to_string())]);
        assert!(last[0]["text"].as_str().unwrap().contains(&format!("Quote: {row}")));
        assert!(facts.answer(&[json!(json!({"why":"","clash":"yes"}).to_string())]).is_empty());
        assert!(facts.result()["wrong"][0]["quote"].as_str().unwrap().starts_with("Quarry Landing | Plover"));
    }

    #[test]
    fn the_small_example_of_a_simulation_is_named_as_one() {
        let request = json!({"title":"Scan","answer":"A small filter slides over a picture.","views":[{"kind":"simulation","id":"scan","method":"convolution","values":[[1,2,0],[0,3,3],[2,1,0]],"with":[[1,0],[0,1]],"labels":[]}],
            "steps":[{"say":"The filter starts in the corner.","do":[{"on":"filter","op":"draw","what":"scan"}]},{"say":"It moves one place on."},{"say":"Then it is done."}]});
        let unit = compile(request.clone(), Some(&Context::default()), true).unwrap();
        let mut facts = facts(&["A small filter slides over a picture."]);
        let first = facts.start(&json!(unit), request);
        let text = first[0]["text"].as_str().unwrap();
        assert!(text.contains("one small example of convolution with the values 1 2 0 / 0 3 3 / 2 1 0 and 1 0 / 0 1."));
        assert!(!text.contains("Step = 0"));
        let closer = facts.answer(&vec![json!("{\"step_1\":{\"quote\":\"\",\"shows\":\"\",\"verdict\":\"not_found\"}}"); first.len()]);
        assert!(closer[0]["text"].as_str().unwrap().contains("one small example of convolution"));
    }

    #[test]
    fn everyday_comparisons_and_outside_references_are_left_alone() {
        let teacher = |claim: &str| match claim {
            "A harbour is like a bus station." => ("not_found", "", "no"),
            _ => ("contradicted", "Ferries were first built from oak and iron.", "yes"),
        };
        let mut facts = Facts::new(Source { pages: vec![FERRY.into()], background: "Ferries were first built from oak and iron.".into(), gentle: true, together: 3, ..Default::default() });
        let (unit, board) = said(&["A harbour is like a bus station.", "The first ferries were steel."], "");
        let questions = facts.start(&unit, board);
        let (result, _) = play(&mut facts, questions, teacher);
        assert_eq!((&result["wrong"], &result["open"], &result["fix"]), (&json!([]), &json!([]), &Value::Null));
    }

    #[test]
    fn a_teacher_that_does_not_answer_leaves_claims_unchecked() {
        let mut facts = facts(&[FERRY]);
        let (unit, board) = said(&["Fog was the biggest cause.", "Low tide came third."], "");
        assert_eq!(facts.start(&unit, board.clone()).len(), 1);
        assert!(facts.answer(&[Value::Null]).is_empty());
        assert_eq!(facts.result()["missed"], 2);
        // The next look asks again.
        assert_eq!(facts.start(&unit, board).len(), 1);
    }

    #[test]
    fn new_words_are_kept_only_when_they_are_better() {
        let teacher = |claim: &str| match claim {
            "The Tern should be replaced." | "The Tern will be sold." => ("contradicted", "Keep the Tern for three more years.", "yes"),
            "The Tern stays for three more years." => ("supported", "Keep the Tern for three more years.", "no"),
            "Fog came first." => ("supported", "Fog | 121", "no"),
            _ => ("not_found", "", "no"),
        };
        let mut facts = facts(&[FERRY]);
        let (unit, board) = said(&["The Tern should be replaced.", "The boats are blue.", "Fog came first."], "The Tern should be replaced.");
        let questions = facts.start(&unit, board);
        let (first, _) = play(&mut facts, questions, teacher);
        assert_eq!((ids(&first["wrong"]), ids(&first["open"])), (vec!["step_1", "answer_1"], vec!["step_2"]));
        let changes = json!({"step_1":"The Tern stays for three more years.","step_2":"The boats are green.","answer_1":"The Tern will be sold.","step_9":"No such step."});
        let questions = facts.retry(&changes);
        let (tried, _) = play(&mut facts, questions, teacher);
        assert_eq!(tried["kept"], 1);
        assert_eq!(tried["board"]["steps"][0]["say"], "The Tern stays for three more years.");
        assert_eq!(tried["board"]["steps"][1]["say"], "The boats are blue.");
        assert_eq!(tried["board"]["answer"], "The Tern should be replaced.");
        // Everything on the new board was read before.
        let board = tried["board"].clone();
        let unit = json!({"script":board["steps"],"answer":board["answer"]});
        assert!(facts.start(&unit, board).is_empty());
        let last = facts.result();
        assert_eq!((ids(&last["wrong"]), ids(&last["open"])), (vec!["answer_1"], vec!["step_2"]));
        // Only what is wrong is worth another round.
        let fix = last["fix"]["text"].as_str().unwrap();
        assert!(fix.contains("[answer_1]") && !fix.contains("[step_2]"));
    }

    fn harbour() -> Value {
        serde_json::from_str(include_str!("../../../Tests/fixtures/facts/ferry-board.json")).unwrap()
    }
    fn compiled(board: &Value) -> Value {
        let ctx = Context { pages: vec![FERRY.into()], question: "Why were ferries cancelled?".into(), seen: String::new(), pictures: false, depth: "quick".into() };
        compile(board.clone(), Some(&ctx), true).unwrap()
    }

    #[test]
    fn a_board_is_read_as_claims() {
        let all = claims(&compiled(&harbour()));
        let text = |id: &str| all.iter().find(|c| c.id == id).map(|c| c.text.as_str());
        assert_eq!(text("step_2"), Some("Fog stopped 121 crossings of 294."));
        assert_eq!(text("answer_2"), Some("It caused 121 of 294 cancellations."));
        assert_eq!(text("row_causes_2"), Some("Table row on the board: Cause: Engine faults; Count: 90"));
        let share = text("number_share").unwrap();
        assert!(share.starts_with("Shown on the board: Fog share = 41") && share.contains("worked out from Fog = 121, All cancellations = 294"), "{share}");
        // Ten trips are an example, and so is everything worked out from them.
        assert!(text("number_trips").is_none() && text("number_lost").is_none());
        assert!(all.iter().any(|c| c.id.starts_with("labels") && c.text.contains("Fog bank: Never at Seal Rocks")));
    }

    #[test]
    fn what_stays_wrong_comes_off_a_board_that_still_works() {
        let board = harbour();
        let unit = compiled(&board);
        let mut facts = facts(&[FERRY]);
        let questions = facts.start(&unit, board);
        let (result, _) = play(&mut facts, questions, |claim| {
            let wrong = ["Engine faults", "Fog share", "Fog bank", "It caused"].iter().any(|w| claim.contains(w));
            if wrong { ("contradicted", "There were 294 cancellations.", "yes") } else { ("supported", "There were 294 cancellations.", "no") }
        });
        assert_eq!(ids(&result["wrong"]).len(), 5, "{}", result["wrong"]);
        let left = facts.without_wrong()["board"].clone();
        let steps: Vec<&str> = left["steps"].as_array().unwrap().iter().map(|s| s["say"].as_str().unwrap()).collect();
        assert_eq!(steps, ["Ferries are cancelled for several reasons.", "Fog stopped 121 crossings of 294.", "Low tide comes third."]);
        assert_eq!(left["steps"][2]["do"], json!([{"on":"tide","op":"mark","what":"causes.2","as":"bad"}]));
        assert_eq!(left["views"].as_array().unwrap().iter().find(|v| v["id"] == "causes").unwrap()["rows"], json!([["Fog","121"],["Low tide","52"]]));
        assert!(!left["views"].to_string().contains("share") && left["answer"] == "Fog stopped the most crossings.");
        let unit = compiled(&left);
        assert!(claims(&unit).iter().all(|c| !["Engine faults", "Fog share", "Never at Seal Rocks", "It caused"].iter().any(|w| c.text.contains(w))));
    }
}
