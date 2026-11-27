use std::fs::File;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};

use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, ZipArchive, ZipWriter};

use crate::fsutil::is_supported_image;
use crate::paths::is_within;

pub const MAX_MANIFEST_BYTES: u64 = 64 * 1024 * 1024;
pub const MAX_ENTRY_BYTES: u64 = 2 * 1024 * 1024 * 1024;
pub const MAX_ENTRIES: usize = 100_000;

#[derive(Clone, Debug)]
pub struct AssetSource {
    pub source_path: PathBuf,
    pub internal_path: String,
}

#[derive(Debug)]
pub struct Inspected {
    pub manifest_json: String,
    pub entries: Vec<String>,
}

#[derive(Debug)]
pub struct Extracted {
    pub manifest_json: String,
    pub assets: Vec<(String, PathBuf)>,
}

/// Accept only the exact paths our exporter can generate:
/// `manifest.json`, or `assets/<segment>/<file>` where every segment is plain
/// ASCII. Everything else (absolute paths, drive letters, `..`, backslashes,
/// NULs, executables) is rejected before a byte is written.
pub fn validate_entry_name(name: &str) -> Result<(), String> {
    if name.is_empty() || name.len() > 512 {
        return Err(format!("invalid archive entry name (length): {name:?}"));
    }
    if name.contains('\\') || name.contains('\0') || name.contains(':') {
        return Err(format!("invalid archive entry name: {name:?}"));
    }
    if name.starts_with('/') {
        return Err(format!("absolute archive entry path: {name:?}"));
    }
    let trimmed = name.trim_end_matches('/');
    if trimmed.is_empty() {
        return Ok(()); // archive root directory entry
    }
    for segment in trimmed.split('/') {
        if segment.is_empty() || segment == "." || segment == ".." {
            return Err(format!("path traversal in archive entry: {name:?}"));
        }
        if !segment
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '_' | '-' | '.' | ' '))
        {
            return Err(format!("unsupported characters in archive entry: {name:?}"));
        }
    }
    let is_manifest = trimmed.eq_ignore_ascii_case("manifest.json");
    let lowered = trimmed.to_ascii_lowercase();
    let is_asset = lowered.starts_with("assets/") || lowered == "assets";
    if !is_manifest && !is_asset {
        return Err(format!("unexpected archive entry: {name:?}"));
    }
    Ok(())
}

pub fn validate_asset_name(name: &str) -> Result<(), String> {
    validate_entry_name(name)?;
    if !name.to_ascii_lowercase().starts_with("assets/") {
        return Err(format!("asset path must live under assets/: {name:?}"));
    }
    if !is_supported_image(Path::new(name)) {
        return Err(format!("unsupported asset type in archive: {name:?}"));
    }
    Ok(())
}

fn zip_err(err: zip::result::ZipError) -> String {
    format!("archive error: {err}")
}

/// Write a `.ptbook` archive. Images are stored uncompressed so the original
/// bytes are preserved exactly; the manifest is deflated.
pub fn export_archive(
    target: &Path,
    manifest_json: &str,
    assets: &[AssetSource],
) -> Result<(), String> {
    if target
        .extension()
        .and_then(|e| e.to_str())
        .map(str::to_ascii_lowercase)
        .as_deref()
        != Some("ptbook")
    {
        return Err("export target must use the .ptbook extension".into());
    }
    if let Some(parent) = target.parent() {
        std::fs::create_dir_all(parent)
            .map_err(|e| format!("could not create {}: {e}", parent.display()))?;
    }

    for asset in assets {
        validate_asset_name(&asset.internal_path)?;
        if !asset.source_path.is_file() {
            return Err(format!("missing source image: {}", asset.source_path.display()));
        }
    }

    let tmp = target.with_file_name(format!(
        ".{}.tmp-{}.ptbook",
        target
            .file_name()
            .map(|n| n.to_string_lossy().to_string())
            .unwrap_or_else(|| "book".into()),
        uuid::Uuid::new_v4()
    ));

    let result = (|| -> Result<(), String> {
        let file = File::create(&tmp).map_err(|e| format!("could not create archive: {e}"))?;
        let mut zip = ZipWriter::new(file);

        let manifest_opts = SimpleFileOptions::default()
            .compression_method(CompressionMethod::Deflated)
            .unix_permissions(0o644);
        zip.start_file("manifest.json", manifest_opts)
            .map_err(zip_err)?;
        zip.write_all(manifest_json.as_bytes())
            .map_err(|e| format!("could not write manifest: {e}"))?;

        let stored = SimpleFileOptions::default()
            .compression_method(CompressionMethod::Stored)
            .unix_permissions(0o644);
        for asset in assets {
            zip.start_file(asset.internal_path.as_str(), stored)
                .map_err(zip_err)?;
            let mut source = File::open(&asset.source_path)
                .map_err(|e| format!("could not open {}: {e}", asset.source_path.display()))?;
            std::io::copy(&mut source, &mut zip)
                .map_err(|e| format!("could not add {}: {e}", asset.internal_path))?;
        }
        zip.finish().map_err(zip_err)?;
        Ok(())
    })();

    if let Err(err) = result {
        let _ = std::fs::remove_file(&tmp);
        return Err(err);
    }

    if target.exists() {
        let _ = std::fs::remove_file(target);
    }
    std::fs::rename(&tmp, target).map_err(|e| {
        let _ = std::fs::remove_file(&tmp);
        format!("could not finalize {}: {e}", target.display())
    })?;
    Ok(())
}

