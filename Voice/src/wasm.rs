//! The door for Desktop/host/voice-worker.js: numbers and bytes only.
use crate::Narrator;
use std::cell::RefCell;

// The libraries ask for chance in order to mix hash tables and seed what is never
// used. Speech has a seed of its own, so the same words always sound the same.
#[unsafe(no_mangle)]
unsafe extern "Rust" fn __getrandom_v03_custom(to: *mut u8, length: usize) -> Result<(), core::num::NonZeroU32> {
    for i in 0..length {
        unsafe { to.add(i).write((i as u8).wrapping_mul(167).wrapping_add(13)) };
    }
    Ok(())
}

thread_local! {
    static GIVEN: RefCell<Vec<Vec<u8>>> = const { RefCell::new(vec![]) };
    static NARRATOR: RefCell<Option<Narrator>> = const { RefCell::new(None) };
    static REPLY: RefCell<Vec<u8>> = const { RefCell::new(vec![]) };
}
fn reply(bytes: Vec<u8>) -> *const u8 {
    REPLY.with_borrow_mut(|r| {
        *r = bytes;
        r.as_ptr()
    })
}
/// Room for the next file or text. They are used in the order they were given.
#[unsafe(no_mangle)]
pub extern "C" fn room(length: usize) -> *mut u8 {
    GIVEN.with_borrow_mut(|g| {
        g.push(vec![0; length]);
        g.last_mut().unwrap().as_mut_ptr()
    })
}
#[unsafe(no_mangle)]
pub extern "C" fn size() -> usize {
    REPLY.with_borrow(Vec::len)
}
fn given() -> Vec<Vec<u8>> {
    GIVEN.with_borrow_mut(std::mem::take)
}
/// Reads the six files of the voice, in the order of Desktop/voice.json.
#[unsafe(no_mangle)]
pub extern "C" fn load() -> *const u8 {
    match Narrator::new(given()) {
        Ok(narrator) => {
            NARRATOR.set(Some(narrator));
            reply(b"+".to_vec())
        }
        Err(e) => reply(format!("-{e}").into_bytes()),
    }
}
/// The start of every word as JSON, a new line, and the sound in 16 bits.
#[unsafe(no_mangle)]
pub extern "C" fn narrate() -> *const u8 {
    let text = String::from_utf8(given().pop().unwrap_or_default()).unwrap_or_default();
    let said = NARRATOR.with_borrow(|n| n.as_ref().ok_or("The voice is not loaded.".into()).and_then(|n| n.narrate(&text)));
    match said {
        Ok((sound, starts)) => {
            let starts: Vec<f32> = starts.into_iter().map(|s| (s * 1000.0).round() / 1000.0).collect();
            let mut out = format!("+{}\n", serde_json::to_string(&starts).unwrap_or_default()).into_bytes();
            out.extend(sound.iter().flat_map(|v| ((v.clamp(-1.0, 1.0) * 32767.0) as i16).to_le_bytes()));
            reply(out)
        }
        Err(e) => reply(format!("-{e}").into_bytes()),
    }
}
