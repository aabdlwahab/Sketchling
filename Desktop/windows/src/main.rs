//! What only Windows can tell the desktop app. It stays open: one JSON object a
//! line in and out, until the app closes the input.
//!   highlight    the highlighted words of the app in front, and its window's title
//!   windows      the windows from front to back, in screen pixels
#![windows_subsystem = "windows"]

use serde_json::{json, Value};
use std::io::{BufRead, Write};
use std::{ptr, thread, time::Duration};

type Handle = isize;

#[repr(C)]
#[derive(Default)]
struct Rect {
    left: i32,
    top: i32,
    right: i32,
    bottom: i32,
}

#[link(name = "user32", kind = "raw-dylib")]
extern "system" {
    fn SetProcessDpiAwarenessContext(context: isize) -> i32;
    fn GetForegroundWindow() -> Handle;
    fn GetWindowTextW(window: Handle, text: *mut u16, most: i32) -> i32;
    fn IsWindowVisible(window: Handle) -> i32;
    fn IsIconic(window: Handle) -> i32;
    fn GetTopWindow(window: Handle) -> Handle;
    fn GetWindow(window: Handle, which: u32) -> Handle;
    fn GetWindowRect(window: Handle, place: *mut Rect) -> i32;
    fn GetAsyncKeyState(key: i32) -> i16;
    fn keybd_event(key: u8, scan: u8, flags: u32, extra: usize);
    fn CreateWindowExW(extended: u32, class: *const u16, name: *const u16, style: u32, x: i32, y: i32, width: i32, height: i32, parent: Handle, menu: Handle, instance: Handle, extra: *const u8) -> Handle;
    fn GetClipboardSequenceNumber() -> u32;
    fn OpenClipboard(owner: Handle) -> i32;
    fn CloseClipboard() -> i32;
    fn EmptyClipboard() -> i32;
    fn EnumClipboardFormats(format: u32) -> u32;
    fn GetClipboardData(format: u32) -> Handle;
    fn SetClipboardData(format: u32, memory: Handle) -> Handle;
}
#[link(name = "kernel32", kind = "raw-dylib")]
extern "system" {
    fn GlobalAlloc(flags: u32, size: usize) -> Handle;
    fn GlobalFree(memory: Handle) -> Handle;
    fn GlobalSize(memory: Handle) -> usize;
    fn GlobalLock(memory: Handle) -> *mut u8;
    fn GlobalUnlock(memory: Handle) -> i32;
}
#[link(name = "dwmapi", kind = "raw-dylib")]
extern "system" {
    fn DwmGetWindowAttribute(window: Handle, what: u32, value: *mut u8, size: u32) -> i32;
}

fn wait(ms: u64) {
    thread::sleep(Duration::from_millis(ms));
}
fn title(window: Handle) -> String {
    let mut text = [0u16; 512];
    let count = unsafe { GetWindowTextW(window, text.as_mut_ptr(), 512) }.max(0) as usize;
    String::from_utf16_lossy(&text[..count])
}

/// The clipboard, held open while this lives. Another app may have it for a moment.
struct Clipboard;
impl Clipboard {
    fn open(owner: Handle) -> Option<Self> {
        for _ in 0..25 {
            if unsafe { OpenClipboard(owner) } != 0 {
                return Some(Self);
            }
            wait(15);
        }
        None
    }
    fn bytes(&self, format: u32) -> Option<Vec<u8>> {
        unsafe {
            let memory = GetClipboardData(format);
            if memory == 0 {
                return None;
            }
            let (size, at) = (GlobalSize(memory), GlobalLock(memory));
            if at.is_null() {
                return None;
            }
            let bytes = std::slice::from_raw_parts(at, size).to_vec();
            GlobalUnlock(memory);
            Some(bytes)
        }
    }
    fn everything(&self) -> Vec<(u32, Vec<u8>)> {
        let (mut kept, mut format) = (Vec::new(), 0);
        loop {
            format = unsafe { EnumClipboardFormats(format) };
            if format == 0 {
                return kept;
            }
            // These are pictures of the system instead of memory. Windows makes
            // them again from the others.
            if [2, 3, 9, 14, 0x82, 0x83, 0x8e].contains(&format) {
                continue;
            }
            if let Some(bytes) = self.bytes(format).filter(|b| !b.is_empty()) {
                kept.push((format, bytes));
            }
        }
    }
    fn put_back(&self, kept: &[(u32, Vec<u8>)]) {
        unsafe {
            EmptyClipboard();
            for (format, bytes) in kept {
                let memory = GlobalAlloc(2, bytes.len());
                let at = if memory == 0 { ptr::null_mut() } else { GlobalLock(memory) };
                if at.is_null() {
                    continue;
                }
                ptr::copy_nonoverlapping(bytes.as_ptr(), at, bytes.len());
                GlobalUnlock(memory);
                if SetClipboardData(*format, memory) == 0 {
                    GlobalFree(memory);
                }
            }
        }
    }
    fn words(&self) -> String {
        let bytes = self.bytes(13).unwrap_or_default();
        let units: Vec<u16> = bytes.chunks_exact(2).map(|b| u16::from_le_bytes([b[0], b[1]])).take_while(|u| *u != 0).collect();
        String::from_utf16_lossy(&units)
    }
}
impl Drop for Clipboard {
    fn drop(&mut self) {
        unsafe { CloseClipboard() };
    }
}

