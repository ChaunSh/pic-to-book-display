//! Framework-free core for PicToBookDisplay.
//!
//! Everything in this crate is pure Rust: path handling, atomic file writes and
//! `.ptbook` archive packing/validation. The Tauri layer is a thin wrapper, so
//! this logic can be unit tested without a webview.

pub mod archive;
pub mod fsutil;
pub mod paths;
pub mod portable;
