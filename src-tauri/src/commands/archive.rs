use std::path::PathBuf;

use serde::{Deserialize, Serialize};
use tauri::State;

use ptbook_core::archive::{self, AssetSource};

use crate::services::dirs::AppDirs;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportAsset {
    pub source_path: String,
    pub internal_path: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportRequest {
    pub target_path: String,
    pub manifest_json: String,
    #[serde(default)]
    pub assets: Vec<ExportAsset>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PtbookInfo {
    pub manifest_json: String,
    pub has_assets: bool,
    pub entries: Vec<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExtractedAsset {
    pub internal_path: String,
    pub saved_path: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExtractedPtbook {
    pub manifest_json: String,
    pub has_assets: bool,
    pub assets: Vec<ExtractedAsset>,
}

#[tauri::command]
pub fn export_ptbook(req: ExportRequest) -> Result<(), String> {
    let assets: Vec<AssetSource> = req
        .assets
        .iter()
        .map(|asset| AssetSource {
            source_path: PathBuf::from(&asset.source_path),
            internal_path: asset.internal_path.clone(),
        })
        .collect();
    archive::export_archive(&PathBuf::from(&req.target_path), &req.manifest_json, &assets)
}

#[tauri::command]
pub fn inspect_ptbook(path: String) -> Result<PtbookInfo, String> {
    let inspected = archive::inspect_archive(&PathBuf::from(&path))?;
    Ok(PtbookInfo {
        has_assets: !inspected.entries.is_empty(),
        manifest_json: inspected.manifest_json,
        entries: inspected.entries,
    })
}

/// Extract an embedded project into `<book_dir>/assets`, returning the manifest
/// and an internal-path → saved-path map for the frontend to rewrite.
#[tauri::command]
pub fn extract_ptbook(
    dirs: State<'_, AppDirs>,
    path: String,
    dest_dir: String,
) -> Result<ExtractedPtbook, String> {
    let dest = PathBuf::from(&dest_dir);
    if !dirs.contains(&dest) {
        return Err("extraction destination must be inside the application data directory".into());
    }
    let extracted = archive::extract_archive(&PathBuf::from(&path), &dest)?;
    Ok(ExtractedPtbook {
        has_assets: !extracted.assets.is_empty(),
        manifest_json: extracted.manifest_json,
        assets: extracted
            .assets
            .into_iter()
            .map(|(internal_path, saved_path)| ExtractedAsset {
                internal_path,
                saved_path: saved_path.to_string_lossy().to_string(),
            })
            .collect(),
    })
}
