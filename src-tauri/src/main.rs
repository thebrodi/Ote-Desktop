#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod safety;
use rfd::AsyncFileDialog;
use rusqlite::{params, Connection, OpenFlags};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use tauri::{ipc::Channel, Manager};
use tempfile::NamedTempFile;

#[derive(Default)]
struct Session(Mutex<Option<(String, i64)>>);
fn require_main(window: &tauri::WebviewWindow) -> Result<(), String> {
    if window.label() != "main" {
        return Err("Use the main project window.".into());
    }
    Ok(())
}
fn err(e: impl ToString) -> String {
    e.to_string()
}
fn connect(path: &str) -> Result<Connection, String> {
    use rusqlite::config::DbConfig;
    let db = Connection::open_with_flags(path, OpenFlags::SQLITE_OPEN_READ_WRITE).map_err(err)?;
    db.set_db_config(DbConfig::SQLITE_DBCONFIG_DEFENSIVE, true)
        .map_err(err)?;
    db.set_db_config(DbConfig::SQLITE_DBCONFIG_ENABLE_TRIGGER, false)
        .map_err(err)?;
    db.execute_batch("PRAGMA trusted_schema=OFF; PRAGMA cell_size_check=ON;")
        .map_err(err)?;
    if db.query_row("SELECT EXISTS(SELECT 1 FROM sqlite_schema WHERE type IN ('view','trigger') OR (name='ote' AND sql LIKE 'CREATE VIRTUAL%'))",[],|row|row.get::<_,bool>(0)).map_err(err)?{
       return Err("Unsupported project schema.".into())
    }
    Ok(db)
}
// A native Save dialog confirms replacement for the exact path it returns.
// If we append an extension ourselves, confirm any collision separately.
async fn destination(mut path: PathBuf, ext: &str) -> Result<Option<PathBuf>, String> {
    if path.extension().is_none() {
        path.set_extension(ext);
        if path.try_exists().map_err(err)? {
            let answer = rfd::AsyncMessageDialog::new()
                .set_title("Replace existing file?")
                .set_description(format!("{} already exists. Replace it?", path.display()))
                .set_buttons(rfd::MessageButtons::YesNo)
                .show()
                .await;
            if answer != rfd::MessageDialogResult::Yes {
                return Ok(None);
            }
        }
    }
    if !path
        .extension()
        .is_some_and(|x| x.eq_ignore_ascii_case(ext))
    {
        return Err(format!("Use the .{ext} file extension."));
    }
    Ok(Some(path))
}
fn stage(
    path: &Path,
    write: impl FnOnce(&mut NamedTempFile) -> Result<(), String>,
) -> Result<(), String> {
    let mut tmp =
        NamedTempFile::new_in(path.parent().ok_or("Missing destination folder")?).map_err(err)?;
    write(&mut tmp)?;
    tmp.as_file().sync_all().map_err(err)?;
    tmp.persist(path).map_err(err)?;
    Ok(())
}
fn create(path: &str, data: &str) -> Result<i64, String> {
    write_project(path, data, None)
}
fn write_project(path: &str, data: &str, expected: Option<i64>) -> Result<i64, String> {
    let value: Value = serde_json::from_str(data).map_err(err)?;
    if !valid(&value) {
        return Err("Invalid project".into());
    }
    // Keep an existing SQLite file's revision increasing, so stale windows cannot save over it.
    if Path::new(path).try_exists().map_err(err)? && std::fs::metadata(path).map_err(err)?.len() > 0
    {
        // Never replace a locked or unreadable database after a failed read.
        let revision = read(path)?.0;
        if expected.is_some_and(|r| r != revision) {
            return Err("Destination changed. Save to a new file.".into());
        }
        let db = connect(path)?;
        return db.query_row(
            "UPDATE ote SET revision=revision+1, data=?1, previous=NULL WHERE id=1 AND revision=?2 RETURNING revision",
            params![data,revision], |r|r.get(0)
        ).map_err(err);
    }
    if expected.is_some_and(|r| r != 0) {
        return Err("Destination changed. Save to a new file.".into());
    }
    stage(Path::new(path), |tmp| {
        let mut db = connect(tmp.path().to_str().ok_or("Unsupported file name")?)?;
        let tx = db.transaction().map_err(err)?;
        tx.execute_batch("PRAGMA user_version=1; CREATE TABLE ote(id INTEGER PRIMARY KEY CHECK(id=1), revision INTEGER NOT NULL, data TEXT NOT NULL, previous TEXT)").map_err(err)?;
        tx.execute("INSERT INTO ote VALUES(1,1,?,NULL)", [data])
            .map_err(err)?;
        tx.commit().map_err(err)
    })?;
    Ok(1)
}
fn read(path: &str) -> Result<(i64, String, Option<String>), String> {
    let db = connect(path)?;
    db.query_row("SELECT revision,data,previous FROM ote WHERE id=1 AND (SELECT user_version FROM pragma_user_version)=1",[],|row|Ok((row.get(0)?,row.get(1)?,row.get(2)?))).map_err(|_|"Cannot read this Ote project version.".into())
}
fn update(path: &str, rev: i64, data: &str) -> Result<(), String> {
    let db = connect(path)?;
    let changed = db
        .execute(
            "UPDATE ote SET previous=data,data=?1,revision=revision+1 WHERE id=1 AND revision=?2",
            params![data, rev],
        )
        .map_err(err)?;
    if changed != 1 {
        return Err("Project changed elsewhere. Reopen or save a copy.".into());
    }
    Ok(())
}
fn valid_memo_node(n: &Value) -> bool {
    let a = &n["attrs"];
    if n.get("content").is_some_and(|children| {
        !children
            .as_array()
            .is_some_and(|items| items.iter().all(valid_memo_node))
    }) {
        return false;
    }
    if n.get("marks").is_some_and(|marks| {
        !marks
            .as_array()
            .is_some_and(|items| items.iter().all(|m| m["type"].is_string()))
    }) {
        return false;
    }
    match n["type"].as_str() {
        Some("doc") => n["content"].is_array(),
        Some("reference") => {
            matches!(a["kind"].as_str(), Some("document" | "code" | "memo"))
                && a["target"].is_string()
        }
        Some("evidence") => {
            a["target"].is_string()
                && a["original"].is_string()
                && matches!((a["start"].as_u64(),a["end"].as_u64()),(Some(start),Some(end)) if start<=end)
        }
        Some("text") => n["text"].is_string(),
        Some(
            "paragraph" | "heading" | "blockquote" | "bulletList" | "orderedList" | "listItem"
            | "hardBreak" | "horizontalRule" | "codeBlock" | "table" | "tableRow" | "tableHeader"
            | "tableCell",
        ) => true,
        _ => false,
    }
}
fn valid(value: &Value) -> bool {
    if value.get("history").is_some_and(|h| {
        !h.as_array().is_some_and(|rows| {
            rows.iter()
                .all(|r| r["date"].is_string() && r["event"].is_string())
        })
    }) {
        return false;
    }

    if let Some(raw) = value.get("memos") {
        let mut ids = std::collections::HashSet::new();
        if !raw.as_array().is_some_and(|memos| {
            memos.iter().all(|m| {
                m["id"]
                    .as_str()
                    .is_some_and(|id| !id.is_empty() && ids.insert(id))
                    && ["title", "tags", "folder"]
                        .iter()
                        .all(|key| m[*key].is_string())
                    && m["project"].is_boolean()
                    && m["body"]["type"] == "doc"
                    && valid_memo_node(&m["body"])
            })
        }) {
            return false;
        }
    }

    let (Some(docs), Some(codes)) = (value["docs"].as_array(), value["codes"].as_array()) else {
        return false;
    };
    // Older projects have no metadata. Newly created codes can use defaults.
    if let Some(raw) = value.get("details") {
        let Some(info) = raw.as_array() else {
            return false;
        };
        if info.len() > codes.len() {
            return false;
        }
        let mut complete = vec![false; codes.len()];
        for (i, item) in info.iter().enumerate() {
            if item.get("sets").is_some_and(|v| {
                !v.as_array()
                    .is_some_and(|sets| sets.iter().all(Value::is_string))
            }) {
                return false;
            }
            if !["color", "definition", "example", "inclusion", "exclusion"]
                .iter()
                .all(|key| item[*key].is_string())
            {
                return false;
            }
            let mut k = i;
            let mut branch = Vec::new();
            while !complete[k] && k < info.len() {
                if branch.len() >= codes.len() {
                    return false;
                }
                branch.push(k);
                if info[k]["parent"].is_null() {
                    break;
                }
                let Some(parent) = info[k]["parent"].as_u64() else {
                    return false;
                };
                if parent >= codes.len() as u64 {
                    return false;
                }
                k = parent as usize;
            }
            for node in branch {
                complete[node] = true
            }
        }
    }
    if let Some(queries) = value.get("queries") {
        if !queries.as_array().is_some_and(|list| {
            list.iter().all(|q| {
                ["name", "code", "scope", "combine"]
                    .iter()
                    .all(|field| q[*field].is_string())
                    && q["conditions"].as_array().is_some_and(|cs| {
                        cs.iter().all(|c| {
                            ["value", "attribute", "kind", "op"]
                                .iter()
                                .all(|field| c[*field].is_string())
                                && c["negate"].is_boolean()
                                && c["distance"].is_number()
                        })
                    })
            })
        }) {
            return false;
        }
    }
    if value.get("stopwords").is_some_and(|v| !v.is_string()) {
        return false;
    }
    let mut identities = std::collections::HashSet::new();
    if let Some(paths) = value.get("folders") {
        if !paths
            .as_array()
            .is_some_and(|paths| paths.iter().all(Value::is_string))
        {
            return false;
        }
    }
    codes.iter().all(Value::is_string)
        && docs.iter().all(|d| {
            let (Some(text), Some(marks)) = (d["text"].as_str(), d["marks"].as_array()) else {
                return false;
            };
            let len = text.encode_utf16().count() as u64;
            if let Some(id) = d.get("id") {
                if !id
                    .as_str()
                    .is_some_and(|id| !id.is_empty() && identities.insert(id))
                {
                    return false;
                }
            }
            if let Some(raw) = d.get("quotations") {
                if !raw.as_array().is_some_and(|quotes| {
                    quotes.iter().all(|q| {
                        let (Some(a), Some(b)) = (q["start"].as_u64(), q["end"].as_u64()) else {
                            return false;
                        };
                        a <= b
                            && b <= len
                            && ["collection", "original"]
                                .iter()
                                .all(|k| q[*k].as_str().is_some_and(|s| !s.trim().is_empty()))
                            && q["note"].is_string()
                            && matches!(q["kind"].as_str(), Some("Illustrative" | "Counterexample"))
                    })
                }) {
                    return false;
                }
            }
            if let Some(attrs) = d.get("attributes") {
                if !attrs.as_array().is_some_and(|list| {
                    list.iter().all(|a| {
                        ["name", "type", "value"]
                            .iter()
                            .all(|key| a[*key].is_string())
                    })
                }) {
                    return false;
                }
            }
            d.get("favourite").is_none_or(Value::is_boolean)
                && ["participant", "group", "folder"]
                    .iter()
                    .all(|key| d.get(*key).is_none_or(Value::is_string))
                && d["name"].is_string()
                && marks.iter().all(|m| {
                    let (Some(a), Some(b)) = (m["start"].as_u64(), m["end"].as_u64()) else {
                        return false;
                    };
                    a < b
                        && b <= len
                        && if m.get("code").is_some() {
                            m["code"].as_u64().is_some_and(|k| k < codes.len() as u64)
                        } else {
                            m["memo"].is_string()
                        }
                })
        })
}
#[tauri::command]
async fn project(
    window: tauri::WebviewWindow,
    app: tauri::AppHandle,
    state: tauri::State<'_, Session>,
    data: Option<String>,
) -> Result<Value, String> {
    require_main(&window)?;
    let dialog = AsyncFileDialog::new().add_filter("Ote project", &["ote"]);
    let file = if data.is_some() {
        dialog.set_file_name("Untitled.ote").save_file().await
    } else {
        dialog.pick_file().await
    };
    let Some(file) = file else {
        return Ok(Value::Null);
    };
    let Some(path) = destination(file.path().to_owned(), "ote").await? else {
        return Ok(Value::Null);
    };
    let path = path.to_str().ok_or("Unsupported file name")?;
    let mut current = state.0.lock().map_err(err)?;
    let (rev, body, previous) = if let Some(body) = data {
        let mut expected = 0;
        if std::fs::metadata(path).is_ok_and(|m| m.len() > 0) {
            let (rev, old, _) = read(path)?;
            expected = rev;
            if current
                .as_ref()
                .is_some_and(|(active, r)| active == path && *r != rev)
            {
                return Err("Project changed elsewhere. Save under a different name.".into());
            }
            safety::snapshot(&safety::root(&app)?, path, &old, true)
                .map_err(|e| format!("Cannot back up before replacement: {e}"))?;
        }
        let revision = write_project(path, &body, Some(expected))?;
        (revision, body, None)
    } else {
        read(path)?
    };
    let value: Value = serde_json::from_str(&body).map_err(err)?;
    if !valid(&value) {
        return Err("Invalid project".into());
    }
    let previous = previous
        .and_then(|s| serde_json::from_str::<Value>(&s).ok())
        .filter(valid);
    *current = Some((path.to_owned(), rev));
    let warning = safety::root(&app)
        .and_then(|root| safety::remember(&root, path))
        .err();
    Ok(json!({"warning":warning,"path":path,"data":value,"previous":previous}))
}
#[tauri::command]
fn save(
    window: tauri::WebviewWindow,
    app: tauri::AppHandle,
    state: tauri::State<Session>,
    path: String,
    data: String,
) -> Result<Option<String>, String> {
    require_main(&window)?;
    let mut current = state.0.lock().map_err(err)?;
    let (active, rev) = current.as_mut().ok_or("Open a project first")?;
    if path != *active {
        return Err("Reopen the original file.".into());
    }
    if !valid(&serde_json::from_str(&data).map_err(err)?) {
        return Err("Invalid project. Changes were not saved.".into());
    }
    update(active, *rev, &data)?;
    *rev += 1;
    Ok(safety::root(&app)
        .and_then(|root| safety::snapshot(&root, active, &data, false))
        .err())
}
#[tauri::command]
async fn export_report(format: String, data: Vec<u8>) -> Result<bool, String> {
    match format.as_str() {
        "qdc" | "xlsx" | "docx" | "zip" | "txt" | "md" | "csv" => {
            save_export(&format, "Ote export", data).await
        }
        _ => Err("Unknown export format.".into()),
    }
}
#[tauri::command]
async fn export_csv(data: String) -> Result<bool, String> {
    save_export("csv", "Ote analysis", data.into_bytes()).await
}
#[tauri::command]
async fn print_document(window: tauri::WebviewWindow) -> Result<(), String> {
    window.print().map_err(err)
}
#[tauri::command]
async fn export_figure(format: String, data: Vec<u8>) -> Result<bool, String> {
    match format.as_str() {
        "svg" | "png" => save_export(&format, "Ote figure", data).await,
        _ => Err("Unknown figure format.".into()),
    }
}
#[tauri::command]
async fn export_quotations(format: String, data: Vec<u8>) -> Result<bool, String> {
    match format.as_str() {
        "docx" | "xlsx" => save_export(&format, "Ote quotations", data).await,
        _ => Err("Unknown export format.".into()),
    }
}
#[tauri::command]
async fn export_qdpx(data: Vec<u8>) -> Result<bool, String> {
    save_export("qdpx", "Ote exchange", data).await
}
async fn save_export(ext: &str, name: &str, data: Vec<u8>) -> Result<bool, String> {
    let Some(file) = AsyncFileDialog::new()
        .add_filter(ext.to_uppercase(), &[ext])
        .set_file_name(format!("{name}.{ext}"))
        .save_file()
        .await
    else {
        return Ok(false);
    };
    let Some(path) = destination(file.path().to_owned(), ext).await? else {
        return Ok(false);
    };
    stage(&path, |tmp| tmp.write_all(&data).map_err(err))?;
    Ok(true)
}
// A detached view only sends requests. The main window serializes all project saves.
struct Bridge {
    main: Channel<Value>,
    child: Option<Channel<Value>>,
}
#[derive(Default)]
struct Bridges(Mutex<HashMap<String, Bridge>>);
#[tauri::command]
async fn detach(
    window: tauri::WebviewWindow,
    label: String,
    sink: Channel<Value>,
    bridges: tauri::State<'_, Bridges>,
) -> Result<(), String> {
    if window.label() != "main"
        || !label.starts_with("compare-")
        || !label.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
    {
        return Err("Invalid comparison window".into());
    }
    bridges.0.lock().map_err(err)?.insert(
        label.clone(),
        Bridge {
            main: sink,
            child: None,
        },
    );
    if let Err(e) =
        tauri::WebviewWindowBuilder::new(window.app_handle(), &label, tauri::WebviewUrl::default())
            .title("Ote · Compare")
            .inner_size(510., 740.)
            .min_inner_size(370., 420.)
            .build()
    {
        bridges.0.lock().map_err(err)?.remove(&label);
        return Err(err(e));
    }
    Ok(())
}
#[tauri::command]
fn join_comparison(
    window: tauri::WebviewWindow,
    sink: Channel<Value>,
    bridges: tauri::State<Bridges>,
) -> Result<(), String> {
    let main = {
        let mut map = bridges.0.lock().map_err(err)?;
        let bridge = map.get_mut(window.label()).ok_or("Comparison closed")?;
        bridge.child = Some(sink);
        bridge.main.clone()
    };
    main.send(json!({"type":"ready"})).map_err(err)
}
#[tauri::command]
fn relay(
    window: tauri::WebviewWindow,
    label: String,
    message: Value,
    bridges: tauri::State<Bridges>,
) -> Result<(), String> {
    let dest = {
        let map = bridges.0.lock().map_err(err)?;
        let bridge = map.get(&label).ok_or("Comparison closed")?;
        if window.label() == "main" {
            bridge.child.clone().ok_or("Opening comparison")?
        } else if window.label() == label {
            bridge.main.clone()
        } else {
            return Err("Invalid comparison".into());
        }
    };
    dest.send(message).map_err(err)
}
#[tauri::command]
async fn comparison_window(window: tauri::WebviewWindow, action: String) -> Result<(), String> {
    if !window.label().starts_with("compare-") {
        return Err("Invalid window".into());
    }
    match action.as_str() {
        "close" => window.close().map_err(err),
        "source" => window
            .get_webview_window("main")
            .ok_or("Project closed")?
            .set_focus()
            .map_err(err),
        _ => Err("Unknown action".into()),
    }
}
fn main() {
    tauri::Builder::default()
        .manage(Session::default())
        .manage(Bridges::default())
        .on_window_event(|win, event| {
            if matches!(event, tauri::WindowEvent::Destroyed) && win.label().starts_with("compare-")
            {
                if let Ok(mut map) = win.state::<Bridges>().0.lock() {
                    if let Some(bridge) = map.remove(win.label()) {
                        let _ = bridge.main.send(json!({"type":"closed"}));
                    }
                }
            }
            if matches!(event, tauri::WindowEvent::Destroyed) && win.label() == "main" {
                for (id, child) in win.webview_windows() {
                    if id.starts_with("compare-") {
                        let _ = child.close();
                    }
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            project,
            safety::recovery,
            export_report,
            export_csv,
            export_qdpx,
            export_quotations,
            export_figure,
            print_document,
            save,
            detach,
            relay,
            join_comparison,
            comparison_window
        ])
        .run(tauri::generate_context!())
        .expect("Ote startup failed");
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn reject_unexpected_schema() {
        let tmp = tempfile::tempdir().unwrap();
        let path = tmp.path().join("test.ote");
        let path = path.to_str().unwrap();
        create(path, r#"{"docs":[],"codes":[]}"#).unwrap();
        connect(path)
            .unwrap()
            .execute_batch("CREATE VIEW extra AS SELECT 1")
            .unwrap();
        assert!(read(path).is_err());
    }
    #[test]
    fn memo_validation() {
        let mut p = json!({"codes":[],"docs":[],"memos":[{"id":"a","title":"Test","tags":"","folder":"","project":false,"body":{"type":"doc","content":[{"type":"evidence","attrs":{"target":"deleted","original":"🌱","start":0,"end":2}},{"type":"paragraph","content":[{"type":"reference","attrs":{"kind":"code","target":"Topic"}}]}]}}]});
        assert!(valid(&p));
        p["memos"][0]["body"]["content"][0]["attrs"]["end"] = json!(-1);
        assert!(!valid(&p));
    }
    #[test]
    fn quotation_validation() {
        let mut project = json!({"codes":[],"docs":[{"name":"Source","marks":[],"text":"🌱","quotations":[{"collection":"Draft","original":"Earlier text","kind":"Counterexample","note":"","start":2,"end":2}]}]});
        assert!(valid(&project));
        project["docs"][0]["quotations"][0]["end"] = json!(3);
        assert!(!valid(&project));
    }
    #[test]
    fn multilingual_round_trip() {
        let path = std::env::temp_dir().join(format!("ote-multi-{}.ote", std::process::id()));
        let path = path.to_str().unwrap();
        let data = json!({"codes":["A","B"],"docs":[{"name":"test","text":"🌱 Hyvää päivää","marks":[{"start":0,"end":9,"code":0},{"start":3,"end":15,"code":1},{"start":3,"end":8,"memo":"note"}]}]});
        create(path, &data.to_string()).unwrap();
        let opened: Value = serde_json::from_str(&read(path).unwrap().1).unwrap();
        assert!(valid(&opened));
        assert_eq!(opened, data);
        let mut enriched = opened;
        let item = json!({"color":"Rose","parent":null,"definition":"Greeting","inclusion":"Hi","exclusion":"Bye","example":"Hyvää päivää"});
        enriched["details"] = json!([item, item]);
        enriched["details"][1]["parent"] = json!(0);
        enriched["stopwords"] = json!("the and");
        enriched["queries"] = json!([{"name":"Overlap","code":"A","scope":"","combine":"All","conditions":[{"kind":"Overlap","negate":false,"value":"B","attribute":"","op":"=","distance":0}]}]);
        enriched["folders"] = json!(["Study/Intake"]);
        enriched["docs"][0]["id"] = json!("interview-1");
        enriched["docs"][0]["folder"] = json!("Study/Intake");
        enriched["docs"][0]["favourite"] = json!(true);
        enriched["docs"][0]["attributes"] = json!([{"name":"Age","value":"32","type":"Number"}]);
        update(path, 1, &enriched.to_string()).unwrap();
        let recovered: Value = serde_json::from_str(&read(path).unwrap().1).unwrap();
        assert!(valid(&recovered));
        assert_eq!(recovered, enriched);
        enriched["details"][0]["parent"] = json!(1);
        assert!(!valid(&enriched));
        std::fs::remove_file(path).unwrap();
    }
    #[test]
    fn confirmed_replacement() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("test.ote");
        let path = file.to_str().unwrap();
        let first = r#"{"docs":[],"codes":["one"]}"#;
        let next = r#"{"docs":[],"codes":["two"]}"#;
        assert_eq!(create(path, first).unwrap(), 1);
        assert_eq!(create(path, next).unwrap(), 2);
        assert!(update(path, 1, "stale").is_err());
        assert!(write_project(path, first, Some(1)).is_err());
        assert_eq!(read(path).unwrap(), (2, next.into(), None));
        let out = dir.path().join("test.csv");
        std::fs::write(&out, "original").unwrap();
        assert!(stage(&out, |tmp| {
            tmp.write_all(b"partial").unwrap();
            Err("failed".into())
        })
        .is_err());
        assert_eq!(std::fs::read_to_string(&out).unwrap(), "original");
        stage(&out, |tmp| tmp.write_all(b"new").map_err(err)).unwrap();
        assert_eq!(std::fs::read_to_string(&out).unwrap(), "new");
    }
    #[test]
    fn persist_and_recover() {
        let p = std::env::temp_dir().join(format!("ote-{}.ote", std::process::id()));
        let path = p.to_str().unwrap();
        create(path, r#"{"docs":[],"codes":[]}"#).unwrap();
        assert!(create(path, "invalid").is_err());
        update(path, 1, "Hyvää 🌱").unwrap();
        assert!(update(path, 1, "stale").is_err());
        {
            let db = connect(path).unwrap();
            db.execute_batch("BEGIN; UPDATE ote SET data='interrupted'")
                .unwrap();
        }
        assert_eq!(
            read(path).unwrap(),
            (
                2,
                "Hyvää 🌱".to_owned(),
                Some(r#"{"docs":[],"codes":[]}"#.into())
            )
        );
        let previous: String = connect(path)
            .unwrap()
            .query_row("SELECT previous FROM ote", [], |r| r.get(0))
            .unwrap();
        update(path, 2, &previous).unwrap();
        assert_eq!(read(path).unwrap().1, previous);
        std::fs::remove_file(p).unwrap();
    }
}
