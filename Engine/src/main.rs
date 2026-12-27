//! Sketchling's lesson engine.
//!
//! `sketchling-engine tools` prints the model's tool list.
//! `sketchling-engine session <quick|detailed|deep|follow-up>` reads one
//! show_steps call per line (the tool's JSON arguments) and answers each with
//! one line: {"ok":true,"result":…,"lesson":…} or {"ok":false,"error":…}.
//! The result goes back to the model; the lesson is everything accepted so far.
//! `board` reads what the lesson is about on the first line ({"pages":…}), then
//! one {"board":…,"lenient":false} per line, and answers {"ok":true,"unit":…} or
//! {"ok":false,"problems":[…]}.
//! `facts` reads the original document on the first line ({"pages":…}), then
//! {"unit":…,"board":…} to check a board, {"changes":…} to try new wording or
//! {"drop":true} to take what is wrong off it. While it answers {"questions":[…]},
//! the teacher's replies go back as {"answers":[…]}. It ends with a {"result":…}.
//! `drawing` compiles a JSON request per line independently of chapter sessions.
mod lesson;
#[allow(dead_code)] // The player half (frame) is drawn in JavaScript here.
mod visuals;

use std::io::{BufRead as _, Read as _, Write as _};

use anyhow::{Result, bail};
use serde_json::{Value, json};

fn main() -> Result<()> {
    let args: Vec<String> = std::env::args().skip(1).collect();
    match args.first().map(String::as_str) {
        Some("drawing") => {
            let mut out = std::io::stdout().lock();
            let mut input = std::io::stdin().lock();
            let mut line = Vec::new();
            loop {
                line.clear();
                let limit = sketchling_engine::drawing::LIMIT as u64 + 1;
                if input.by_ref().take(limit).read_until(b'\n', &mut line)? == 0 {
                    break;
                }
                if line.last() == Some(&b'\n') {
                    line.pop();
                } else if line.len() as u64 == limit {
                    input.skip_until(b'\n')?;
                }
                let reply = match sketchling_engine::drawing::compile(&line) {
                    Ok(unit) => json!({"ok":true,"unit":unit}),
                    Err(error) => json!({"ok":false,"error":format!("{error:#}")}),
                };
                writeln!(out, "{reply}")?;
                out.flush()?;
            }
            Ok(())
        }
        Some("board") => board_session(),
        Some("facts") => facts_session(),
        Some("board-form") => {
            let depth = args.get(1).map(String::as_str).unwrap_or("detailed");
            let pictures = args.get(2).is_some_and(|a| a == "pictures");
            println!("{}", sketchling_engine::board::form(depth, pictures));
            Ok(())
        }
        Some("board-depth") => {
            let depth = args.get(1).map(String::as_str).unwrap_or("detailed");
            println!("{}", sketchling_engine::board::instructions(depth));
            Ok(())
        }
        Some("tools") => {
            println!("{}", lesson::tool_specs());
            Ok(())
        }
        Some("depth") => {
            println!(
                "{}",
                parse_depth(args.get(1).map(String::as_str).unwrap_or("detailed"))?
                    .unwrap_or_default()
                    .instructions()
            );
            Ok(())
        }
        Some("session") => session(args.get(1).map(String::as_str).unwrap_or("detailed")),
        _ => bail!(
            "usage: sketchling-engine drawing | board | facts | board-form <depth> [pictures] | board-depth <depth> | tools | depth <depth> | session <quick|detailed|deep|follow-up>"
        ),
    }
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

fn session(depth: &str) -> Result<()> {
    let depth = parse_depth(depth)?;
    let mut lesson = lesson::Lesson::new(depth);
    let stdin = std::io::stdin();
    let mut stdout = std::io::stdout().lock();
    for line in stdin.lock().lines() {
        let line = line?;
        if line.trim().is_empty() {
            continue;
        }
        let answer = match serde_json::from_str::<Value>(&line)
            .map_err(anyhow::Error::from)
            .and_then(|args| lesson.submit(args))
        {
            Ok(result) => {
                json!({"ok": true, "result": result, "lesson": lesson.snapshot("lesson", false)})
            }
            Err(error) => json!({"ok": false, "error": format!("{error:#}")}),
        };
        writeln!(stdout, "{answer}")?;
        stdout.flush()?;
    }
    Ok(())
}

/// Boards written by a language model, checked against one document.
fn board_session() -> Result<()> {
    use sketchling_engine::{board, drawing::LIMIT};
    let mut lines = std::io::stdin().lock().split(b'\n');
    let mut out = std::io::stdout().lock();
    let Some(first) = lines.next() else {
        return Ok(());
    };
    let context: board::Context = serde_json::from_slice(&first?)?;
    for line in lines {
        let line = line?;
        let checked = if line.len() > LIMIT {
            Err(vec!["the board is larger than 64 KiB".to_owned()])
        } else {
            match serde_json::from_slice::<Value>(&line) {
                Ok(mut request) => {
                    let lenient = request["lenient"] == true;
                    board::compile(request["board"].take(), Some(&context), lenient)
                }
                Err(error) => Err(vec![format!("the board is not complete JSON: {error}")]),
            }
        };
        let reply = match checked {
            Ok(unit) => json!({"ok":true,"unit":unit}),
            Err(problems) => json!({"ok":false,"problems":problems}),
        };
        writeln!(out, "{reply}")?;
        out.flush()?;
    }
    Ok(())
}

/// What a board claims, next to the passages of its document.
fn facts_session() -> Result<()> {
    use sketchling_engine::board::facts;
    let mut lines = std::io::stdin().lock().split(b'\n');
    let mut out = std::io::stdout().lock();
    let Some(first) = lines.next() else {
        return Ok(());
    };
    let mut facts = facts::Facts::new(serde_json::from_slice(&first?)?);
    for line in lines {
        let mut request: Value = serde_json::from_slice(&line?)?;
        let questions = if let Some(replies) = request["answers"].as_array() {
            facts.answer(replies)
        } else if request["changes"].is_object() {
            facts.retry(&request["changes"])
        } else if request["unit"].is_object() {
            let board = request["board"].take();
            facts.start(&request["unit"], board)
        } else {
            vec![]
        };
        let reply = if request["drop"] == true {
            json!({"ok":true,"result":facts.without_wrong()})
        } else if questions.is_empty() {
            json!({"ok":true,"result":facts.result()})
        } else {
            json!({"ok":true,"questions":questions})
        };
        writeln!(out, "{reply}")?;
        out.flush()?;
    }
    Ok(())
}
