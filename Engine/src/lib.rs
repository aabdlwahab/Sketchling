//! Public drawing compiler. Hosts own model access, audio, and storage.
pub mod assembly;
pub mod assets;
pub mod board;
pub mod drawing;
pub mod formula;
pub mod host;
pub mod lesson;
#[allow(dead_code)] // The player half (frame) is drawn in JavaScript here.
mod visuals;
#[cfg(target_arch = "wasm32")]
mod wasm;
pub mod worked;
