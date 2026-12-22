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
/// Each one in a row doubles the wait before the next try.
const SETTLED: Duration = Duration::from_secs(20);
const LONGEST_WAIT: Duration = Duration::from_secs(30);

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

fn wait_after(failed_starts: u32) -> Duration {
    (CHECK_EVERY * 2u32.pow(failed_starts.min(10))).min(LONGEST_WAIT)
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
            loop {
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
                thread::sleep(wait_after(failed_starts));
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

#[cfg(all(test, unix))]
mod tests {
    use super::*;
    use std::fs;
    use std::os::unix::fs::PermissionsExt;

    /// An engine that notes each start in a file, then does `then`.
    fn stand_in(name: &str, then: &str) -> (PathBuf, PathBuf) {
        let dir = std::env::temp_dir().join(format!("fire-{name}-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        let (program, starts) = (dir.join("engine.sh"), dir.join("starts"));
        let _ = fs::remove_file(&starts);
        let script = format!("#!/bin/sh\necho $FIRE_PORT >> {}\n{then}\n", starts.display());
        fs::write(&program, script).unwrap();
        fs::set_permissions(&program, fs::Permissions::from_mode(0o755)).unwrap();
        (program, starts)
    }

    fn count(starts: &PathBuf) -> usize {
        fs::read_to_string(starts).map(|text| text.lines().count()).unwrap_or(0)
    }

    #[test]
    fn starts_again_until_the_app_closes() {
        let (program, starts) = stand_in("crashing", "exit 1");
        let engine = Engine::default();
        engine.keep_running(program, 1234);
        thread::sleep(Duration::from_secs(4));
        engine.stop();
        let before = count(&starts);
        assert!(before >= 2, "started {before} times");
        thread::sleep(Duration::from_secs(5));
        assert_eq!(count(&starts), before);
    }

    #[test]
    fn a_healthy_engine_is_started_once_and_stopped_with_the_app() {
        let (program, starts) = stand_in("healthy", "exec sleep 60");
        let engine = Engine::default();
        engine.keep_running(program, 1234);
        thread::sleep(Duration::from_secs(2));
        assert!(engine.is_alive());
        engine.stop();
        thread::sleep(Duration::from_secs(1));
        assert!(!engine.is_alive());
        assert_eq!(count(&starts), 1);
    }

    #[test]
    fn waits_longer_after_each_failed_start_but_never_gives_up() {
        assert_eq!(wait_after(0), CHECK_EVERY);
        assert!(wait_after(3) > wait_after(2));
        assert_eq!(wait_after(1_000), LONGEST_WAIT);
    }
}
