#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod coding;
mod copies;
mod presence;
mod safety;
#[cfg(any(target_os = "macos", windows))]
mod termination;
mod vault;
use rfd::AsyncFileDialog;
use rusqlite::{params, Connection, OpenFlags};
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use tauri::{ipc::Channel, Manager};
use tempfile::NamedTempFile;

#[derive(Default)]
struct Session(Mutex<Option<Active>>, Mutex<Option<(String, bool)>>);
struct Active {
    path: String,
    rev: i64,
    key: Option<Arc<vault::Key>>,
    resume: Option<Arc<vault::Resume>>,
    presence: Option<NamedTempFile>,
    first_change: bool,
    needs_final: bool,
}
impl Active {
    fn new(path: &str, rev: i64, key: Option<Arc<vault::Key>>) -> Self {
        Self {
            path: path.to_owned(),
            rev,
            key,
            resume: None,
            presence: None,
            first_change: true,
            needs_final: false,
        }
    }
    // Called only after reading a valid project or verifying a new copy.
    fn open_notices(&mut self, root: &Path, previous: Option<&Self>) -> Option<String> {
        let mut notices = Vec::new();
        let own = previous.and_then(|a| a.presence.as_ref());
        match presence::register(root, &self.path, own) {
            Ok((marker, busy)) => {
                self.presence = Some(marker);
                if busy {
                    notices.push("This project is already open in another Ote window. Edit in one window or use Save as for a separate copy.".to_owned());
                }
            }
            Err(_) => notices.push(
                "Ote couldn't check for other open windows. Edit this file in one window only."
                    .to_owned(),
            ),
        }
        if let Some(id) = self.key.as_ref().and_then(|k| k.identity()) {
            notices.extend(
                safety::observe(root, &self.path, &id, self.rev)
                    .unwrap_or_else(|e| Some(format!("Revision history unavailable. {e}"))),
            );
        }
        (!notices.is_empty()).then(|| notices.join(" "))
    }
    fn unlocked(&self) -> Result<(), String> {
        if self.resume.is_some() {
            Err("Unlock the project first.".into())
        } else {
            Ok(())
        }
    }
    fn lock(&mut self) -> Result<(), String> {
        if self.resume.is_none() {
            let key = self
                .key
                .as_ref()
                .ok_or("Open an encrypted project first.")?;
            self.resume = Some(Arc::new(vault::Resume::new(key)?));
            self.key = None;
        }
        Ok(())
    }
    fn backup(&self, root: &Path) -> Result<(), String> {
        self.unlocked()?;
        let body = if let Some(k) = &self.key {
            vault::current(&self.path, k, self.rev)?
        } else {
            let (rev, body, _) = read(&self.path)?;
            if rev != self.rev {
                return Err("Project changed elsewhere. Reopen or save a copy.".into());
            }
            body
        };
        safety::snapshot(root, &self.path, &body, true, self.key.as_deref())
    }
    fn save(&mut self, root: &Path, data: &str) -> Result<Option<String>, String> {
        self.unlocked()?;
        if !valid(&serde_json::from_str(data).map_err(err)?) {
            return Err("Invalid project. Changes were not saved.".into());
        }
        if self.first_change {
            self.backup(root).map_err(|e|format!("Cannot back up before the first change. Project unchanged. Check your backup folder. {e}"))?;
        }
        if let Some(k) = &self.key {
            if let Some(upgraded) = vault::update(&self.path, k, self.rev, data)? {
                self.key = Some(Arc::new(upgraded));
            }
        } else {
            update(&self.path, self.rev, data)?
        }
        self.first_change = false;
        self.rev += 1;
        self.needs_final = true;
        let backup = safety::snapshot(root, &self.path, data, false, self.key.as_deref()).err();
        let history =
            self.key.as_ref().and_then(|k| k.identity()).and_then(|id| {
                safety::observe(root, &self.path, &id, self.rev).unwrap_or_else(Some)
            });
        Ok(backup.map(|e| format!("Backup failed. {e}")).or(history))
    }
    fn finish(&mut self, root: &Path) -> Result<(), String> {
        self.unlocked()?;
        if self.needs_final {
            self.backup(root)?;
            self.needs_final = false;
        }
        Ok(())
    }
}
impl Session {
    fn unlocked(&self) -> Result<(), String> {
        if let Some(active) = self.0.lock().map_err(err)?.as_ref() {
            active.unlocked()?;
        }
        Ok(())
    }
    fn finish(&self, app: &tauri::AppHandle) -> Result<(), String> {
        if let Some(active) = self.0.lock().map_err(err)?.as_mut() {
            active.finish(&safety::root(app)?)?;
        }
        Ok(())
    }
    async fn confirm_switch(&self, app: &tauri::AppHandle) -> Result<bool, String> {
        check_columns(app)?;
        let Err(reason) = self.finish(app) else {
            return Ok(true);
        };
        self.unlocked()?;
        let answer = rfd::AsyncMessageDialog::new()
            .set_title("Continue without a final backup?")
            .set_description(format!(
                "Ote could not back up the current project. {reason}\n\nChoose No to stay here and use Save as with a new filename. Choosing Yes leaves the current project without a final backup."
            ))
            .set_buttons(rfd::MessageButtons::YesNo)
            .show().await;
        self.unlocked()?;
        Ok(answer == rfd::MessageDialogResult::Yes)
    }
}
fn require_main(window: &tauri::WebviewWindow) -> Result<(), String> {
    if window.label() != "main" {
        return Err("Use the main project window.".into());
    }
    window.state::<Session>().unlocked()
}
#[tauri::command]
fn lock_project(window: tauri::WebviewWindow, state: tauri::State<Session>) -> Result<(), String> {
    if window.label() != "main" {
        return Err("Use the main window.".into());
    }
    state
        .0
        .lock()
        .map_err(err)?
        .as_mut()
        .ok_or("No open project.")?
        .lock()?;
    for (label, child) in window.webview_windows() {
        if label.starts_with("compare-") {
            child.hide().or_else(|_| child.destroy()).map_err(err)?;
        }
    }
    Ok(())
}
#[tauri::command]
async fn resume_project(
    window: tauri::WebviewWindow,
    state: tauri::State<'_, Session>,
    password: String,
) -> Result<(), String> {
    if window.label() != "main" {
        return Err("Use the main window.".into());
    }
    let password = zeroize::Zeroizing::new(password);
    let proof = state
        .0
        .lock()
        .map_err(err)?
        .as_ref()
        .and_then(|a| a.resume.clone())
        .ok_or("No locked project.")?;
    let task = proof.clone();
    let key = tauri::async_runtime::spawn_blocking(move || task.verify(&password))
        .await
        .map_err(err)??;
    {
        let mut current = state.0.lock().map_err(err)?;
        let active = current.as_mut().ok_or("No open project.")?;
        if !active
            .resume
            .as_ref()
            .is_some_and(|r| Arc::ptr_eq(r, &proof))
        {
            return Err("The session changed.".into());
        }
        active.key = Some(Arc::new(key));
        active.resume = None;
    }
    for (label, child) in window.webview_windows() {
        if label.starts_with("compare-") {
            let _ = child.show();
        }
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
    // Clear freed SQLite content on future writes. Undo and backups are
    // deliberate separate copies. Existing free pages need a fresh file.
    db.execute_batch(
        "PRAGMA trusted_schema=OFF; PRAGMA cell_size_check=ON; PRAGMA secure_delete=ON;",
    )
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
#[cfg(test)]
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
    stage(Path::new(path), |tmp| initialize_plain(tmp.path(), data))?;
    Ok(1)
}
fn initialize_plain(file: &Path, data: &str) -> Result<(), String> {
    let mut db = connect(file.to_str().ok_or("Unsupported file name")?)?;
    let tx = db.transaction().map_err(err)?;
    tx.execute_batch("PRAGMA user_version=1; CREATE TABLE ote(id INTEGER PRIMARY KEY CHECK(id=1), revision INTEGER NOT NULL, data TEXT NOT NULL, previous TEXT)").map_err(err)?;
    tx.execute("INSERT INTO ote VALUES(1,1,?,NULL)", [data])
        .map_err(err)?;
    tx.commit().map_err(err)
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
fn valid_memos(raw: &Value) -> bool {
    let mut ids = std::collections::HashSet::new();
    raw.as_array().is_some_and(|memos| {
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
    })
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

    if value.get("memos").is_some_and(|raw| !valid_memos(raw)) || !coding::valid_metadata(value) {
        return false;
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
fn activate(
    app: &tauri::AppHandle,
    state: &Session,
    path: &str,
    rev: i64,
    data: Value,
    previous: Option<Value>,
    key: Option<Arc<vault::Key>>,
) -> Result<Value, String> {
    let encrypted = key.is_some();
    let legacy = key.as_ref().is_some_and(|k| k.legacy());
    let root = safety::root(app);
    let notice = {
        let mut current = state.0.lock().map_err(err)?;
        if let Some(active) = current.as_ref() {
            active.unlocked()?;
        }
        let mut next = Active::new(path, rev, key);
        let notice = match &root {
            Ok(dir) => next.open_notices(dir, current.as_ref()),
            Err(_) => Some("Ote couldn't check other open windows or local file history.".into()),
        };
        *current = Some(next);
        notice
    };
    *state.1.lock().map_err(err)? = None;
    let warning = root.and_then(|dir| safety::remember(&dir, path)).err();
    Ok(
        json!({"path":path,"data":data,"previous":previous,"encrypted":encrypted,"legacy":legacy,"notice":notice,"warning":warning}),
    )
}
fn load_project(
    app: &tauri::AppHandle,
    state: &Session,
    path: &str,
    restore: bool,
) -> Result<Value, String> {
    if vault::protected(path)? {
        *state.1.lock().map_err(err)? = Some((path.into(), restore));
        return Ok(json!({"locked":true,"restore":restore}));
    }
    let (rev, body, previous) = read(path)?;
    let data: Value = serde_json::from_str(&body).map_err(err)?;
    if !valid(&data) {
        return Err("Invalid project".into());
    }
    if restore {
        return Ok(data);
    }
    let previous = previous
        .and_then(|s| serde_json::from_str::<Value>(&s).ok())
        .filter(valid);
    activate(app, state, path, rev, data, previous, None)
}
async fn choose_path(save: bool) -> Result<Option<PathBuf>, String> {
    let dialog = AsyncFileDialog::new().add_filter("Ote project", &["ote"]);
    let file = if save {
        dialog.set_file_name("Untitled.ote").save_file().await
    } else {
        dialog.pick_file().await
    };
    let Some(file) = file else { return Ok(None) };
    destination(file.path().to_owned(), "ote").await
}
#[tauri::command]
async fn unlock(
    window: tauri::WebviewWindow,
    app: tauri::AppHandle,
    state: tauri::State<'_, Session>,
    password: String,
) -> Result<Value, String> {
    require_main(&window)?;
    let password = zeroize::Zeroizing::new(password);
    let (path, restore) = state
        .1
        .lock()
        .map_err(err)?
        .clone()
        .ok_or("Select a project first.")?;
    let source = path.clone();
    let (key, rev, data, previous) =
        tauri::async_runtime::spawn_blocking(move || vault::unlock(&source, &password))
            .await
            .map_err(err)??;
    if restore {
        let Some(target) = choose_path(true).await? else {
            return Ok(Value::Null);
        };
        let target = target.to_str().ok_or("Unsupported file name")?;
        state.unlocked()?;
        return copies::open_new(&app, &state, target, data, Some(key.fresh_file()?), None);
    }
    activate(
        &app,
        &state,
        &path,
        rev,
        data,
        previous,
        Some(Arc::new(key)),
    )
}
#[tauri::command]
async fn project(
    window: tauri::WebviewWindow,
    app: tauri::AppHandle,
    state: tauri::State<'_, Session>,
    data: Option<String>,
    password: Option<String>,
    encrypted_copy: Option<bool>,
    copy_from: Option<String>,
) -> Result<Value, String> {
    require_main(&window)?;
    let key = if let Some(password) = password.map(zeroize::Zeroizing::new) {
        Some(
            tauri::async_runtime::spawn_blocking(move || vault::Key::new(&password))
                .await
                .map_err(err)??,
        )
    } else {
        None
    };
    let Some(path) = choose_path(data.is_some()).await? else {
        return Ok(Value::Null);
    };
    let path = path.to_str().ok_or("Unsupported file name")?;
    // Only an explicit copy may proceed directly after a failed backup.
    // New projects and imports also supply data, so data alone is ambiguous.
    let missed = if copy_from.is_some() && data.is_some() {
        check_columns(&app)?;
        state.finish(&app).err()
    } else {
        if !state.confirm_switch(&app).await? {
            return Ok(Value::Null);
        }
        None
    };
    let Some(body) = data else {
        return load_project(&app, &state, path, false);
    };
    let value: Value = serde_json::from_str(&body).map_err(err)?;
    if !valid(&value) {
        return Err("Invalid project".into());
    }
    let key = if let Some(source) = copy_from {
        let current = state.0.lock().map_err(err)?;
        let active = current.as_ref().ok_or("Open a project first.")?;
        active.unlocked()?;
        if active.path != source {
            return Err("The active project changed.".into());
        }
        if missed.is_some() && source == path {
            return Err("Choose a different filename for the recovery copy.".into());
        }
        match key {
            Some(key) => Some(key),
            None => active.copy_key()?,
        }
    } else {
        if encrypted_copy == Some(true) {
            return Err("Missing encrypted source.".into());
        }
        key
    };
    if encrypted_copy == Some(true) && key.is_none() {
        return Err("Open an encrypted project first.".into());
    }
    if key.is_some() || missed.is_some() || !Path::new(path).try_exists().map_err(err)? {
        return copies::open_new(&app, &state, path, value, key, missed);
    }
    let mut expected = 0;
    if std::fs::metadata(path).is_ok_and(|m| m.len() > 0) {
        if vault::protected(path)? {
            return Err("Choose a new file name. This file is encrypted.".into());
        }
        let (rev, old, _) = read(path)?;
        expected = rev;
        if state
            .0
            .lock()
            .map_err(err)?
            .as_ref()
            .is_some_and(|active| active.path == path && active.rev != rev)
        {
            return Err("Project changed elsewhere. Save under a different name.".into());
        }
        safety::snapshot(&safety::root(&app)?, path, &old, true, None)
            .map_err(|e| format!("Cannot back up before replacement: {e}"))?;
    }
    let revision = write_project(path, &body, Some(expected))?;
    activate(&app, &state, path, revision, value, None, None)
}
#[tauri::command]
async fn save(
    window: tauri::WebviewWindow,
    app: tauri::AppHandle,
    state: tauri::State<'_, Session>,
    path: String,
    data: String,
) -> Result<Value, String> {
    require_main(&window)?;
    let (reason, rev, protected) = {
        let mut current = state.0.lock().map_err(err)?;
        let active = current.as_mut().ok_or("Open a project first")?;
        active.unlocked()?;
        if active.path != path {
            return Err("Reopen the original file.".into());
        }
        match safety::root(&app).and_then(|root| active.save(&root, &data)) {
            Ok(warning) => return Ok(json!(warning)),
            Err(reason) => (reason, active.rev, active.key.is_some()),
        }
    };
    copies::rescue(&app, &state, &path, rev, protected, &data, reason).await
}
#[tauri::command]
async fn close_project(
    window: tauri::WebviewWindow,
    state: tauri::State<'_, Session>,
) -> Result<bool, String> {
    require_main(&window)?;
    if !state.confirm_switch(window.app_handle()).await? {
        return Ok(false);
    }
    for (label, child) in window.webview_windows() {
        if label.starts_with("compare-") {
            child.destroy().map_err(err)?;
        }
    }
    *state.0.lock().map_err(err)? = None;
    *state.1.lock().map_err(err)? = None;
    Ok(true)
}
async fn confirm_export(state: &Session) -> Result<bool, String> {
    state.unlocked()?;
    let encrypted = state
        .0
        .lock()
        .map_err(err)?
        .as_ref()
        .is_some_and(|s| s.key.is_some());
    if !encrypted {
        return Ok(true);
    }
    Ok(rfd::AsyncMessageDialog::new()
 .set_title("Continue without encryption?")
 .set_description("Exports and printouts do not inherit your project passphrase. Anyone with access to the output can read it.")
 .set_buttons(rfd::MessageButtons::OkCancel).show().await==rfd::MessageDialogResult::Ok)
}
#[tauri::command]
async fn export_report(
    state: tauri::State<'_, Session>,
    format: String,
    data: Vec<u8>,
) -> Result<bool, String> {
    if !confirm_export(&state).await? {
        return Ok(false);
    }

    match format.as_str() {
        "qdc" | "xlsx" | "docx" | "zip" | "txt" | "md" | "csv" => {
            save_export(&format, "Ote export", data).await
        }
        _ => Err("Unknown export format.".into()),
    }
}
#[tauri::command]
async fn export_csv(state: tauri::State<'_, Session>, data: String) -> Result<bool, String> {
    if !confirm_export(&state).await? {
        return Ok(false);
    }

    save_export("csv", "Ote analysis", data.into_bytes()).await
}
#[tauri::command]
async fn print_document(
    state: tauri::State<'_, Session>,
    window: tauri::WebviewWindow,
) -> Result<(), String> {
    if !confirm_export(&state).await? {
        return Ok(());
    }
    window.print().map_err(err)
}
#[tauri::command]
async fn export_figure(
    state: tauri::State<'_, Session>,
    format: String,
    data: Vec<u8>,
) -> Result<bool, String> {
    if !confirm_export(&state).await? {
        return Ok(false);
    }

    match format.as_str() {
        "svg" | "png" => save_export(&format, "Ote figure", data).await,
        _ => Err("Unknown figure format.".into()),
    }
}
#[tauri::command]
async fn export_quotations(
    state: tauri::State<'_, Session>,
    format: String,
    data: Vec<u8>,
) -> Result<bool, String> {
    if !confirm_export(&state).await? {
        return Ok(false);
    }

    match format.as_str() {
        "docx" | "xlsx" => save_export(&format, "Ote quotations", data).await,
        _ => Err("Unknown export format.".into()),
    }
}
#[tauri::command]
async fn export_qdpx(state: tauri::State<'_, Session>, data: Vec<u8>) -> Result<bool, String> {
    if !confirm_export(&state).await? {
        return Ok(false);
    }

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
    require_main(&window)?;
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
            .browser_accelerator_keys(false)
            .general_autofill_enabled(false)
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
    window.state::<Session>().unlocked()?;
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
        // The column editor already checked pending requests and drafts.
        "close" => window.destroy().map_err(err),
        "source" => window
            .get_webview_window("main")
            .ok_or("Project closed")?
            .set_focus()
            .map_err(err),
        _ => Err("Unknown action".into()),
    }
}
#[derive(Default)]
struct CloseGuard(Mutex<Option<Channel<()>>>, Mutex<HashSet<String>>);
impl CloseGuard {
    fn request(&self) -> bool {
        let Ok(guard) = self.0.lock() else {
            return true;
        };
        if let Some(sink) = guard.as_ref() {
            // A temporarily unresponsive renderer must not authorise a close.
            let _ = sink.send(());
            return true;
        }
        false
    }
}
#[tauri::command]
fn draft_state(
    window: tauri::WebviewWindow,
    guard: tauri::State<CloseGuard>,
    dirty: bool,
) -> Result<(), String> {
    let mut drafts = guard.1.lock().map_err(err)?;
    if dirty {
        drafts.insert(window.label().to_owned());
    } else {
        drafts.remove(window.label());
    }
    Ok(())
}
fn check_columns(app: &tauri::AppHandle) -> Result<(), String> {
    let guard = app.state::<CloseGuard>();
    let labels = guard.1.lock().map_err(err)?.clone();
    for label in labels {
        if !label.starts_with("compare-") {
            continue;
        }
        if let Some(window) = app.get_webview_window(&label) {
            let _ = window.unminimize();
            let _ = window.set_focus();
            return Err(
                "Finish or cancel the changes in the detached Compare window first.".into(),
            );
        }
    }
    Ok(())
}
fn request_column_close(window: &tauri::Window) -> bool {
    let drafts = window.state::<CloseGuard>();
    if drafts
        .1
        .lock()
        .is_ok_and(|set| !set.contains(window.label()))
    {
        return false;
    }
    let bridges = window.state::<Bridges>();
    if let Ok(map) = bridges.0.lock() {
        if let Some(child) = map.get(window.label()).and_then(|b| b.child.as_ref()) {
            let _ = child.send(json!({"type":"requestClose"}));
        }
    }
    true
}
#[tauri::command]
fn watch_close(
    window: tauri::WebviewWindow,
    guard: tauri::State<CloseGuard>,
    sink: Channel<()>,
) -> Result<(), String> {
    require_main(&window)?;
    *guard.0.lock().map_err(err)? = Some(sink);
    Ok(())
}
#[tauri::command]
async fn quit_app(
    window: tauri::WebviewWindow,
    state: tauri::State<'_, Session>,
) -> Result<(), String> {
    if window.label() != "main" {
        return Err("Use the main window.".into());
    }
    if state.unlocked().is_err() {
        let answer = rfd::AsyncMessageDialog::new()
            .set_title("Quit locked project?")
            .set_description("Unsaved drafts will be lost and no final backup will be made. Choose No to unlock and save first.")
            .set_buttons(rfd::MessageButtons::YesNo).show().await;
        if answer == rfd::MessageDialogResult::Yes && state.unlocked().is_err() {
            window.app_handle().exit(0);
        }
        return Ok(());
    }
    check_columns(window.app_handle())?;
    if let Err(message) = state.finish(window.app_handle()) {
        let result = rfd::AsyncMessageDialog::new()
            .set_title("Quit without a final backup?")
            .set_description(message)
            .set_buttons(rfd::MessageButtons::YesNo)
            .show()
            .await;
        if result != rfd::MessageDialogResult::Yes {
            return Ok(());
        }
    }
    check_columns(window.app_handle())?;
    window.app_handle().exit(0);
    Ok(())
}
fn main() {
    let builder = tauri::Builder::default();
    #[cfg(any(target_os = "macos", windows))]
    let builder = builder.setup(|app| termination::install(app.handle()));
    // The predefined macOS Quit item terminates AppKit directly. Route Cmd-Q
    // through the same close request as the red window button instead.
    #[cfg(target_os = "macos")]
    let builder = builder
        .menu(|app| {
            use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
            let menu = Menu::default(app)?;
            let items = menu.items()?;
            let application = items[0].as_submenu_unchecked();
            // Keep About and the standard Edit menu. The default application
            // submenu also offers Services, which can pass selections to other apps.
            for item in application.items()?.into_iter().skip(1) {
                application.remove(&item)?;
            }
            application.append_items(&[
                &PredefinedMenuItem::separator(app)?,
                &PredefinedMenuItem::hide(app, None)?,
                &PredefinedMenuItem::hide_others(app, None)?,
                &PredefinedMenuItem::separator(app)?,
            ])?;
            application.append(&MenuItem::with_id(
                app,
                "ote-quit",
                "Quit Ote",
                true,
                Some("CmdOrCtrl+Q"),
            )?)?;
            Ok(menu)
        })
        .on_menu_event(|app, event| {
            if event.id().as_ref() == "ote-quit" {
                if let Some(main) = app.get_webview_window("main") {
                    let _ = main.close();
                }
            }
        });
    builder
        .manage(CloseGuard::default())
        .manage(Session::default())
        .manage(coding::Pending::default())
        .manage(Bridges::default())
        .on_window_event(|win, event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                if (win.label() == "main" && win.state::<CloseGuard>().request())
                    || (win.label().starts_with("compare-") && request_column_close(win))
                {
                    api.prevent_close();
                }
            }
            if matches!(event, tauri::WindowEvent::Destroyed) {
                if let Ok(mut drafts) = win.state::<CloseGuard>().1.lock() {
                    drafts.remove(win.label());
                }
            }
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
            coding::share_coding,
            coding::import_coding,
            unlock,
            close_project,
            lock_project,
            resume_project,
            watch_close,
            draft_state,
            quit_app,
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
        .build(tauri::generate_context!())
        .expect("Ote startup failed")
        .run(|app, event| {
            // Explicit Quit can exit without a window destruction callback.
            if matches!(event, tauri::RunEvent::Exit) {
                if let Ok(mut active) = app.state::<Session>().0.lock() {
                    active.take();
                }
            }
            if let tauri::RunEvent::ExitRequested {
                code: None, api, ..
            } = event
            {
                if app.get_webview_window("main").is_some() && app.state::<CloseGuard>().request() {
                    api.prevent_exit();
                }
            }
        });
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn locked_session_cannot_save_or_backup() {
        let tmp = tempfile::tempdir().unwrap();
        let file = tmp.path().join("protected.ote");
        let path = file.to_str().unwrap();
        let key = vault::Key::new("ocean mango plum winter sample").unwrap();
        let body = r#"{"docs":[],"codes":["Fiction"]}"#;
        vault::create(path, &key, body).unwrap();
        let mut active = Active::new(path, 1, Some(Arc::new(key)));
        active.lock().unwrap();
        assert!(active.key.is_none());
        assert!(active.save(tmp.path(), body).is_err());
        assert!(active.backup(tmp.path()).is_err());
        assert!(active.finish(tmp.path()).is_err());
        assert_eq!(active.rev, 1);
        assert!(vault::protected(path).unwrap());
    }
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
