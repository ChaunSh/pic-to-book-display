use std::fs::{self, File};
use std::io::Write;
use std::path::{Path, PathBuf};

pub const IMAGE_EXTENSIONS: [&str; 5] = ["png", "jpg", "jpeg", "webp", "bmp"];

pub fn is_supported_image(path: &Path) -> bool {
    match path.extension().and_then(|e| e.to_str()) {
        Some(ext) => IMAGE_EXTENSIONS
            .iter()
            .any(|allowed| ext.eq_ignore_ascii_case(allowed)),
        None => false,
    }
}

pub fn failed(what: &str, path: &Path, err: std::io::Error) -> String {
    format!("{} {}: {}", what, path.display(), err)
}

/// Write `contents` to `path` atomically: write a sibling temp file, flush it,
/// then rename over the destination (MoveFileEx + REPLACE_EXISTING on Windows).
pub fn write_atomic(path: &Path, contents: &[u8]) -> Result<(), String> {
    let parent = path.parent().ok_or_else(|| "path has no parent".to_string())?;
    fs::create_dir_all(parent).map_err(|e| failed("create directory", parent, e))?;
    let tmp = path.with_file_name(format!(
        "{}.tmp-{}",
        path.file_name()
            .map(|s| s.to_string_lossy().to_string())
            .unwrap_or_else(|| "file".to_string()),
        uuid::Uuid::new_v4()
    ));

    {
        let mut file = File::create(&tmp).map_err(|e| failed("create temp file", &tmp, e))?;
        file.write_all(contents)
            .map_err(|e| failed("write temp file", &tmp, e))?;
        file.sync_all().map_err(|e| failed("flush temp file", &tmp, e))?;
    }

    if let Err(err) = fs::rename(&tmp, path) {
        let _ = fs::remove_file(&tmp);
        // Windows can refuse a rename over a file held open by a reader; fall
        // back to a copy so a save never silently fails.
        if path.exists() {
            if let Err(copy_err) = fs::copy(&tmp, path) {
                return Err(format!(
                    "could not replace {}: {err} / {copy_err}",
                    path.display()
                ));
            }
            let _ = fs::remove_file(&tmp);
            return Ok(());
        }
        return Err(failed("rename temp file", path, err));
    }
    Ok(())
}

/// Read a text file, falling back to `<name>.<ext>.bak` when a previous save
/// was interrupted after the original was moved aside.
pub fn read_text_with_backup(path: &Path) -> Option<String> {
    if let Ok(text) = fs::read_to_string(path) {
        return Some(text);
    }
    let backup = path.with_extension(format!(
        "{}.bak",
        path.extension()
            .map(|s| s.to_string_lossy().to_string())
            .unwrap_or_default()
    ));
    fs::read_to_string(&backup).ok()
}

/// Recursively enumerate supported image files below `root`.
pub fn walk_images(root: &Path, out: &mut Vec<PathBuf>, depth: usize, limit: usize) {
    if depth > 32 || out.len() >= limit {
        return;
    }
    let read_dir = match fs::read_dir(root) {
        Ok(rd) => rd,
        Err(_) => return,
    };
    for entry in read_dir.flatten() {
        if out.len() >= limit {
            return;
        }
        let path = entry.path();
        let name = entry.file_name().to_string_lossy().to_string();
        if name.starts_with('.') || name == "$RECYCLE.BIN" || name == "System Volume Information" {
            continue;
        }
        let meta = match entry.metadata() {
            Ok(m) => m,
            Err(_) => continue,
        };
        if meta.is_dir() {
            walk_images(&path, out, depth + 1, limit);
        } else if meta.is_file() && is_supported_image(&path) {
            out.push(path);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("ptb-fs-{name}-{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn image_extensions_are_case_insensitive() {
        assert!(is_supported_image(Path::new("a.PNG")));
        assert!(is_supported_image(Path::new("C:/x/a.JpEg")));
        assert!(is_supported_image(Path::new("a.webp")));
        assert!(!is_supported_image(Path::new("a.gif")));
        assert!(!is_supported_image(Path::new("a")));
    }

    #[test]
    fn atomic_write_replaces_content() {
        let dir = temp_dir("write");
        let file = dir.join("project.json");
        write_atomic(&file, br#"{"a":1}"#).unwrap();
        assert_eq!(fs::read(&file).unwrap(), br#"{"a":1}"#);
        write_atomic(&file, br#"{"a":2}"#).unwrap();
        assert_eq!(fs::read(&file).unwrap(), br#"{"a":2}"#);
        // No temp files are left behind.
        let stray: Vec<_> = fs::read_dir(&dir)
            .unwrap()
            .flatten()
            .filter(|e| e.file_name().to_string_lossy().contains(".tmp-"))
            .collect();
        assert!(stray.is_empty());
        fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn backup_is_used_when_the_primary_file_is_gone() {
        let dir = temp_dir("backup");
        let file = dir.join("index.json");
        assert!(read_text_with_backup(&file).is_none());
        fs::write(dir.join("index.json.bak"), "{\"books\":[]}").unwrap();
        assert_eq!(read_text_with_backup(&file).as_deref(), Some("{\"books\":[]}"));
        fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn walk_images_recurses_and_filters() {
        let dir = temp_dir("walk");
        fs::create_dir_all(dir.join("nested/deeper")).unwrap();
        fs::write(dir.join("a.png"), b"x").unwrap();
        fs::write(dir.join("notes.txt"), b"x").unwrap();
        fs::write(dir.join("nested/b.jpg"), b"x").unwrap();
        fs::write(dir.join("nested/deeper/c.webp"), b"x").unwrap();
        let mut out = Vec::new();
        walk_images(&dir, &mut out, 0, 100);
        assert_eq!(out.len(), 3);
        let mut names: Vec<_> = out
            .iter()
            .map(|p| p.file_name().unwrap().to_string_lossy().to_string())
            .collect();
        names.sort();
        assert_eq!(names, vec!["a.png", "b.jpg", "c.webp"]);
        fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn walk_images_respects_the_limit() {
        let dir = temp_dir("limit");
        for i in 0..10 {
            fs::write(dir.join(format!("{i}.png")), b"x").unwrap();
        }
        let mut out = Vec::new();
        walk_images(&dir, &mut out, 0, 4);
        assert_eq!(out.len(), 4);
        fs::remove_dir_all(&dir).ok();
    }
}
