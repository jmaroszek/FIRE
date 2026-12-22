//! The bundled Python engine: finding it, starting it on a free port, and keeping it
//! running for as long as the app is open.

use std::net::TcpListener;
use std::path::PathBuf;
use std::process::{Child, Command, Stdio};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};

const CHECK_EVERY: Duration = Duration::from_millis(500);
/// An engine that stops sooner than this after starting is counted as a failed start.
const SETTLED: Duration = Duration::from_secs(20);
const MAX_FAILED_STARTS: u32 = 5;

/// A port nothing is using. A fixed one could belong to another program, or to an engine
/// that an older version of the app left behind.
pub fn free_port() -> Option<u16> {
    let listener = TcpListener::bind(("127.0.0.1", 0)).ok()?;
    Some(listener.local_addr().ok()?.port())
}

/// The bundled engine, or None when running from source, where it is started by hand
/// with `python server/main.py`.
pub fn find(resource_dir: Option<PathBuf>) -> Option<PathBuf> {
    let exe_dir = std::env::current_exe().ok()?.parent()?.to_path_buf();
    let name = format!("fire-server{}", std::env::consts::EXE_SUFFIX);
    [resource_dir, Some(exe_dir.clone()), Some(exe_dir.join("resources"))]
        .into_iter()
        .flatten()
        .map(|dir| dir.join("fire-server").join(&name))
        .find(|path| path.exists())
}

fn quietly(command: &mut Command) -> &mut Command {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        command.creation_flags(CREATE_NO_WINDOW);
    }
    command
}

fn start(program: &PathBuf, port: u16) -> Option<Child> {
    quietly(&mut Command::new(program))
        .env("FIRE_PORT", port.to_string())
        // The engine stops when this pipe closes, which happens even if the app crashes.
        .env("FIRE_EXIT_WITH_PARENT", "1")
        .stdin(Stdio::piped())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .ok()
}

/// Kill the engine and anything it started, not just the one process.
fn kill(child: &mut Child) {
    #[cfg(windows)]
    let _ = quietly(&mut Command::new("taskkill"))
        .args(["/PID", &child.id().to_string(), "/T", "/F"])
        .status();
    let _ = child.kill();
}

#[derive(Default)]
struct Running {
    child: Option<Child>,
    stopping: bool,
}

#[derive(Clone, Default)]
pub struct Engine(Arc<Mutex<Running>>);

impl Engine {
    /// Start the engine, and start it again whenever it stops by itself.
    pub fn keep_running(&self, program: PathBuf, port: u16) {
        let engine = self.clone();
        thread::spawn(move || {
            let mut failed_starts = 0;
            while failed_starts < MAX_FAILED_STARTS {
                let started = Instant::now();
                {
                    let mut running = engine.0.lock().unwrap();
                    if running.stopping {
                        return;
                    }
                    running.child = start(&program, port);
                }
                while engine.is_alive() {
                    thread::sleep(CHECK_EVERY);
                }
                failed_starts = if started.elapsed() < SETTLED { failed_starts + 1 } else { 0 };
                thread::sleep(CHECK_EVERY * failed_starts);
            }
        });
    }

    fn is_alive(&self) -> bool {
        let mut running = self.0.lock().unwrap();
        matches!(running.child.as_mut().map(Child::try_wait), Some(Ok(None)))
    }

    pub fn stop(&self) {
        let mut running = self.0.lock().unwrap();
        running.stopping = true;
        if let Some(child) = running.child.as_mut() {
            kill(child);
        }
    }
}
