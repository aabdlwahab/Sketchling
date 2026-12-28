//! The engine inside the desktop app. One instance holds one session, the way
//! one process does on the command line.
//!
//! The host writes text at `alloc(len)`, calls `open` with the arguments on
//! separate lines or `line` with one line of JSON, and reads `size()` bytes at
//! the address it gets back. Address 0 means that there is nothing to read.
use std::cell::RefCell;

use crate::host::{self, Session};

#[derive(Default)]
struct State {
    input: Vec<u8>,
    reply: Vec<u8>,
    session: Option<Session>,
}
thread_local!(static STATE: RefCell<State> = RefCell::default());

#[unsafe(no_mangle)]
extern "C" fn alloc(len: usize) -> *mut u8 {
    STATE.with_borrow_mut(|s| {
        s.input = vec![0; len];
        s.input.as_mut_ptr()
    })
}
#[unsafe(no_mangle)]
extern "C" fn size() -> usize {
    STATE.with_borrow(|s| s.reply.len())
}
fn answer(work: impl FnOnce(&mut State, Vec<u8>) -> anyhow::Result<Option<String>>) -> *const u8 {
    STATE.with_borrow_mut(|s| {
        let input = std::mem::take(&mut s.input);
        // A first letter tells the host whether it reads an answer or a problem.
        let reply = match work(s, input) {
            Ok(None) => return std::ptr::null(),
            Ok(Some(text)) => format!("+{text}"),
            Err(error) => format!("-{error:#}"),
        };
        s.reply = reply.into_bytes();
        s.reply.as_ptr()
    })
}
#[unsafe(no_mangle)]
extern "C" fn open() -> *const u8 {
    answer(|s, input| {
        let args = String::from_utf8(input)?;
        let args: Vec<&str> = args.lines().collect();
        let text = host::print(&args)?;
        if text.is_none() {
            s.session = Some(Session::open(&args)?);
        }
        Ok(text)
    })
}
#[unsafe(no_mangle)]
extern "C" fn line() -> *const u8 {
    answer(|s, input| {
        let session = s.session.as_mut().ok_or_else(|| anyhow::anyhow!("no session"))?;
        Ok(session.line(&input)?.map(|reply| reply.to_string()))
    })
}
