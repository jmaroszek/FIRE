mod engine;

use engine::Engine;
use tauri::{plugin, Manager, Wry};

/// Tells the page which port the engine is on (read in src/api.ts).
fn engine_port(port: u16) -> plugin::TauriPlugin<Wry> {
    plugin::Builder::new("engine-port")
        .js_init_script(format!("window.__FIRE_PORT__ = {port};"))
        .build()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let engine = Engine::default();
    let setup_engine = engine.clone();
    // From source, the page falls back to the port that `python server/main.py` uses.
    let port = if cfg!(debug_assertions) { None } else { engine::free_port() };

    // This plugin has to come first. Two copies of the app would save over each other's
    // Workspace, so opening a second one brings up the first.
    let mut builder = tauri::Builder::default().plugin(tauri_plugin_single_instance::init(
        |app, _args, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
        },
    ));
    if let Some(port) = port {
        builder = builder.plugin(engine_port(port));
    }
    builder
        .setup(move |app| {
            if let (Some(program), Some(port)) = (engine::find(app.path().resource_dir().ok()), port) {
                setup_engine.keep_running(program, port);
            }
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
                engine.stop();
                // WebView2 teardown can leave the process lingering for many
                // seconds after the window closes; exit deterministically.
                std::process::exit(0);
            }
        });
}
