mod commands;
mod services;

use tauri::window::Color;
use tauri::Manager;

/// The window is created here rather than from `tauri.conf.json` so portable
/// builds can point WebView2's profile (`localStorage`, GPU cache) at
/// `<exe dir>\data\webview`; Tauri otherwise forces it into
/// `%LOCALAPPDATA%\<identifier>`.
fn create_main_window(app: &tauri::AppHandle, dirs: &services::dirs::AppDirs) -> tauri::Result<()> {
    let mut builder = tauri::WebviewWindowBuilder::new(app, "main", tauri::WebviewUrl::App("index.html".into()))
        .title("PicToBookDisplay")
        .inner_size(1500.0, 940.0)
        .min_inner_size(1000.0, 660.0)
        .resizable(true)
        .center()
        .background_color(Color(0x14, 0x12, 0x18, 0xff));

    if dirs.portable {
        builder = builder.data_directory(dirs.data.join("webview"));
    }

    builder.build()?;
    Ok(())
}

pub fn run() {
    // Portable detection has to happen before the webview is created.
    let portable_root = services::dirs::AppDirs::detect_portable();

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(move |app| {
            let dirs = match &portable_root {
                Some(root) => services::dirs::AppDirs::portable(root.clone()),
                None => services::dirs::AppDirs::standard(&app.handle())?,
            };
            dirs.ensure()?;
            app.manage(dirs.clone());
            create_main_window(&app.handle(), &dirs)?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::files::app_info,
            commands::files::read_bytes,
            commands::files::write_bytes,
            commands::files::read_text,
            commands::files::write_text_atomic,
            commands::files::delete_path,
            commands::files::path_exists,
            commands::files::list_subdirs,
            commands::files::list_images_recursive,
            commands::files::file_infos,
            commands::archive::export_ptbook,
            commands::archive::inspect_ptbook,
            commands::archive::extract_ptbook,
        ])
        .run(tauri::generate_context!())
        .expect("error while running PicToBookDisplay");
}