fn open_archive(path: &Path) -> Result<ZipArchive<File>, String> {
    let file = File::open(path).map_err(|e| format!("could not open {}: {e}", path.display()))?;
    let archive = ZipArchive::new(file)
        .map_err(|e| format!("{} is not a valid .ptbook: {e}", path.display()))?;
    if archive.len() > MAX_ENTRIES {
        return Err("archive contains too many entries".into());
    }
    Ok(archive)
}

/// Read the manifest and validate every entry without extracting anything.
pub fn inspect_archive(path: &Path) -> Result<Inspected, String> {
    let mut archive = open_archive(path)?;
    let mut seen: std::collections::HashSet<String> = std::collections::HashSet::new();
    let mut manifest_json: Option<String> = None;
    let mut entries: Vec<String> = Vec::new();

    for i in 0..archive.len() {
        let mut entry = archive.by_index(i).map_err(zip_err)?;
        if entry.is_dir() {
            continue;
        }
        let name = entry.name().to_string();
        if !seen.insert(name.to_ascii_lowercase()) {
            return Err(format!("duplicate archive entry: {name}"));
        }
        validate_entry_name(&name)?;
        if name.eq_ignore_ascii_case("manifest.json") {
            if entry.size() > MAX_MANIFEST_BYTES {
                return Err("manifest.json is too large".into());
            }
            let mut buf = String::new();
            entry
                .read_to_string(&mut buf)
                .map_err(|e| format!("could not read manifest: {e}"))?;
            manifest_json = Some(buf);
        } else {
            validate_asset_name(&name)?;
            entries.push(name);
        }
    }

    let manifest_json = manifest_json.ok_or_else(|| "archive has no manifest.json".to_string())?;
    Ok(Inspected {
        manifest_json,
        entries,
    })
}

