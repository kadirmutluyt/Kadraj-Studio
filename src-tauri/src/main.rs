#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use serde_json::{json, Value};
use std::{io::{BufRead, BufReader, Write}, path::PathBuf, process::{Command, Stdio}, sync::{atomic::{AtomicBool, Ordering}, Arc}};
use tauri::{Emitter, Manager};
#[cfg(windows)]
use std::os::windows::process::CommandExt;

#[derive(Clone, Default)]
struct Jobs(Arc<AtomicBool>);
struct BusyGuard(Arc<AtomicBool>);
impl Drop for BusyGuard { fn drop(&mut self) { self.0.store(false, Ordering::SeqCst); } }

fn root() -> PathBuf { PathBuf::from(env!("CARGO_MANIFEST_DIR")).parent().unwrap().to_path_buf() }

fn run_worker(app: tauri::AppHandle, mut request: Value) -> Result<Value, String> {
    let root = root();
    let cache = root.join(".cache");
    std::fs::create_dir_all(&cache).map_err(|e| e.to_string())?;
    request["cache"] = json!(cache);
    let python = std::env::var_os("KADRAJ_PYTHON").map(PathBuf::from).unwrap_or(root.join(".venv/Scripts/python.exe"));
    let mut command = Command::new(python);
    command.arg(root.join("engine/worker.py")).current_dir(&root)
        .env("PYTHONUTF8", "1").env("HF_HUB_DISABLE_TELEMETRY", "1")
        .env("HF_HOME", cache.join("huggingface"))
        .stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped());
    #[cfg(windows)] command.creation_flags(0x08000000);
    let mut child = command.spawn().map_err(|e| format!("Python başlatılamadı. .venv kurulumunu kontrol edin: {e}"))?;
    let mut stdin = child.stdin.take().unwrap();
    if let Err(e) = writeln!(stdin, "{}", request) { let _ = child.kill(); let _ = child.wait(); return Err(e.to_string()); }
    drop(stdin);
    let stderr = child.stderr.take().unwrap();
    let errors = std::thread::spawn(move || {
        let mut tail = std::collections::VecDeque::new();
        for line in BufReader::new(stderr).lines().map_while(Result::ok) { tail.push_back(line); if tail.len()>30 {tail.pop_front();} }
        tail.into_iter().collect::<Vec<_>>().join("\n")
    });
    let mut result = None;
    let mut failure = None;
    for line in BufReader::new(child.stdout.take().unwrap()).lines() {
        match line.and_then(|s| serde_json::from_str::<Value>(&s).map_err(std::io::Error::other)) {
            Ok(event) => match event["type"].as_str() {
                Some("progress") => { let _ = app.emit("engine-progress", &event); },
                Some("result") => result = Some(event["data"].clone()),
                Some("error") => failure = Some(event["message"].as_str().unwrap_or("Motor hatası").to_owned()),
                _ => {}
            },
            Err(e) => { failure = Some(format!("Motor iletişim hatası: {e}")); let _ = child.kill(); break; }
        }
    }
    let status = child.wait().map_err(|e| e.to_string())?;
    let diagnostic = errors.join().unwrap_or_default();
    if let Some(error) = failure { return Err(error); }
    if !status.success() { return Err(format!("Motor başarısız: {diagnostic}")); }
    let result = result.ok_or("Motor sonuç döndürmedi")?;
    if let Some(path) = result["preview"].as_str() { app.asset_protocol_scope().allow_file(path).map_err(|e|e.to_string())?; }
    Ok(result)
}

#[tauri::command]
async fn engine(app: tauri::AppHandle, jobs: tauri::State<'_, Jobs>, request: Value) -> Result<Value, String> {
    if jobs.0.swap(true, Ordering::SeqCst) { return Err("Başka bir işlem sürüyor".into()); }
    let guard = BusyGuard(jobs.0.clone());
    tauri::async_runtime::spawn_blocking(move || { let _guard = guard; run_worker(app, request) }).await.map_err(|e|e.to_string())?
}

fn main() {
    tauri::Builder::default().manage(Jobs::default()).plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![engine])
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                if window.state::<Jobs>().0.load(Ordering::SeqCst) { api.prevent_close(); let _ = window.emit("close-blocked", "İşlem bitene kadar pencereyi açık tutun."); }
            }
        })
        .run(tauri::generate_context!()).expect("Kadraj Studio başlatılamadı");
}
