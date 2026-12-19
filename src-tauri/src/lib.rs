//! FlowOra native shell: file access, launch-file handling and single-instance
//! forwarding. All editing logic lives in the web frontend.

pub mod drafts;
pub mod files;

use base64::Engine;
use drafts::DraftFile;
use files::{FileError, SaveResult, TextFile};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use tauri::{Emitter, Manager};

/// Files passed on the command line (for example by double-clicking a
/// `.prismnote` file in Explorer). The frontend collects them once it is ready.
struct LaunchFiles(Mutex<Vec<String>>);

/// Keeps only arguments that point at real files and makes them absolute.
pub fn files_from_args<I, S>(args: I, cwd: &Path) -> Vec<String>
where
    I: IntoIterator<Item = S>,
    S: AsRef<str>,
{
    args.into_iter()
        .filter_map(|arg| {
            let arg = arg.as_ref();
            if arg.is_empty() || arg.starts_with('-') {
                return None;
            }
            let path = PathBuf::from(arg);
            let path = if path.is_absolute() { path } else { cwd.join(path) };
            path.is_file().then(|| path.to_string_lossy().into_owned())
        })
        .collect()
}

#[tauri::command]
async fn read_text_file(path: String) -> Result<TextFile, FileError> {
    files::read_text(Path::new(&path))
}

#[tauri::command]
async fn write_text_file(
    path: String,
    content: String,
    encoding: String,
    bom: bool,
    eol: String,
) -> Result<SaveResult, FileError> {
    files::write_text(Path::new(&path), &content, &encoding, bom, &eol)
}

#[tauri::command]
async fn write_binary_file(path: String, base64_data: String) -> Result<(), FileError> {
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(base64_data.as_bytes())
        .map_err(|_| FileError::new("invalidData", "The exported data could not be decoded."))?;
    files::atomic_write(Path::new(&path), &bytes)
}

#[tauri::command]
async fn file_exists(path: String) -> bool {
    Path::new(&path).is_file()
}

/// Where drafts live. Test runs get their own folder so they never touch real drafts.
fn drafts_dir(app: &tauri::AppHandle) -> Result<PathBuf, FileError> {
    if let Some(dir) = std::env::var_os("FLOWORA_DATA_DIR").filter(|v| !v.is_empty()) {
        return Ok(PathBuf::from(dir).join("drafts"));
    }
    if std::env::var_os("FLOWORA_E2E_PORT").is_some() {
        return Ok(std::env::temp_dir().join("flowora-e2e").join("drafts"));
    }
    app.path()
        .app_data_dir()
        .map(|dir| dir.join("drafts"))
        .map_err(|e| FileError::new("io", format!("The drafts folder is not available: {e}")))
}

#[tauri::command]
async fn draft_write(app: tauri::AppHandle, name: String, content: String) -> Result<(), FileError> {
    drafts::write(&drafts_dir(&app)?, &name, &content)
}

#[tauri::command]
async fn draft_read_all(app: tauri::AppHandle) -> Result<Vec<DraftFile>, FileError> {
    Ok(drafts::read_all(&drafts_dir(&app)?))
}

#[tauri::command]
async fn draft_remove(app: tauri::AppHandle, name: String) -> Result<(), FileError> {
    drafts::remove(&drafts_dir(&app)?, &name)
}

#[tauri::command]
async fn draft_clear(app: tauri::AppHandle) -> Result<(), FileError> {
    drafts::clear(&drafts_dir(&app)?)
}

#[tauri::command]
fn take_launch_files(state: tauri::State<'_, LaunchFiles>) -> Vec<String> {
    std::mem::take(&mut *state.0.lock().unwrap())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let cwd = std::env::current_dir().unwrap_or_default();
    let launch = files_from_args(std::env::args().skip(1), &cwd);

    let mut context = tauri::generate_context!();
    // End-to-end tests attach to the real window through the WebView2 debugging
    // port. It is only opened when this variable names a port.
    let e2e_port = std::env::var("FLOWORA_E2E_PORT").ok().and_then(|p| p.parse::<u16>().ok());
    // Test runs can keep their window off screen and unfocused, so they neither
    // interrupt whoever is using the computer nor pick up their mouse movements.
    let e2e_offscreen = e2e_port.is_some() && std::env::var_os("FLOWORA_E2E_OFFSCREEN").is_some();
    if let Some(port) = e2e_port {
        for window in &mut context.config_mut().app.windows {
            window.additional_browser_args = Some(format!(
                "--remote-debugging-port={port} --disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection,CalculateNativeWinOcclusion \
                 --disable-backgrounding-occluded-windows --disable-renderer-backgrounding"
            ));
            if e2e_offscreen {
                window.center = false;
                window.x = Some(-8000.0);
                window.y = Some(120.0);
                window.focus = false;
            }
        }
    }

    // Must be registered first: a second launch hands its files to the running
    // window and exits.
    let mut builder = tauri::Builder::default().plugin(tauri_plugin_single_instance::init(move |app, argv, cwd| {
        let paths = files_from_args(argv.iter().skip(1), Path::new(&cwd));
        if let Some(window) = app.get_webview_window("main") {
            if !e2e_offscreen {
                let _ = window.unminimize();
                let _ = window.show();
                let _ = window.set_focus();
            }
            if !paths.is_empty() {
                let _ = window.emit("flowora://open-files", paths);
            }
        }
    }));
    // Remembering the window's size and place is for real use; a test window
    // must not overwrite it (least of all with an off-screen position).
    if e2e_port.is_none() {
        builder = builder.plugin(tauri_plugin_window_state::Builder::default().build());
    }

    builder
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .manage(LaunchFiles(Mutex::new(launch)))
        .invoke_handler(tauri::generate_handler![
            read_text_file,
            write_text_file,
            write_binary_file,
            file_exists,
            take_launch_files,
            draft_write,
            draft_read_all,
            draft_remove,
            draft_clear
        ])
        .run(context)
        .expect("error while running FlowOra");
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn launch_arguments_keep_only_existing_files() {
        let dir = std::env::temp_dir().join(format!("flowora-args-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        let project = dir.join("plan.prismnote");
        fs::write(&project, "{}").unwrap();

        let found = files_from_args(
            ["--flag", "plan.prismnote", "missing.txt", project.to_str().unwrap(), ""],
            &dir,
        );
        assert_eq!(found.len(), 2);
        assert!(found.iter().all(|p| p.ends_with("plan.prismnote")));
        assert!(found.iter().all(|p| Path::new(p).is_absolute()));
        fs::remove_dir_all(dir).unwrap();
    }
}
