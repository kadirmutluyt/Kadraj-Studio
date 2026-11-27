#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod output;
mod project;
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

fn bridge_error(detail: impl ToString) -> Value {
    json!({"code":"engine_bridge","summary":"İşlem motoru çalıştırılamadı veya beklenmedik biçimde durdu.","detail":detail.to_string()})
}

fn run_worker(app: tauri::AppHandle, mut request: Value) -> Result<Value, Value> {
    let root = root();
    let cache = root.join(".cache");
    std::fs::create_dir_all(&cache).map_err(bridge_error)?;
    request["cache"] = json!(cache);
    let cancel_path = if request["action"] == "export" {
        let id = request["taskId"].as_str().ok_or_else(|| bridge_error("İşlem kimliği eksik"))?;
        Some(cancel_path(id).map_err(bridge_error)?)
    } else { None };
    if let Some(path) = &cancel_path { request["cancelPath"] = json!(path); }
    let python = std::env::var_os("KADRAJ_PYTHON").map(PathBuf::from).unwrap_or(root.join(".venv/Scripts/python.exe"));
    let mut command = Command::new(python);
    command.arg(root.join("engine/worker.py")).current_dir(&root)
        .env("PYTHONUTF8", "1").env("HF_HUB_DISABLE_TELEMETRY", "1")
        .env("HF_HOME", cache.join("huggingface"))
        .stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped());
    #[cfg(windows)] command.creation_flags(0x08000000);
    let mut child = command.spawn().map_err(|e| bridge_error(format!("Python başlatılamadı. .venv kurulumunu kontrol edin: {e}")))?;
    let mut stdin = child.stdin.take().unwrap();
    if let Err(e) = writeln!(stdin, "{}", request) { let _ = child.kill(); let _ = child.wait(); return Err(bridge_error(e)); }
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
            Ok(mut event) => match event["type"].as_str() {
                Some("progress") => { event["taskId"] = request["taskId"].clone(); let _ = app.emit("engine-progress", &event); },
                Some("result") => result = Some(event["data"].clone()),
                Some("error") => failure = Some(if event["error"].is_object() { event["error"].clone() } else { bridge_error(event["message"].as_str().unwrap_or("Motor hatası")) }),
                _ => {}
            },
            Err(e) => { failure = Some(bridge_error(format!("Motor iletişim hatası: {e}"))); let _ = child.kill(); break; }
        }
    }
    let status = child.wait().map_err(bridge_error)?;
    if let Some(path) = &cancel_path { let _ = std::fs::remove_file(path); }
    let diagnostic = errors.join().unwrap_or_default();
    if let Some(error) = failure { return Err(error); }
    if !status.success() { return Err(bridge_error(format!("Motor başarısız: {diagnostic}"))); }
    let result = result.ok_or_else(|| bridge_error("Motor sonuç döndürmedi"))?;
    if let Some(path) = result["preview"].as_str() { app.asset_protocol_scope().allow_file(path).map_err(bridge_error)?; }
    if request["action"] == "import" {
        if let Some(path) = result["path"].as_str() { app.asset_protocol_scope().allow_file(path).map_err(bridge_error)?; }
    }
    if let Some(assets) = result["assets"].as_array() {
        for asset in assets {
            if asset["error"].is_null() {
                if let Some(path) = asset["path"].as_str() { app.asset_protocol_scope().allow_file(path).map_err(bridge_error)?; }
            }
        }
    }
    Ok(result)
}

#[tauri::command]
async fn engine(app: tauri::AppHandle, jobs: tauri::State<'_, Jobs>, request: Value) -> Result<Value, Value> {
    if jobs.0.swap(true, Ordering::SeqCst) { return Err(json!({"code":"busy","summary":"Başka bir işlem sürüyor.","detail":"Aynı anda tek ağır işlem çalıştırılabilir."})); }
    let guard = BusyGuard(jobs.0.clone());
    tauri::async_runtime::spawn_blocking(move || { let _guard = guard; run_worker(app, request) }).await.map_err(bridge_error)?
}

fn cancel_path(id: &str) -> Result<PathBuf, String> {
    if id.is_empty() || id.len()>100 || !id.chars().all(|c| c.is_ascii_alphanumeric() || c=='-') { return Err("Geçersiz işlem kimliği".into()); }
    Ok(root().join(".cache").join(format!("cancel-{id}")))
}
#[tauri::command]
fn cancel_export(task_id: String, jobs: tauri::State<'_, Jobs>) -> Result<(), String> {
    if !jobs.0.load(Ordering::SeqCst) { return Ok(()); }
    std::fs::write(cancel_path(&task_id)?, b"cancel").map_err(|e| e.to_string())
}
fn main() {
    tauri::Builder::default().manage(Jobs::default()).plugin(tauri_plugin_dialog::init()).plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![engine, cancel_export, output::open_task_output, project::read_local, project::write_local])
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                if window.state::<Jobs>().0.load(Ordering::SeqCst) { api.prevent_close(); let _ = window.emit("close-blocked", "İşlem bitene kadar pencereyi açık tutun."); }
            }
        })
        .run(tauri::generate_context!()).expect("Kadraj Studio başlatılamadı");
}

#[cfg(test)]
mod cancellation_tests {
    #[test]
    fn cancellation_paths_stay_in_cache() {
        assert!(super::cancel_path("../outside").is_err());
        assert!(super::cancel_path("").is_err());
        assert_eq!(super::cancel_path("task-123").unwrap().parent().unwrap(),super::root().join(".cache"));
    }
}
