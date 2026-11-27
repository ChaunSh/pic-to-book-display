use std::path::{Path, PathBuf};
use tauri::Manager;

use ptbook_core::paths::is_within;
use ptbook_core::portable;

/// Application data directories, resolved once at startup.
///
/// Standard mode:
/// ```text
/// %LOCALAPPDATA%/PicToBookDisplay/
/// ├── library/
/// │   ├── index.json
/// │   └── books/<book_id>/project.json
/// ├── cache/thumbnails/
/// ├── webview/            (WebView2 profile when portable)
/// └── temp/
/// ```
///
/// Portable mode: the same tree lives in `<exe dir>/data`, so the whole folder
/// can be copied (or kept on a USB stick) with every book, thumbnail and setting
/// inside it.
#[derive(Clone, Debug)]
pub struct AppDirs {
    pub data: PathBuf,
    pub library: PathBuf,
    pub books: PathBuf,
    pub cache: PathBuf,
    pub thumbnails: PathBuf,
    pub temp: PathBuf,
    /// True when `<exe dir>/data` is the root instead of `%LOCALAPPDATA%`.
    pub portable: bool,
}

impl AppDirs {
    fn from_data(data: PathBuf, portable: bool) -> Self {
        let library = data.join("library");
        let books = library.join("books");
        let cache = data.join("cache");
        let thumbnails = cache.join("thumbnails");
        let temp = data.join("temp");
        Self {
            data,
            library,
            books,
            cache,
            thumbnails,
            temp,
            portable,
        }
    }

    /// `%LOCALAPPDATA%\PicToBookDisplay`.
    pub fn standard(app: &tauri::AppHandle) -> Result<Self, String> {
        let base = app.path().local_data_dir().map_err(|e| e.to_string())?;
        Ok(Self::from_data(base.join("PicToBookDisplay"), false))
    }

    /// `<portable root>` (already proven writable by [`portable::prepare`]).
    pub fn portable(root: PathBuf) -> Self {
        Self::from_data(root, true)
    }

    /// Directory of the running executable, used for portable detection.
    pub fn exe_dir() -> Option<PathBuf> {
        std::env::current_exe()
            .ok()
            .and_then(|exe| exe.parent().map(Path::to_path_buf))
    }

    /// `Some(root)` when this copy is meant to be portable *and* the folder is
    /// writable. A read-only medium falls back to standard mode instead of
    /// silently losing every book.
    pub fn detect_portable() -> Option<PathBuf> {
        let exe_dir = Self::exe_dir()?;
        if !portable::is_portable(&exe_dir) {
            return None;
        }
        let root = portable::portable_data_dir(&exe_dir);
        if portable::prepare(&root) {
            Some(root)
        } else {
            None
        }
    }

    /// Keep the WebView2 profile (localStorage, GPU cache) inside the portable
    /// folder too; otherwise it would still land in `%LOCALAPPDATA%`.
    pub fn apply_webview_profile(&self) {
        if self.portable {
            std::env::set_var("WEBVIEW2_USER_DATA_FOLDER", self.data.join("webview"));
        }
    }

    pub fn ensure(&self) -> std::io::Result<()> {
        std::fs::create_dir_all(&self.books)?;
        std::fs::create_dir_all(&self.thumbnails)?;
        std::fs::create_dir_all(&self.temp)?;
        Ok(())
    }

    /// True when `target` lives inside the application data directory.
    /// Used to keep write/delete commands from ever touching user files.
    pub fn contains(&self, target: &Path) -> bool {
        is_within(&self.data, target)
    }
}
