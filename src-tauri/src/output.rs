use std::path::PathBuf;
use tauri_plugin_opener::OpenerExt;
use serde_json::{json, Value};

fn error(detail: impl ToString) -> Value {
    json!({"code":"output_open", "summary":"Çıktı açılamadı. Dosya taşınmış veya silinmiş olabilir.", "detail":detail.to_string()})
}

fn checked_path(path: &str) -> Result<PathBuf, Value> {
    // Local data files only: no URLs, relative commands, network shares or executables.
    if !PathBuf::from(path).is_absolute() || path.starts_with("\\\\") || path.starts_with("//") {
        return Err(error("Yerel, mutlak bir dosya yolu gerekir."));
    }
    let resolved = std::fs::canonicalize(path).map_err(error)?;
    if !resolved.is_file() { return Err(error("Dosya bulunamadı.")); }
    let extension = resolved.extension().and_then(|e|e.to_str()).unwrap_or("").to_ascii_lowercase();
    if !["mp4","srt","ass"].contains(&extension.as_str()) { return Err(error("Yalnızca MP4, SRT ve ASS çıktıları açılabilir.")); }
    Ok(resolved)
}

#[tauri::command]
pub async fn open_task_output(app: tauri::AppHandle, path: String, reveal: bool) -> Result<(), Value> {
    tauri::async_runtime::spawn_blocking(move || {
        let path = checked_path(&path)?;
        if reveal { app.opener().reveal_item_in_dir(path).map_err(error) }
        else { app.opener().open_path(path.to_string_lossy(), None::<&str>).map_err(error) }
    }).await.map_err(error)?
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn rejects_commands_and_remote_paths() {
        for value in ["calc.exe", "https://example.com/a.mp4", "\\\\server\\a.mp4", "//server/a.mp4"] {
            assert!(checked_path(value).is_err());
        }
    }
}
