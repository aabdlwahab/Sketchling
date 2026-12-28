//! What the app asks the engine, for the command line and for WebAssembly.
//!
//! `print` answers at once: `tools` is the model's tool list, `depth`,
//! `board-form` and `board-depth` are texts for one depth.
//! A `Session` answers one line of JSON for every line it gets:
//! - `session <quick|detailed|deep|follow-up>` takes one show_steps call per
//!   line (the tool's JSON arguments) and answers {"ok":true,"result":…,"lesson":…}
//!   or {"ok":false,"error":…}. The result goes back to the model; the lesson is
//!   everything accepted so far.
//! - `board` takes what the lesson is about on the first line ({"pages":…}) and
//!   gives no answer to it, then one {"board":…,"lenient":false} per line, and
//!   answers {"ok":true,"unit":…} or {"ok":false,"problems":[…]}.
//! - `drawing` compiles one JSON request per line, each on its own.
use anyhow::{Result, bail};
use serde_json::{Value, json};

use crate::{board, drawing, lesson};

pub fn print(args: &[&str]) -> Result<Option<String>> {
    let depth = args.get(1).copied().unwrap_or("detailed");
    Ok(Some(match args.first().copied().unwrap_or_default() {
        "board-form" => board::form(depth, args.get(2) == Some(&"pictures")).to_string(),
        "board-depth" => board::instructions(depth).to_owned(),
        "tools" => lesson::tool_specs().to_string(),
        "depth" => parse_depth(depth)?.unwrap_or_default().instructions().to_owned(),
        _ => return Ok(None),
    }))
}

fn parse_depth(depth: &str) -> Result<Option<lesson::Depth>> {
    Ok(match depth {
        "quick" => Some(lesson::Depth::Quick),
        "detailed" => Some(lesson::Depth::Detailed),
        "deep" => Some(lesson::Depth::Deep),
        "follow-up" => None,
        other => bail!("unknown depth {other}"),
    })
}

pub enum Session {
    Drawing,
    Board(Option<board::Context>),
    Lesson(Box<lesson::Lesson>),
}

impl Session {
    pub fn open(args: &[&str]) -> Result<Self> {
        Ok(match args.first().copied().unwrap_or_default() {
            "drawing" => Self::Drawing,
            "board" => Self::Board(None),
            "session" => Self::Lesson(Box::new(lesson::Lesson::new(parse_depth(args.get(1).copied().unwrap_or("detailed"))?))),
            _ => bail!(
                "usage: sketchling-engine drawing | board | board-form <depth> [pictures] | board-depth <depth> | tools | depth <depth> | session <quick|detailed|deep|follow-up>"
            ),
        })
    }

    pub fn line(&mut self, line: &[u8]) -> Result<Option<Value>> {
        Ok(Some(match self {
            Self::Drawing => match drawing::compile(line) {
                Ok(unit) => json!({"ok":true,"unit":unit}),
                Err(error) => json!({"ok":false,"error":format!("{error:#}")}),
            },
            // Boards written by a language model, checked against one document.
            Self::Board(context) => {
                let Some(about) = context else {
                    *context = Some(serde_json::from_slice(line)?);
                    return Ok(None);
                };
                let checked = if line.len() > drawing::LIMIT {
                    Err(vec!["the board is larger than 64 KiB".to_owned()])
                } else {
                    match serde_json::from_slice::<Value>(line) {
                        Ok(mut request) => {
                            let lenient = request["lenient"] == true;
                            board::compile(request["board"].take(), Some(about), lenient)
                        }
                        Err(error) => Err(vec![format!("the board is not complete JSON: {error}")]),
                    }
                };
                match checked {
                    Ok(unit) => json!({"ok":true,"unit":unit}),
                    Err(problems) => json!({"ok":false,"problems":problems}),
                }
            }
            Self::Lesson(lesson) => {
                if line.trim_ascii().is_empty() {
                    return Ok(None);
                }
                match serde_json::from_slice::<Value>(line).map_err(anyhow::Error::from).and_then(|args| lesson.submit(args)) {
                    Ok(result) => json!({"ok": true, "result": result, "lesson": lesson.snapshot("lesson", false)}),
                    Err(error) => json!({"ok": false, "error": format!("{error:#}")}),
                }
            }
        }))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_board_session_first_hears_what_the_lesson_is_about() {
        let mut session = Session::open(&["board"]).unwrap();
        assert!(session.line(br#"{"pages":["Water is wet."],"question":"","seen":"","pictures":true,"depth":"quick"}"#).unwrap().is_none());
        let reply = session.line(b"{").unwrap().unwrap();
        assert!(reply["ok"] == false && reply["problems"][0].as_str().unwrap().contains("not complete JSON"));
        assert!(Session::open(&["nothing"]).is_err() && Session::open(&["session", "huge"]).is_err());
    }
    #[test]
    fn texts_are_printed_and_sessions_are_not() {
        assert!(print(&["board-form", "quick", "pictures"]).unwrap().unwrap().starts_with('{'));
        assert!(print(&["drawing"]).unwrap().is_none());
    }
}
