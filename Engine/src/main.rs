//! Sketchling's lesson engine on the command line. See `host` for what it answers.
use std::io::{BufRead as _, Read as _, Write as _};

use anyhow::Result;
use sketchling_engine::{drawing::LIMIT, host};

fn main() -> Result<()> {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let args: Vec<&str> = args.iter().map(String::as_str).collect();
    let mut out = std::io::stdout().lock();
    if let Some(text) = host::print(&args)? {
        writeln!(out, "{text}")?;
        return Ok(());
    }
    let mut session = host::Session::open(&args)?;
    // A drawing request can come from anyone, so no more of it is read than allowed.
    let limit = if args[0] == "drawing" { LIMIT as u64 + 1 } else { u64::MAX };
    let mut input = std::io::stdin().lock();
    let mut line = Vec::new();
    loop {
        line.clear();
        if input.by_ref().take(limit).read_until(b'\n', &mut line)? == 0 {
            return Ok(());
        }
        if line.last() == Some(&b'\n') {
            line.pop();
        } else if line.len() as u64 == limit {
            input.skip_until(b'\n')?;
        }
        if let Some(reply) = session.line(&line)? {
            writeln!(out, "{reply}")?;
            out.flush()?;
        }
    }
}
