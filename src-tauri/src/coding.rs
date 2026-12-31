// Exchanging a copy must never activate it or replace the open project.
use super::*;

#[derive(Default)]
pub(super) struct Pending(Mutex<Option<PathBuf>>);

// Imported memo trees are displayed even though they are separate from the owner's notebook.
pub(super) fn valid_metadata(data: &Value) -> bool {
    let valid_coder = |c: &Value| {
        c["id"].as_str().is_some_and(|s| !s.is_empty())
            && c["name"]
                .as_str()
                .is_some_and(|s| !s.trim().is_empty() && s.encode_utf16().count() <= 80)
    };
    let valid_mode =
        |a: &Value| matches!(a["mode"].as_str(), Some("Independent" | "Collaborative"));
    if let Some(a) = data.get("assignment") {
        return data.get("team").is_none()
            && valid_mode(a)
            && a["allowNew"].is_boolean()
            && a["inherited"].is_array()
            && a["memoIds"].is_array()
            && a["originalCodes"].is_array()
            && a.get("coder").is_none_or(valid_coder);
    }
    data.get("team").is_none_or(|t| {
        valid_coder(&t["owner"])
            && t["returns"].as_array().is_some_and(|layers| {
                !layers.is_empty()
                    && layers.iter().all(|r| {
                        valid_coder(&r["coder"])
                            && valid_mode(r)
                            && r["docs"].is_array()
                            && r["codes"].is_array()
                            && r["details"].is_array()
                            && valid_memos(&r["memos"])
                    })
            })
    })
}
fn check(data: &Value) -> Result<(), String> {
    if !valid(data) || !data["assignment"].is_object() {
        return Err("Choose an Ote copy made with Share for coding.".into());
    }
    Ok(())
}
fn write_copy(path: &Path, body: &str, password: Option<&str>) -> Result<(), String> {
    let value: Value = serde_json::from_str(body).map_err(err)?;
    check(&value)?;
    if path.try_exists().map_err(err)? {
        return Err(
            "Use a new file name for the coding copy. Your existing file is unchanged.".into(),
        );
    }
    if let Some(password) = password {
        let key = vault::Key::new(password)?;
        return vault::create(path.to_str().ok_or("Unsupported file name")?, &key, body);
    }
    let file =
        NamedTempFile::new_in(path.parent().ok_or("Missing destination folder")?).map_err(err)?;
    initialize_plain(file.path(), body)?;
    file.as_file().sync_all().map_err(err)?;
    file.persist_noclobber(path).map_err(err)?;
    Ok(())
}
#[tauri::command]
pub(super) async fn share_coding(
    window: tauri::WebviewWindow,
    data: String,
    password: Option<String>,
) -> Result<bool, String> {
    require_main(&window)?;
    let secret = password.map(zeroize::Zeroizing::new);
    let Some(path) = choose_path(true).await? else {
        return Ok(false);
    };
    tauri::async_runtime::spawn_blocking(move || {
        write_copy(&path, &data, secret.as_ref().map(|s| s.as_str()))
    })
    .await
    .map_err(err)??;
    Ok(true)
}
fn read_copy(file: &Path, password: Option<&str>) -> Result<Value, String> {
    let path = file.to_str().ok_or("Unsupported file name")?;
    let data = if vault::protected(path)? {
        let Some(password) = password else {
            return Ok(json!({"locked":true}));
        };
        vault::unlock(path, password)?.2
    } else {
        serde_json::from_str(&read(path)?.1).map_err(err)?
    };
    check(&data)?;
    Ok(json!({"data":data}))
}
#[tauri::command]
pub(super) async fn import_coding(
    window: tauri::WebviewWindow,
    pending: tauri::State<'_, Pending>,
    password: Option<String>,
) -> Result<Value, String> {
    require_main(&window)?;
    let secret = password.map(zeroize::Zeroizing::new);
    let path = if secret.is_some() {
        pending
            .0
            .lock()
            .map_err(err)?
            .clone()
            .ok_or("Choose a coding copy first.")?
    } else {
        *pending.0.lock().map_err(err)? = None;
        let Some(path) = choose_path(false).await? else {
            return Ok(Value::Null);
        };
        path
    };
    let source = path.clone();
    let result = tauri::async_runtime::spawn_blocking(move || {
        read_copy(&source, secret.as_ref().map(|s| s.as_str()))
    })
    .await
    .map_err(err)??;
    *pending.0.lock().map_err(err)? = (result["locked"] == true).then_some(path);
    Ok(result)
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn coding_copy_is_new_and_independent() {
        let dir = tempfile::tempdir().unwrap();
        let body = r#"{"assignment":{"mode":"Independent","allowNew":true,"inherited":[],"originalCodes":["Fictional marker"],"memoIds":[]},"docs":[],"codes":["Fictional marker"]}"#;
        for password in [None, Some("demo ocean violet fictional maple")] {
            let file = dir.path().join(if password.is_some() {
                "secure.ote"
            } else {
                "plain.ote"
            });
            write_copy(&file, body, password).unwrap();
            let bytes = std::fs::read(&file).unwrap();
            assert!(write_copy(&file, body, None).is_err());
            assert_eq!(std::fs::read(&file).unwrap(), bytes);
            if password.is_some() {
                assert!(!String::from_utf8_lossy(&bytes).contains("Fictional marker"));
                assert_eq!(read_copy(&file, None).unwrap()["locked"], true);
                assert!(read_copy(&file, Some("wrong")).is_err());
            }
            assert_eq!(
                read_copy(&file, password).unwrap()["data"]["codes"][0],
                "Fictional marker"
            );
        }
    }
}
