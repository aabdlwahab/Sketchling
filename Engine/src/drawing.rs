//! Compile small, declarative requests into bounded, portable drawing records.
//! Only built-in compositions can construct operations. No markup or code is accepted.
use anyhow::{Context, Result, ensure};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::collections::HashSet;

pub const LIMIT: usize = 64 * 1024;
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Length {
    value: f64,
    unit: String,
}

#[derive(Deserialize, Clone, Copy, PartialEq, Eq, Hash)]
#[serde(rename_all = "lowercase")]
enum View {
    Square,
    Equation,
    Plot,
    Table,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct Source {
    page: u32,
    text: String,
    quote: String,
}

impl Source {
    fn check(&self) -> Result<()> {
        ensure!(
            self.page > 0 && self.page <= 10000,
            "source.page must be one-based"
        );
        ensure!(
            !self.quote.trim().is_empty()
                && self.quote.chars().count() <= 500
                && self.text.contains(&self.quote),
            "source.quote must match a passage in source.text"
        );
        Ok(())
    }
}

#[derive(Deserialize, Serialize, Clone, Copy, PartialEq, Eq, Hash)]
#[serde(rename_all = "lowercase")]
enum When {
    Start,
    During,
    End,
}
fn start() -> When {
    When::Start
}
fn full() -> f64 {
    1.0
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct Effect {
    event: String,
    sound: String,
    #[serde(default = "start")]
    when: When,
    #[serde(default = "full")]
    gain: f64,
}

#[derive(Deserialize)]
#[serde(tag = "composition", deny_unknown_fields)]
enum Request {
    #[serde(rename = "square-copies@1")]
    Square {
        side: Length,
        scale: u8,
        show: Vec<View>,
        #[serde(default)]
        cues: Option<Vec<String>>,
        #[serde(default)]
        effects: Vec<Effect>,
    },
    #[serde(rename = "session-lookup@1")]
    Session {
        #[serde(rename = "sessionId")]
        session_id: String,
        source: Source,
        #[serde(default)]
        effects: Vec<Effect>,
    },
    #[serde(rename = "hiding-places@1")]
    Hiding {
        #[serde(rename = "sofaPercent")]
        sofa_percent: u8,
        observed: String,
        #[serde(default)]
        effects: Vec<Effect>,
    },
    #[serde(rename = "source-answer@1")]
    Answer { answer: String, source: Source },
}

/// Each unit has an answer and optionally a drawing. An absent drawing is intentional.
pub fn compile(input: &[u8]) -> Result<Value> {
    ensure!(input.len() <= LIMIT, "drawing request exceeds 64 KiB");
    // A board has its own checks and may come from a language model.
    if let Ok(value) = serde_json::from_slice::<Value>(input)
        && value["composition"] == crate::board::NAME
    {
        return crate::board::compile(value, None, false)
            .map_err(|problems| anyhow::anyhow!("{}", problems.join("\n")));
    }
    let mut parser = serde_json::Deserializer::from_slice(input);
    let request: Request =
        serde_path_to_error::deserialize(&mut parser).context("invalid drawing request")?;
    parser.end()?;
    let (answer, mut drawing, source, effects) = match request {
        Request::Square {
            side,
            scale,
            show,
            cues,
            effects,
        } => {
            ensure!(
                matches!(side.unit.as_str(), "mm" | "cm" | "m" | "km" | "in" | "ft"),
                "side.unit must be a length unit"
            );
            ensure!(
                (0.01..=10000.0).contains(&side.value)
                    && (side.value * 100.0 - (side.value * 100.0).round()).abs() < 1e-8,
                "side.value must be 0.01 to 10000 with at most two decimal places"
            );
            ensure!(
                (2..=6).contains(&scale),
                "scale must be an integer from 2 to 6"
            );
            ensure!(
                !show.is_empty() && show.iter().collect::<HashSet<_>>().len() == show.len(),
                "show needs one or more distinct views"
            );
            let mut views = Vec::new();
            let has_square = show.contains(&View::Square);
            for view in show {
                views.push(match view {
                    View::Square => json!({"id":"board","kind":"geometry.square@1","side":"s","tileSide":"base"}),
                    View::Equation => json!({"id":"formula","kind":"equation@1","ref":"A"}),
                    View::Plot => json!({"id":"curve","kind":"plot@1","x":"s","y":"A"}),
                    View::Table => json!({"id":"values","kind":"table@1","columns":["s","A"]}),
                });
            }
            let s = side.value;
            let end = (s * f64::from(scale) * 100.).round() / 100.;
            let mut events =
                vec![json!({"id":"grow","op":"tween","target":"s","to":end,"easing":"linear"})];
            if has_square {
                events.push(json!({"id":"tiles","op":"reveal","target":"board.tiles"}));
            }
            if let Some(ids) = cues {
                ensure!(
                    ids.len() <= events.len()
                        && ids.iter().zip(&events).all(|(id, e)| e["id"] == *id),
                    "cues must follow the composition order and reference visible views"
                );
                events.truncate(ids.len());
            }
            let answer = if events.is_empty() {
                format!(
                    "The side is {s} {}. Multiply it by itself to find the area.",
                    side.unit
                )
            } else {
                format!(
                    "Each side grows by a factor of {scale}. The area grows by a factor of {scale} × {scale} = {}.",
                    scale * scale
                )
            };
            let record = json!({"id":"area","origin":"worked-example",
                "subject":[
                    {"id":"base","kind":"constant","unit":side.unit,"value":s},
                    {"id":"s","kind":"input","unit":side.unit,"initial":s,"range":[s/2.,end]},
                    {"id":"A","kind":"derived","unit":format!("{}²",side.unit),"expr":["pow","s",2]}
                ], "views":views,"events":events});
            (answer, record, None, effects)
        }
        Request::Session {
            session_id,
            source,
            effects,
        } => {
            source.check()?;
            ensure!(
                (1..=12).contains(&session_id.len())
                    && session_id
                        .bytes()
                        .all(|b| b.is_ascii_alphanumeric() || b == b'-'),
                "invalid example session ID"
            );
            let record = json!({"id":"session","origin":"source","sourceRef":"page",
                "subject":[
                    {"id":"cookie","kind":"entity","sessionId":session_id,"present":true},
                    {"id":"record","kind":"entity","sessionId":session_id,"present":true},
                    {"id":"lookup","kind":"relation","from":"cookie","to":"record","rule":"sessionLookup@1"}],
                "views":[{"id":"route","kind":"process.flow@1","nodes":["cookie","record"],"edge":"lookup"}],
                "events":[{"id":"logout","op":"set","target":"record.present","value":false},
                          {"id":"request","op":"trace","target":"lookup"}]});
            ("Signing out deletes the server’s session record. The browser can still send the cookie, but its ID no longer matches an active session.".into(),
             record,Some(source),effects)
        }
        Request::Hiding {
            sofa_percent,
            observed,
            effects,
        } => {
            ensure!(sofa_percent <= 100, "sofaPercent must be between 0 and 100");
            ensure!(
                matches!(observed.as_str(), "sofa" | "table"),
                "observed must be sofa or table"
            );
            ensure!(
                if observed == "sofa" {
                    sofa_percent > 0
                } else {
                    sofa_percent < 100
                },
                "the observed outcome has zero probability"
            );
            let record = json!({"id":"hiding","origin":"worked-example",
                "subject":[{"id":"cat","kind":"entity","observed":observed},
                           {"id":"sofa","kind":"constant","unit":"%","value":sofa_percent},
                           {"id":"table","kind":"constant","unit":"%","value":100-sofa_percent}],
                "views":[{"id":"room","kind":"illustration.hiding@1","subject":"cat","places":["sofa","table"]}],
                "events":[{"id":"sofaOdds","op":"reveal","target":"room.sofa"},
                          {"id":"tableOdds","op":"reveal","target":"room.table"},
                          {"id":"look","op":"inspect","target":"cat"},
                          {"id":"find","op":"resolve","target":"cat"}]});
            ("One cat can be in either place. The percentages describe the chances. Looking tells us what actually happened.".into(),record,None,effects)
        }
        Request::Answer { answer, source } => {
            source.check()?;
            ensure!(
                (1..=1200).contains(&answer.trim().chars().count()),
                "answer must have 1 to 1200 characters"
            );
            return Ok(json!({"answer":answer,"source":source}));
        }
    };
    let events = drawing["events"].as_array().unwrap();
    let mut used = HashSet::new();
    ensure!(effects.len() <= 64, "too many effects");
    for (i, effect) in effects.iter().enumerate() {
        let e = events
            .iter()
            .find(|e| e["id"] == effect.event)
            .with_context(|| format!("effects[{i}] references unknown event"))?;
        ensure!(
            effect.when == When::Start || e["op"] == "tween" || e["op"] == "inspect",
            "effects[{i}] needs a timed motion"
        );
        ensure!(
            matches!(
                effect.sound.as_str(),
                "pencil" | "tap" | "sweep" | "landing" | "pop" | "dial" | "erase" | "stamp"
            ) && (effect.when != When::During || effect.sound == "pencil"),
            "effects[{i}] invalid sample or loop"
        );
        ensure!(
            (0.0..=1.0).contains(&effect.gain) && used.insert((&effect.event, effect.when)),
            "effects[{i}] invalid gain or duplicate edge"
        );
    }
    drawing["effects"] = json!(effects);
    drawing["version"] = json!("drawing.v1");
    drawing["alt"] = json!(answer);
    let mut unit = json!({"answer":answer,"drawing":drawing});
    if let Some(source) = source {
        unit["source"] = json!(source)
    }
    Ok(unit)
}