/// Extract an archive into `dest`, returning the manifest and the
/// internal-path → saved-path mapping.
pub fn extract_archive(path: &Path, dest: &Path) -> Result<Extracted, String> {
    std::fs::create_dir_all(dest)
        .map_err(|e| format!("could not create {}: {e}", dest.display()))?;

    let mut archive = open_archive(path)?;
    let mut manifest_json: Option<String> = None;
    let mut assets: Vec<(String, PathBuf)> = Vec::new();
    let mut seen: std::collections::HashSet<String> = std::collections::HashSet::new();

    for i in 0..archive.len() {
        let mut entry = archive.by_index(i).map_err(zip_err)?;
        if entry.is_dir() {
            continue;
        }
        let name = entry.name().to_string();
        if !seen.insert(name.to_ascii_lowercase()) {
            return Err(format!("duplicate archive entry: {name}"));
        }
        validate_entry_name(&name)?;

        if name.eq_ignore_ascii_case("manifest.json") {
            if entry.size() > MAX_MANIFEST_BYTES {
                return Err("manifest.json is too large".into());
            }
            let mut buf = String::new();
            entry
                .read_to_string(&mut buf)
                .map_err(|e| format!("could not read manifest: {e}"))?;
            manifest_json = Some(buf);
            continue;
        }

        validate_asset_name(&name)?;
        if entry.size() > MAX_ENTRY_BYTES {
            return Err(format!("asset is too large: {name}"));
        }

        // `enclosed_name` is a second line of defence against traversal.
        let safe_rel = entry
            .enclosed_name()
            .ok_or_else(|| format!("refusing unsafe archive path: {name}"))?;
        let out_path = dest.join(&safe_rel);
        if !is_within(dest, &out_path) {
            return Err(format!("refusing unsafe extraction destination for {name}"));
        }
        if let Some(parent) = out_path.parent() {
            std::fs::create_dir_all(parent)
                .map_err(|e| format!("could not create {}: {e}", parent.display()))?;
        }
        let mut out = File::create(&out_path)
            .map_err(|e| format!("could not extract {}: {e}", out_path.display()))?;
        std::io::copy(&mut entry, &mut out).map_err(|e| format!("could not extract {name}: {e}"))?;
        assets.push((name, out_path));
    }

    let manifest_json = manifest_json.ok_or_else(|| "archive has no manifest.json".to_string())?;
    Ok(Extracted {
        manifest_json,
        assets,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use std::io::Write;

    fn temp_dir(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("ptb-test-{name}-{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn write_bytes(path: &Path, bytes: &[u8]) {
        let mut file = File::create(path).unwrap();
        file.write_all(bytes).unwrap();
    }

    fn craft_zip(path: &Path, entries: &[(&str, &[u8])]) {
        let file = File::create(path).unwrap();
        let mut zip = ZipWriter::new(file);
        let options = SimpleFileOptions::default().compression_method(CompressionMethod::Stored);
        for (name, bytes) in entries {
            zip.start_file(*name, options).unwrap();
            zip.write_all(bytes).unwrap();
        }
        zip.finish().unwrap();
    }

    #[test]
    fn entry_names_follow_the_manifest_layout() {
        assert!(validate_entry_name("manifest.json").is_ok());
        assert!(validate_entry_name("assets/pages/asset_001.jpg").is_ok());
        assert!(validate_entry_name("assets/stickers/asset_002.png").is_ok());
        assert!(validate_entry_name("assets/").is_ok());

        for bad in [
            "../evil.png",
            "assets/../../evil.png",
            "/etc/passwd",
            "C:/Windows/evil.dll",
            "assets\\pages\\a.png",
            "notes.txt",
            "",
        ] {
            assert!(
                validate_entry_name(bad).is_err(),
                "expected {bad:?} to be rejected"
            );
        }
    }

    #[test]
    fn asset_names_require_supported_images() {
        assert!(validate_asset_name("assets/pages/photo.JPG").is_ok());
        assert!(validate_asset_name("assets/pages/photo.webp").is_ok());
        assert!(validate_asset_name("assets/pages/photo.bmp").is_ok());
        assert!(validate_asset_name("assets/pages/photo.gif").is_err());
        assert!(validate_asset_name("assets/pages/photo.exe").is_err());
        assert!(validate_asset_name("manifest.json").is_err());
    }

    #[test]
    fn export_inspect_extract_round_trip_preserves_bytes() {
        let work = temp_dir("roundtrip");
        let source_a = work.join("a.png");
        let source_b = work.join("b.jpg");
        let bytes_a: Vec<u8> = (0..=255u8).cycle().take(4096).collect();
        let bytes_b: Vec<u8> = (0..=255u8).rev().cycle().take(2048).collect();
        write_bytes(&source_a, &bytes_a);
        write_bytes(&source_b, &bytes_b);

        let archive = work.join("book.ptbook");
        let manifest = r#"{"format":"ptbook","schemaVersion":1,"embedded":true}"#;
        let assets = vec![
            AssetSource {
                source_path: source_a.clone(),
                internal_path: "assets/pages/asset_001.png".into(),
            },
            AssetSource {
                source_path: source_b.clone(),
                internal_path: "assets/stickers/asset_001.jpg".into(),
            },
        ];
        export_archive(&archive, manifest, &assets).unwrap();
        assert!(archive.is_file());

        let inspected = inspect_archive(&archive).unwrap();
        assert_eq!(inspected.manifest_json, manifest);
        assert_eq!(inspected.entries.len(), 2);

        let dest = work.join("extracted");
        let extracted = extract_archive(&archive, &dest).unwrap();
        assert_eq!(extracted.assets.len(), 2);
        for (internal, saved) in &extracted.assets {
            let expected = if internal.contains("pages") {
                &bytes_a
            } else {
                &bytes_b
            };
            assert_eq!(
                &fs::read(saved).unwrap(),
                expected,
                "bytes changed for {internal}"
            );
        }

        fs::remove_dir_all(&work).ok();
    }

    #[test]
    fn export_refuses_traversal_and_executables() {
        let work = temp_dir("reject");
        let source = work.join("a.png");
        write_bytes(&source, b"data");
        let archive = work.join("book.ptbook");

        let err = export_archive(
            &archive,
            "{}",
            &[AssetSource {
                source_path: source.clone(),
                internal_path: "../evil.png".into(),
            }],
        )
        .unwrap_err();
        assert!(err.contains("traversal"), "{err}");
        assert!(!archive.exists(), "no archive should be written");

        let err = export_archive(
            &archive,
            "{}",
            &[AssetSource {
                source_path: source.clone(),
                internal_path: "assets/pages/payload.exe".into(),
            }],
        )
        .unwrap_err();
        assert!(err.contains("unsupported asset type"), "{err}");

        fs::remove_dir_all(&work).ok();
    }

    #[test]
    fn export_requires_ptbook_extension_and_existing_sources() {
        let work = temp_dir("ext");
        let archive = work.join("book.zip");
        let err = export_archive(&archive, "{}", &[]).unwrap_err();
        assert!(err.contains(".ptbook"), "{err}");

        let archive = work.join("book.ptbook");
        let err = export_archive(
            &archive,
            "{}",
            &[AssetSource {
                source_path: work.join("missing.png"),
                internal_path: "assets/pages/a.png".into(),
            }],
        )
        .unwrap_err();
        assert!(err.contains("missing source"), "{err}");
        fs::remove_dir_all(&work).ok();
    }

    #[test]
    fn inspect_rejects_traversal_entries() {
        let work = temp_dir("traversal");
        let archive = work.join("bad.ptbook");
        craft_zip(&archive, &[("manifest.json", b"{}"), ("../evil.png", b"x")]);
        let err = inspect_archive(&archive).unwrap_err();
        assert!(err.contains("traversal") || err.contains("invalid"), "{err}");

        let dest = work.join("out");
        let err = extract_archive(&archive, &dest).unwrap_err();
        assert!(err.contains("traversal") || err.contains("invalid"), "{err}");
        assert!(!dest.join("..").join("evil.png").exists());

        fs::remove_dir_all(&work).ok();
    }

    #[test]
    fn inspect_rejects_missing_manifest() {
        let work = temp_dir("dupes");
        // The zip writer itself refuses duplicate names, so a duplicate cannot be
        // produced here; the runtime check still guards hand-crafted archives.
        let no_manifest = work.join("none.ptbook");
        craft_zip(&no_manifest, &[("assets/pages/a.png", b"1")]);
        let err = inspect_archive(&no_manifest).unwrap_err();
        assert!(err.contains("manifest"), "{err}");
        fs::remove_dir_all(&work).ok();
    }

    #[test]
    fn extraction_stays_inside_the_destination() {
        let work = temp_dir("contain");
        let archive = work.join("ok.ptbook");
        craft_zip(
            &archive,
            &[
                ("manifest.json", b"{}"),
                ("assets/pages/deep/nested/a.png", b"data"),
            ],
        );
        let dest = work.join("out");
        let extracted = extract_archive(&archive, &dest).unwrap();
        let saved = &extracted.assets[0].1;
        assert!(is_within(&dest, saved));
        assert_eq!(fs::read(saved).unwrap(), b"data");
        fs::remove_dir_all(&work).ok();
    }

    #[test]
    fn a_missing_archive_is_reported() {
        let err = inspect_archive(Path::new("C:/definitely/not/here.ptbook")).unwrap_err();
        assert!(err.contains("could not open"), "{err}");
    }
}
