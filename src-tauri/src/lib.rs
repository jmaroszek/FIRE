use std::path::PathBuf;
use std::process::{Child, Command};
use std::sync::{Arc, Mutex};
use tauri::Manager;

/// Spawn the bundled Python engine if it is present. In dev there is no bundled
/// engine; the sidecar is run manually (`python server/main.py`) and this
/// silently does nothing.
fn spawn_engine(resource_dir: Option<PathBuf>) -> Option<Child> {
    let exe_dir = std::env::current_exe().ok()?.parent()?.to_path_buf();
    let mut candidates = Vec::new();
    if let Some(resource_dir) = resource_dir {
        candidates.push(resource_dir.join("fire-server").join("fire-server.exe"));
    }
    candidates.push(exe_dir.join("fire-server").join("fire-server.exe"));
    candidates.push(exe_dir.join("resources").join("fire-server").join("fire-server.exe"));

    let server = candidates.into_iter().find(|path| path.exists())?;
    let mut cmd = Command::new(server);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    cmd.spawn().ok()
}

/// Kill the engine and anything it spawned (process tree, not just the pid).
fn kill_engine(child: &mut Child) {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        let _ = Command::new("taskkill")
            .args(["/PID", &child.id().to_string(), "/T", "/F"])
            .creation_flags(CREATE_NO_WINDOW)
            .status();
    }
    let _ = child.kill();
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let engine: Arc<Mutex<Option<Child>>> = Arc::new(Mutex::new(None));
    let setup_engine = Arc::clone(&engine);
    let exit_engine = Arc::clone(&engine);

    tauri::Builder::default()
        .setup(move |app| {
            let resource_dir = app.path().resource_dir().ok();
            *setup_engine.lock().unwrap() = spawn_engine(resource_dir);
            if cfg!(debug_assertions) {
                app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Info)
                        .build(),
                )?;
            }
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(move |_app, event| {
            if let tauri::RunEvent::Exit = event {
                if let Some(child) = exit_engine.lock().unwrap().as_mut() {
                    kill_engine(child);
                }
                // WebView2 teardown can leave the process lingering for many
                // seconds after the window closes; exit deterministically.
                std::process::exit(0);
            }
        });
}
