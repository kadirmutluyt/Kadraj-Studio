use serde_json::{json, Value};
use std::{io::Write, path::PathBuf};
fn error(e: impl ToString) -> Value { json!({"code":"local_project","summary":"Yerel kayıt işlemi tamamlanamadı.","detail":e.to_string()}) }
fn target(slot: &str, path: Option<String>) -> Result<PathBuf,Value> {
    if !["project","subtitle-presets"].contains(&slot) {return Err(error("Bilinmeyen kayıt türü"));}
    if let Some(path)=path {
        let path=PathBuf::from(path);
        if slot!="project" || !path.is_absolute() || !path.to_string_lossy().ends_with(".kadraj.json") {return Err(error("Mutlak .kadraj.json proje yolu gerekir"));}
        return Ok(path);
    }
    let folder=PathBuf::from(env!("CARGO_MANIFEST_DIR")).parent().unwrap().join("projects");
    std::fs::create_dir_all(&folder).map_err(error)?;
    Ok(folder.join(format!("{slot}.json")))
}
#[tauri::command]
pub async fn read_local(slot:String,path:Option<String>)->Result<Value,Value>{
    tauri::async_runtime::spawn_blocking(move||{
        let file=target(&slot,path)?;
        if !file.exists(){return Ok(json!({"data":null}));}
        if std::fs::metadata(&file).map_err(error)?.len()>12_000_000{return Err(error("Kayıt boyutu sınırı aşıldı"));}
        let parsed=serde_json::from_slice::<Value>(&std::fs::read(&file).map_err(error)?);
        let (data,recovered)=match parsed {Ok(data)=>(data,false),Err(original)=>{
            let backup=file.with_extension("json.bak");
            let bytes=std::fs::read(backup).map_err(|_|error(original.to_string()))?;
            (serde_json::from_slice::<Value>(&bytes).map_err(error)?,true)
        }};
        Ok(json!({"data":data,"recovered":recovered}))
    }).await.map_err(error)?
}
#[tauri::command]
pub async fn write_local(slot:String,path:Option<String>,data:Value)->Result<(),Value>{
    tauri::async_runtime::spawn_blocking(move||{
        if !data.is_object(){return Err(error("Geçersiz kayıt"));}
        let bytes=serde_json::to_vec(&data).map_err(error)?;
        if bytes.len()>12_000_000{return Err(error("Kayıt boyutu sınırı aşıldı"));}
        let file=target(&slot,path)?;
        let nonce=std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_err(error)?.as_nanos();
        let temp=file.with_extension(format!("{nonce}.tmp"));
        let result=(||{
            let mut output=std::fs::OpenOptions::new().write(true).create_new(true).open(&temp).map_err(error)?;
            output.write_all(&bytes).map_err(error)?;output.sync_all().map_err(error)?;drop(output);
            if file.exists() && serde_json::from_slice::<Value>(&std::fs::read(&file).map_err(error)?).is_ok(){std::fs::copy(&file,file.with_extension("json.bak")).map_err(error)?;}
            std::fs::rename(&temp,&file).map_err(error)?;Ok(())
        })();
        if result.is_err(){let _=std::fs::remove_file(&temp);}result
    }).await.map_err(error)?
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn local_roundtrip_backup_and_source_guard() {
        let folder=PathBuf::from(env!("CARGO_MANIFEST_DIR")).parent().unwrap().join("test-output").join(format!("project-{}",std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()));
        std::fs::create_dir_all(&folder).unwrap();
        let path=folder.join("test.kadraj.json").to_string_lossy().to_string();
        let first=json!({"text":"İlkay Gündoğan, Vinícius Júnior","timing":[0.1,1.2]});
        tauri::async_runtime::block_on(write_local("project".into(),Some(path.clone()),first.clone())).unwrap();
        let read=tauri::async_runtime::block_on(read_local("project".into(),Some(path.clone()))).unwrap();
        assert_eq!(read["data"],first);
        tauri::async_runtime::block_on(write_local("project".into(),Some(path.clone()),json!({"text":"düzenlendi"}))).unwrap();
        let backup:Value=serde_json::from_slice(&std::fs::read(PathBuf::from(&path).with_extension("json.bak")).unwrap()).unwrap();assert_eq!(backup,first);
        std::fs::write(&path,b"{broken").unwrap();
        let recovered=tauri::async_runtime::block_on(read_local("project".into(),Some(path.clone()))).unwrap();
        assert_eq!(recovered["data"],first);assert_eq!(recovered["recovered"],true);
        assert!(target("project",Some(folder.join("source.mp4").to_string_lossy().to_string())).is_err());
        std::fs::remove_dir_all(folder).unwrap();
    }
}
