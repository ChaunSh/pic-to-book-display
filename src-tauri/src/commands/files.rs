use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

use serde::Serialize;
use tauri::State;

use ptbook_core::fsutil::{self, failed};

use crate::services::dirs::AppDirs;

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct AppInfo {
    pub data_dir: String,
    pub library_dir: String,
    pub books_dir: String,
    pub cache_dir: String,
    pub thumbnails_dir: String,
    pub temp_dir: String,
    pub version: String,
    /// True when the data folder lives next to the executable.
    pub portable: bool,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct FileInfoDto {
    pub path: String,
    pub name: String,
    pub size: u64,
    /// Filesystem last-modified time in milliseconds since the Unix epoch.
    pub modified: i64,
}

fn to_file_info(path: &Path) -> Option<FileInfoDto> {
    let meta = std::fs::metadata(path).ok()?;
    if !meta.is_file() {
        return None;
    }
    let modified = meta
        .modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0);
    Some(FileInfoDto {
        path: path.to_string_lossy().to_string(),
        name: path
            .file_name()
            .map(|n| n.to_string_lossy().to_string())
            .unwrap_or_default(),
        size: meta.len(),
        modified,
    })
}

#[tauri::command]
pub fn app_info(dirs: State<'_, AppDirs>) -> AppInfo {
    AppInfo {
        data_dir: dirs.data.to_string_lossy().to_string(),
        library_dir: dirs.library.to_string_lossy().to_string(),
        books_dir: dirs.books.to_string_lossy().to_string(),
        cache_dir: dirs.cache.to_string_lossy().to_string(),
        thumbnails_dir: dirs.thumbnails.to_string_lossy().to_string(),
        temp_dir: dirs.temp.to_string_lossy().to_string(),
        version: env!("CARGO_PKG_VERSION").to_string(),
        portable: dirs.portable,
    }
}

/// Read any local file as raw bytes. The response is an ArrayBuffer on the JS
/// side, which the frontend wraps in a Blob URL (no base64 overhead, and the
/// original file is never modified).
#[tauri::command]
pub fn read_bytes(path: String) -> Result<tauri::ipc::Response, String> {
    let data = std::fs::read(&path).map_err(|e| format!("Could not read {path}: {e}"))?;
    Ok(tauri::ipc::Response::new(data))
}

#[tauri::command]
pub fn write_bytes(dirs: State<'_, AppDirs>, path: String, bytes: Vec<u8>) -> Result<(), String> {
    let target = PathBuf::from(&path);
    guard(&dirs, &target)?;
    fsutil::write_atomic(&target, &bytes)
}

#[tauri::command]
pub fn read_text(path: String) -> Result<Option<String>, String> {
    Ok(fsutil::read_text_with_backup(Path::new(&path)))
}

#[tauri::command]
pub fn write_text_atomic(
    dirs: State<'_, AppDirs>,
    path: String,
    contents: String,
) -> Result<(), String> {
    let target = PathBuf::from(&path);
    guard(&dirs, &target)?;
    fsutil::write_atomic(&target, contents.as_bytes())
}

#[tauri::command]
pub fn delete_path(dirs: State<'_, AppDirs>, path: String) -> Result<(), String> {
    let target = PathBuf::from(&path);
    guard(&dirs, &target)?;
    if !target.exists() {
        return Ok(());
    }
    if target.is_dir() {
        std::fs::remove_dir_all(&target).map_err(|e| failed("remove directory", &target, e))
    } else {
        std::fs::remove_file(&target).map_err(|e| failed("remove file", &target, e))
    }
}

#[tauri::command]
pub fn path_exists(path: String) -> bool {
    Path::new(&path).exists()
}

/// Immediate sub-directory names of `path` (used to rebuild the book index).
#[tauri::command]
pub fn list_subdirs(path: String) -> Result<Vec<String>, String> {
    let dir = Path::new(&path);
    if !dir.is_dir() {
        return Ok(Vec::new());
    }
    let mut out = Vec::new();
    for entry in std::fs::read_dir(dir)
        .map_err(|e| failed("list directory", dir, e))?
        .flatten()
    {
        if entry.file_type().map(|t| t.is_dir()).unwrap_or(false) {
            out.push(entry.file_name().to_string_lossy().to_string());
        }
    }
    out.sort();
    Ok(out)
}

#[tauri::command]
pub fn list_images_recursive(root: String, limit: Option<usize>) -> Result<Vec<FileInfoDto>, String> {
    let root_path = Path::new(&root);
    if !root_path.is_dir() {
        return Err(format!("{root} is not a folder"));
    }
    let mut found = Vec::new();
    fsutil::walk_images(root_path, &mut found, 0, limit.unwrap_or(200_000));
    let mut out = Vec::with_capacity(found.len());
    for path in found {
        if let Some(info) = to_file_info(&path) {
            out.push(info);
        }
    }
    Ok(out)
}

#[tauri::command]
pub fn file_infos(paths: Vec<String>) -> Result<Vec<FileInfoDto>, String> {
    let mut out = Vec::with_capacity(paths.len());
    for p in paths {
        if let Some(info) = to_file_info(Path::new(&p)) {
            out.push(info);
        }
    }
    Ok(out)
}

fn guard(dirs: &AppDirs, target: &Path) -> Result<(), String> {
    if !dirs.contains(target) {
        return Err(format!(
            "Refused: {} is outside the application data directory",
            target.display()
        ));
    }
    Ok(())
}