/// Copies the highlighted words and puts the clipboard back as it was. Ctrl+Insert
/// copies everywhere, and unlike Ctrl+C it never stops a program in a terminal.
fn highlight(owner: Handle) -> Value {
    let window = unsafe { GetForegroundWindow() };
    let name = title(window);
    let nothing = json!({"name": name, "text": ""});
    if window == 0 {
        return nothing;
    }
    let Some(kept) = Clipboard::open(owner).map(|c| c.everything()) else {
        return json!({"problem": "Another app is using the clipboard. Try again."});
    };
    // The shortcut's own keys must be up, or the app sees a different one.
    let held = || [0x10, 0x11, 0x12, 0x5b, 0x5c].iter().any(|key| unsafe { GetAsyncKeyState(*key) } < 0);
    for _ in 0..50 {
        if !held() {
            break;
        }
        wait(20);
    }
    unsafe {
        if GetForegroundWindow() != window {
            return nothing;
        }
        let before = GetClipboardSequenceNumber();
        keybd_event(0x11, 0x1d, 0, 0);
        keybd_event(0x2d, 0x52, 1, 0);
        keybd_event(0x2d, 0x52, 3, 0);
        keybd_event(0x11, 0x1d, 2, 0);
        for _ in 0..35 {
            if GetClipboardSequenceNumber() != before {
                break;
            }
            wait(20);
        }
        if GetClipboardSequenceNumber() == before {
            return nothing;
        }
    }
    wait(40);
    let Some(board) = Clipboard::open(owner) else { return nothing };
    let text = board.words();
    board.put_back(&kept);
    json!({"name": name, "text": text})
}

fn windows() -> Value {
    let (mut found, mut window) = (Vec::new(), unsafe { GetTopWindow(0) });
    for _ in 0..3000 {
        if window == 0 {
            break;
        }
        let (mut place, mut hidden) = (Rect::default(), 0u32);
        let name = title(window);
        unsafe {
            if IsWindowVisible(window) != 0 && IsIconic(window) == 0 && !name.is_empty() && name != "Program Manager" {
                DwmGetWindowAttribute(window, 14, ptr::addr_of_mut!(hidden).cast(), 4);
                // Without the invisible edge that Windows keeps around a window.
                if hidden == 0 && (DwmGetWindowAttribute(window, 9, ptr::addr_of_mut!(place).cast(), 16) == 0 || GetWindowRect(window, &mut place) != 0) {
                    found.push(json!({"name": name, "x": place.left, "y": place.top, "width": place.right - place.left, "height": place.bottom - place.top}));
                }
            }
            window = GetWindow(window, 2);
        }
    }
    json!({ "windows": found })
}

fn main() {
    let class: Vec<u16> = "STATIC\0".encode_utf16().collect();
    // Real pixels on every screen, and a window to own the clipboard with.
    let owner = unsafe {
        SetProcessDpiAwarenessContext(-4);
        CreateWindowExW(0, class.as_ptr(), ptr::null(), 0, 0, 0, 0, 0, -3, 0, 0, ptr::null())
    };
    for line in std::io::stdin().lock().lines() {
        let Ok(input) = line.map(|l| serde_json::from_str::<Value>(&l).unwrap_or_default()) else { return };
        let mut reply = match input["do"].as_str() {
            Some("highlight") => highlight(owner),
            Some("windows") => windows(),
            _ => json!({"problem": "Unknown request."}),
        };
        reply["id"] = input["id"].clone();
        let mut out = std::io::stdout().lock();
        if writeln!(out, "{reply}").and_then(|_| out.flush()).is_err() {
            return;
        }
    }
}
