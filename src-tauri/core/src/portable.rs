//! Portable (single-folder) mode.
//!
//! A copy of the application whose folder contains `portable.txt` — or a `data`
//! directory — keeps *all* state next to the executable instead of in
//! `%LOCALAPPDATA%`. That makes the folder copyable, e.g. onto a USB stick.

use std::path::{Path, PathBuf};

/// Marker file next to the executable that requests portable mode.
pub const PORTABLE_MARKER: &str = "portable.txt";

/// Sub-folder holding every piece of state in portable mode.
pub const PORTABLE_DATA_DIR: &str = "data";

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum DataMode {
    /// `%LOCALAPPDATA%\PicToBookDisplay`
    Standard,
    /// `<exe dir>\data`
    Portable,
}

/// Portable mode is requested by a marker file or by an existing data folder.
pub fn is_portable(exe_dir: &Path) -> bool {
    exe_dir.join(PORTABLE_MARKER).is_file() || exe_dir.join(PORTABLE_DATA_DIR).is_dir()
}

pub fn portable_data_dir(exe_dir: &Path) -> PathBuf {
    exe_dir.join(PORTABLE_DATA_DIR)
}

/// Pick the data root. `exe_dir` is `None` when the current executable path is
/// unavailable, which simply means standard mode.
pub fn resolve_data_root(exe_dir: Option<&Path>, standard: &Path) -> (PathBuf, DataMode) {
    match exe_dir {
        Some(dir) if is_portable(dir) => (portable_data_dir(dir), DataMode::Portable),
        _ => (standard.to_path_buf(), DataMode::Standard),
    }
}

/// Create the root and prove it is writable.
///
/// Portable media can be read-only (a locked SD card, an optical disc); in that
/// case the caller must fall back to the standard location rather than lose the
/// user's library.
pub fn prepare(root: &Path) -> bool {
    if std::fs::create_dir_all(root).is_err() {
        return false;
    }
    let probe = root.join(".ptb-write-test");
    match std::fs::write(&probe, b"ok") {
        Ok(()) => {
            let _ = std::fs::remove_file(&probe);
            true
        }
        Err(_) => false,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicU32, Ordering};

    static COUNTER: AtomicU32 = AtomicU32::new(0);

    fn temp_dir(label: &str) -> PathBuf {
        let id = COUNTER.fetch_add(1, Ordering::Relaxed);
        let dir = std::env::temp_dir().join(format!(
            "ptb-portable-{}-{}-{}",
            label,
            std::process::id(),
            id
        ));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn standard_mode_without_marker() {
        let exe = temp_dir("standard");
        let fallback = PathBuf::from(r"C:\Users\x\AppData\Local\PicToBookDisplay");
        let (root, mode) = resolve_data_root(Some(&exe), &fallback);
        assert_eq!(mode, DataMode::Standard);
        assert_eq!(root, fallback);
        assert!(!is_portable(&exe));
        std::fs::remove_dir_all(&exe).ok();
    }

    #[test]
    fn marker_file_switches_to_portable() {
        let exe = temp_dir("marker");
        std::fs::write(exe.join(PORTABLE_MARKER), b"portable").unwrap();
        let fallback = PathBuf::from(r"C:\Users\x\AppData\Local\PicToBookDisplay");
        let (root, mode) = resolve_data_root(Some(&exe), &fallback);
        assert_eq!(mode, DataMode::Portable);
        assert_eq!(root, exe.join("data"));
        std::fs::remove_dir_all(&exe).ok();
    }

    #[test]
    fn data_folder_alone_switches_to_portable() {
        let exe = temp_dir("folder");
        std::fs::create_dir_all(exe.join(PORTABLE_DATA_DIR)).unwrap();
        let fallback = PathBuf::from(r"D:\fallback");
        let (root, mode) = resolve_data_root(Some(&exe), &fallback);
        assert_eq!(mode, DataMode::Portable);
        assert_eq!(root, exe.join("data"));
        std::fs::remove_dir_all(&exe).ok();
    }

    #[test]
    fn missing_exe_dir_falls_back() {
        let fallback = PathBuf::from(r"D:\fallback");
        let (root, mode) = resolve_data_root(None, &fallback);
        assert_eq!(mode, DataMode::Standard);
        assert_eq!(root, fallback);
    }

    #[test]
    fn prepare_creates_a_writable_root_and_cleans_up() {
        let exe = temp_dir("prepare");
        let root = exe.join("data");
        assert!(prepare(&root));
        assert!(root.is_dir());
        assert!(!root.join(".ptb-write-test").exists());
        std::fs::remove_dir_all(&exe).ok();
    }
}
