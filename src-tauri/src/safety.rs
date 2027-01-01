use super::*;
use std::collections::{BTreeSet, HashSet};

fn catalog(root: &Path) -> Result<Connection, String> {
    std::fs::create_dir_all(root).map_err(err)?;
    let db = Connection::open(root.join("recovery.sqlite")).map_err(err)?;
    db.execute_batch("CREATE TABLE IF NOT EXISTS recent(path TEXT UNIQUE);
 CREATE TABLE IF NOT EXISTS snapshots(path TEXT,file TEXT UNIQUE,created INTEGER DEFAULT(unixepoch()));
 CREATE TABLE IF NOT EXISTS backup_folders(folder TEXT PRIMARY KEY);
 CREATE TABLE IF NOT EXISTS known_files(path TEXT PRIMARY KEY,identity BLOB NOT NULL);
 CREATE TABLE IF NOT EXISTS revisions(identity BLOB PRIMARY KEY,highest INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS settings(id INTEGER PRIMARY KEY,folder TEXT);").map_err(err)?;
    Ok(db)
}
fn folder(db: &Connection, root: &Path) -> Result<PathBuf, String> {
    db.query_row(
        "SELECT COALESCE((SELECT folder FROM settings WHERE id=1),?1)",
        [root.join("Backups").to_str().ok_or("Unsupported folder")?],
        |r| r.get::<_, String>(0),
    )
    .map(PathBuf::from)
    .map_err(err)
}
pub(super) fn root(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    app.path().app_local_data_dir().map_err(err)
}
pub(super) fn remember(root: &Path, path: &str) -> Result<(), String> {
    catalog(root)?
        .execute("INSERT OR REPLACE INTO recent VALUES(?)", [path])
        .map_err(err)?;
    Ok(())
}
// Local history is advisory. It never replaces authenticated file contents.
pub(super) fn observe(
    root: &Path,
    path: &str,
    id: &[u8; 16],
    revision: i64,
) -> Result<Option<String>, String> {
    let mut db = catalog(root)?;
    let tx = db
        .transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)
        .map_err(err)?;
    let changed: bool = tx
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM known_files WHERE path=? AND identity<>?)",
            params![path, id.as_slice()],
            |r| r.get(0),
        )
        .map_err(err)?;
    let older: bool = tx
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM revisions WHERE identity=? AND highest>?)",
            params![id.as_slice(), revision],
            |r| r.get(0),
        )
        .map_err(err)?;
    tx.execute(
        "INSERT INTO known_files(path,identity) VALUES(?,?)
         ON CONFLICT(path) DO UPDATE SET identity=excluded.identity WHERE identity<>excluded.identity",
        params![path, id.as_slice()],
    )
    .map_err(err)?;
    tx.execute("INSERT INTO revisions VALUES(?,?) ON CONFLICT(identity) DO UPDATE SET highest=max(highest,excluded.highest)",params![id.as_slice(),revision]).map_err(err)?;
    tx.commit().map_err(err)?;
    let mut notices = Vec::new();
    if changed {
        notices.push("Different encrypted file at a known path. Verify the source before editing.");
    }
    if older {
        notices.push(
            "An older revision of this project was opened. Check your backups before editing.",
        );
    }
    Ok((!notices.is_empty()).then(|| notices.join(" ")))
}
pub(super) fn snapshot(
    root: &Path,
    path: &str,
    data: &str,
    force: bool,
    key: Option<&vault::Key>,
) -> Result<(), String> {
    let db = catalog(root)?;
    if !force
        && db
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM snapshots WHERE path=? AND created>unixepoch()-300)",
                [path],
                |r| r.get::<_, bool>(0),
            )
            .map_err(err)?
    {
        return Ok(());
    }
    let dir = folder(&db, root)?;
    std::fs::create_dir_all(&dir).map_err(err)?;
    let file = tempfile::Builder::new()
        .prefix("Ote-")
        .suffix(".ote")
        .tempfile_in(dir)
        .map_err(err)?;
    let name = file
        .path()
        .to_str()
        .ok_or("Unsupported backup folder")?
        .to_owned();
    if let Some(k) = key {
        vault::create_at(file.path(), &k.fresh_file()?, data)?;
    } else {
        // Initialise the unique temporary file directly. Replacing the open
        // destination with a second temporary file fails on Windows.
        if !valid(&serde_json::from_str(data).map_err(err)?) {
            return Err("Invalid backup data".into());
        }
        initialize_plain(file.path(), data)?;
    }
    file.as_file().sync_all().map_err(err)?;
    // Keep ownership until registration succeeds. A normal catalogue failure
    // drops the temporary file. An abrupt exit is covered by the scan below.
    db.execute(
        "INSERT INTO snapshots(path,file) VALUES(?,?)",
        params![path, name],
    )
    .map_err(err)?;
    file.keep().map_err(err)?;
    Ok(())
}
fn backup_name(path: &Path) -> bool {
    path.file_name()
        .and_then(|n| n.to_str())
        .and_then(|n| n.strip_prefix("Ote-"))
        .and_then(|n| n.strip_suffix(".ote"))
        .is_some_and(|id| id.len() == 6 && id.bytes().all(|c| c.is_ascii_alphanumeric()))
}
fn backup_candidate(path: &Path) -> bool {
    let Some(name) = path.file_name().and_then(|n| n.to_str()) else {
        return false;
    };
    backup_name(path)
        || ["-journal", "-wal", "-shm"].iter().any(|suffix| {
            name.strip_suffix(suffix)
                .is_some_and(|s| backup_name(Path::new(s)))
        })
}

fn choose_folder(db: &mut Connection, root: &Path, next: &Path) -> Result<(), String> {
    let tx = db.transaction().map_err(err)?;
    let old = folder(&tx, root)?;
    // A folder may have only an interrupted backup and no snapshots row.
    for path in [old.as_path(), next] {
        tx.execute(
            "INSERT OR IGNORE INTO backup_folders VALUES(?)",
            [path.to_str().ok_or("Unsupported folder")?],
        )
        .map_err(err)?;
    }
    tx.execute(
        "INSERT OR REPLACE INTO settings VALUES(1,?)",
        [next.to_str().ok_or("Unsupported folder")?],
    )
    .map_err(err)?;
    tx.commit().map_err(err)
}

// An interrupted write may leave a file with no trustworthy source or owner.
// Inventory candidates separately. Never enrol them for restore or deletion.
fn unlisted(
    db: &Connection,
    root: &Path,
    copies: &[Value],
) -> Result<(Vec<Value>, Vec<PathBuf>), String> {
    let default = root.join("Backups");
    let mut dirs = BTreeSet::from([default.clone(), folder(db, root)?]);
    let mut stmt = db
        .prepare("SELECT folder FROM backup_folders")
        .map_err(err)?;
    for dir in stmt.query_map([], |r| r.get::<_, String>(0)).map_err(err)? {
        dirs.insert(PathBuf::from(dir.map_err(err)?));
    }
    let known: HashSet<_> = copies
        .iter()
        .filter_map(|row| row["file"].as_str().map(Path::new))
        .collect();
    dirs.extend(known.iter().filter_map(|p| p.parent().map(Path::to_owned)));
    let mut found = Vec::new();
    let mut skipped = BTreeSet::new();
    for dir in dirs {
        if !dir.is_absolute() || dir.is_symlink() {
            skipped.insert(dir);
            continue;
        }
        let files = match std::fs::read_dir(&dir) {
            Ok(files) => files,
            Err(e)
                if dir == default
                    && e.kind() == std::io::ErrorKind::NotFound
                    && !known.iter().any(|file| file.parent() == Some(&dir)) =>
            {
                continue
            }
            Err(_) => {
                skipped.insert(dir);
                continue;
            }
        };
        for item in files {
            let Ok(item) = item else {
                skipped.insert(dir.clone());
                continue;
            };
            let path = item.path();
            if known.contains(path.as_path()) || !backup_candidate(&path) {
                continue;
            }
            match item.file_type() {
                Ok(t) if t.is_file() => {
                    let encrypted = path.to_str().and_then(backup_info).map(|info| info.0);
                    found.push(json!({"file": path, "encrypted": encrypted}));
                }
                Ok(_) => (),
                Err(_) => {
                    skipped.insert(dir.clone());
                }
            }
        }
    }
    Ok((found, skipped.into_iter().collect()))
}
// Only interact with the catalogued files generated by snapshot(). Never
// accept a deletion path from the renderer, follow links or remove a project.
fn backup_info(file: &str) -> Option<(bool, String)> {
    use std::io::Read;
    let path = Path::new(file);
    if !path.is_absolute() || !backup_name(path) {
        return None;
    }
    let metadata = path.symlink_metadata().ok()?;
    if !metadata.is_file() {
        return None;
    }
    let mut header = [0u8; 64];
    std::fs::File::open(path)
        .ok()?
        .read_exact(&mut header)
        .ok()?;
    if &header[..16] != b"SQLite format 3\0" {
        return None;
    }
    let protected = match u32::from_be_bytes(header[60..64].try_into().ok()?) {
        1 => false,
        2 | 3 => true,
        _ => return None,
    };
    let stamp = metadata
        .modified()
        .ok()?
        .duration_since(std::time::UNIX_EPOCH)
        .ok()?
        .as_nanos();
    Some((protected, format!("{}-{}", metadata.len(), stamp)))
}
fn remove_copies(
    db: &mut Connection,
    requested: &[Value],
    active: Option<&str>,
) -> Result<(), String> {
    if requested.is_empty() {
        return Err("Select a backup first.".into());
    }
    let tx = db
        .transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)
        .map_err(err)?;
    let mut files = Vec::new();
    for entry in requested {
        let id = entry["id"].as_i64().ok_or("Missing backup ID")?;
        let (source, file): (String, String) = tx
            .query_row("SELECT path,file FROM snapshots WHERE rowid=?", [id], |r| {
                Ok((r.get(0)?, r.get(1)?))
            })
            .map_err(err)?;
        let known:bool=tx.query_row("SELECT EXISTS(SELECT 1 FROM recent WHERE path=?1 UNION ALL SELECT 1 FROM snapshots WHERE path=?1)",[&file],|r|r.get(0)).map_err(err)?;
        if known
            || active == Some(file.as_str())
            || entry["file"] != file
            || entry["path"] != source
        {
            return Err(
                "Selection changed or a backup is in use as a project. No files removed.".into(),
            );
        }
        let (encrypted, stamp) = backup_info(&file).ok_or("Backup is missing or unavailable.")?;
        if entry["stamp"] != stamp || entry["encrypted"] != encrypted {
            return Err("Backup changed. Review the list again.".into());
        }
        let connection = connect(&file)?;
        let table = if encrypted { "vault" } else { "ote" };
        let valid: bool = connection
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM sqlite_schema WHERE type='table' AND name=?)",
                [table],
                |r| r.get(0),
            )
            .map_err(err)?;
        if !valid {
            return Err("Unrecognised backup.".into());
        }
        // The last row in an older catalogue may be the only remaining way
        // to find other, unfinished backups in this directory.
        if let Some(parent) = Path::new(&file).parent().and_then(Path::to_str) {
            tx.execute("INSERT OR IGNORE INTO backup_folders VALUES(?)", [parent])
                .map_err(err)?;
        }
        files.push((id, file, stamp));
    }
    let mut result = Ok(());
    for (id, file, stamp) in files {
        if backup_info(&file).is_none_or(|(_, s)| s != stamp) {
            result = Err("Backup changed. Check remaining copies.".into());
            break;
        }
        if let Err(e) = std::fs::remove_file(&file) {
            result = Err(format!("Could not delete {file}. {e}"));
            break;
        }
        tx.execute(
            "DELETE FROM snapshots WHERE rowid=? AND file=?",
            params![id, file],
        )
        .map_err(err)?;
    }
    tx.commit().map_err(err)?;
    result
}
#[tauri::command]
pub async fn recovery(
    window: tauri::WebviewWindow,
    app: tauri::AppHandle,
    state: tauri::State<'_, Session>,
    action: String,
    id: Option<i64>,
    selection: Option<Vec<Value>>,
) -> Result<Value, String> {
    require_main(&window)?;
    let root = root(&app)?;
    let selected = if action == "folder" {
        AsyncFileDialog::new().pick_folder().await
    } else {
        None
    };
    let mut db = catalog(&root)?;
    if action == "delete" {
        let current = state.0.lock().map_err(err)?;
        if let Some(active) = current.as_ref() {
            active.unlocked()?;
        }
        remove_copies(
            &mut db,
            selection.as_deref().unwrap_or_default(),
            current.as_ref().map(|a| a.path.as_str()),
        )?;
    }
    if let Some(dir) = selected {
        choose_folder(&mut db, &root, dir.path())?;
    }

    if action == "recent" || action == "restore" {
        let backup = action == "restore";
        let path: String = db
            .query_row(
                if backup {
                    "SELECT file FROM snapshots WHERE rowid=?"
                } else {
                    "SELECT path FROM recent WHERE rowid=?"
                },
                [id],
                |r| r.get(0),
            )
            .map_err(err)?;
        if !state.confirm_switch(&app).await? {
            return Ok(Value::Null);
        }
        let opened = load_project(&app, &state, &path, backup)?;
        if backup && opened.get("docs").is_some() {
            let Some(target) = choose_path(true).await? else {
                return Ok(Value::Null);
            };
            let target = target.to_str().ok_or("Unsupported file name")?;
            return copies::open_new(&app, &state, target, opened, None, None);
        }
        return Ok(opened);
    }
    if action == "backup" {
        let current = state.0.lock().map_err(err)?;
        current
            .as_ref()
            .ok_or("Open a project first")?
            .backup(&root)?;
    }
    let list = |sql: &str| -> Result<Vec<Value>, String> {
        let mut stmt = db.prepare(sql).map_err(err)?;
        let rows=stmt.query_map([],|r|Ok(json!({"id":r.get::<_,i64>(0)?,"path":r.get::<_,String>(1)?,"created":r.get::<_,i64>(2)?,"file":r.get::<_,String>(3)?}))).map_err(err)?;
        let mut entries: Vec<Value> = rows.collect::<Result<_, _>>().map_err(err)?;
        for entry in &mut entries {
            if let Some((encrypted, stamp)) =
                backup_info(entry["file"].as_str().unwrap_or_default())
            {
                entry["encrypted"] = json!(encrypted);
                entry["stamp"] = json!(stamp);
            }
        }
        Ok(entries)
    };
    let copies = list("SELECT rowid,path,created,file FROM snapshots ORDER BY rowid DESC")?;
    let (found, skipped) = unlisted(&db, &root, &copies)?;
    Ok(json!({
        "folder":folder(&db,&root)?,
        "recent":list("SELECT rowid,path,0,'' FROM recent ORDER BY rowid DESC LIMIT 10")?,
        "copies":copies, "unlisted":found, "unavailable":skipped
    }))
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn failed_registration_discards_temporary_backup() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        let db = catalog(root).unwrap();
        db.execute_batch("CREATE TRIGGER fail BEFORE INSERT ON snapshots BEGIN SELECT RAISE(FAIL, 'catalogue write failure'); END;").unwrap();
        let data = r#"{"docs":[],"codes":["fictional text"]}"#;
        let key = vault::Key::new("fictional ocean harbour archival river").unwrap();
        for protection in [None, Some(&key)] {
            assert!(snapshot(root, "study", data, true, protection).is_err());
            assert_eq!(std::fs::read_dir(root.join("Backups")).unwrap().count(), 0);
        }
    }

    #[test]
    fn interrupted_backups_are_visible_but_never_owned_by_filename() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        let mut db = catalog(root).unwrap();
        let data = r#"{"docs":[],"codes":["fictional marker"]}"#;
        let old = root.join("first");
        let new = root.join("current");
        choose_folder(&mut db, root, &old).unwrap();
        snapshot(root, "study", data, true, None).unwrap();
        // Simulate exit between the file write and catalogue registration.
        db.execute("DELETE FROM snapshots", []).unwrap();
        choose_folder(&mut db, root, &new).unwrap();
        let key = vault::Key::new("friendly autumn winter mountain story").unwrap();
        snapshot(root, "study", data, true, Some(&key)).unwrap();
        db.execute("DELETE FROM snapshots", []).unwrap();
        snapshot(root, "study", data, true, None).unwrap();
        let file: String = db
            .query_row("SELECT file FROM snapshots", [], |r| r.get(0))
            .unwrap();
        let entries = [json!({"file":file})];
        let default = root.join("Backups");
        std::fs::create_dir_all(&default).unwrap();
        std::fs::write(default.join("Ote-abc123.ote"), b"unfinished").unwrap();
        std::fs::write(default.join("Ote-abc123.ote-journal"), b"journal").unwrap();
        std::fs::write(default.join("other.ote"), b"unrelated").unwrap();
        #[cfg(unix)]
        std::os::unix::fs::symlink(&file, default.join("Ote-xyz123.ote")).unwrap();
        let (found, skipped) = unlisted(&db, root, &entries).unwrap();
        assert!(skipped.is_empty());
        assert_eq!(found.len(), 4);
        assert!(found.iter().any(|e| e["encrypted"] == false));
        assert!(found.iter().any(|e| e["encrypted"] == true));
        assert!(found.iter().any(|e| e["encrypted"].is_null()));
        for item in &found {
            assert_ne!(item["file"], file);
            assert!(remove_copies(&mut db, std::slice::from_ref(item), None).is_err());
            assert!(Path::new(item["file"].as_str().unwrap()).exists());
        }
        std::fs::rename(&old, root.join("offline")).unwrap();
        assert_eq!(unlisted(&db, root, &entries).unwrap().1, [old]);
    }
    #[test]
    fn path_changes_warn_once_and_keep_each_files_revision_history() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        assert_eq!(observe(root, "a", &[1; 16], 3).unwrap(), None);
        let changed = observe(root, "a", &[2; 16], 1).unwrap().unwrap();
        assert!(changed.contains("Different encrypted file"));
        assert!(!changed.contains("older revision"));
        for rev in 1..=5 {
            assert_eq!(observe(root, "a", &[2; 16], rev).unwrap(), None);
        }
        let both = observe(root, "a", &[1; 16], 2).unwrap().unwrap();
        assert!(both.contains("Different encrypted file"));
        assert!(both.contains("older revision"));
        let older = observe(root, "a", &[1; 16], 2).unwrap().unwrap();
        assert!(!older.contains("Different encrypted file"));
        assert!(older.contains("older revision"));
        assert_eq!(observe(root, "a", &[1; 16], 4).unwrap(), None);
        assert!(observe(root, "b", &[2; 16], 4)
            .unwrap()
            .unwrap()
            .contains("older revision"));
    }
    #[test]
    fn confirmed_removal() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        let source = root.join("source.ote");
        let path = source.to_str().unwrap();
        let data = r#"{"docs":[],"codes":[]}"#;
        create(path, data).unwrap();
        let mut db = catalog(root).unwrap();
        let mut entries = vec![];
        for id in 1..=3 {
            snapshot(root, path, data, true, None).unwrap();
            let file: String = db
                .query_row("SELECT file FROM snapshots WHERE rowid=?", [id], |r| {
                    r.get(0)
                })
                .unwrap();
            let (encrypted, stamp) = backup_info(&file).unwrap();
            assert!(!encrypted);
            entries
                .push(json!({"id":id,"path":path,"file":file,"encrypted":encrypted,"stamp":stamp}));
        }
        let mut changed = entries.clone();
        changed[1]["stamp"] = json!("stale");
        assert!(remove_copies(&mut db, &changed, None).is_err());
        assert!(remove_copies(&mut db, &entries, entries[0]["file"].as_str()).is_err());
        remove_copies(&mut db, &entries[..2], Some(path)).unwrap();
        assert_eq!(read(path).unwrap().1, data);
        assert_eq!(read(entries[2]["file"].as_str().unwrap()).unwrap().1, data);
        assert_eq!(
            db.query_row("SELECT count(*) FROM snapshots", [], |r| r.get::<_, i64>(0))
                .unwrap(),
            1
        );
    }
    #[test]
    fn independent_snapshots() {
        let tmp = tempfile::tempdir().unwrap();
        let root = tmp.path();
        let data = r#"{"docs":[],"codes":["🌱"]}"#;
        for force in [false, false, true] {
            snapshot(root, "missing.ote", data, force, None).unwrap();
        }
        let files = std::fs::read_dir(root.join("Backups"))
            .unwrap()
            .collect::<Vec<_>>();
        assert_eq!(files.len(), 2);
        for file in files {
            assert_eq!(
                read(file.unwrap().path().to_str().unwrap()).unwrap().1,
                data
            );
        }
        assert!(snapshot(root, "missing.ote", "{}", true, None).is_err());
    }
}

#[cfg(test)]
mod session_tests {
    use super::*;
    #[test]
    fn protected_replacement_edits_and_concurrent_open_notices() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        let file = root.join("Trial.ote");
        let path = file.to_str().unwrap();
        let pass = "trial backup phrase";
        let data = r#"{"docs":[],"codes":[]}"#;
        let key = Arc::new(vault::Key::new(pass).unwrap());
        vault::create(path, &key, data).unwrap();
        let mut original = Active::new(path, 1, Some(key));
        assert_eq!(original.open_notices(root, None), None);
        drop(original);
        std::fs::rename(&file, root.join("Original.ote")).unwrap();

        let next = Arc::new(vault::Key::new(pass).unwrap());
        vault::create(path, &next, data).unwrap();
        let mut replacement = Active::new(path, 1, Some(next));
        let notice = replacement.open_notices(root, None).unwrap();
        assert!(notice.contains("Different encrypted file"));
        assert!(!notice.contains("already open"));
        for i in 1..=4 {
            let edit = json!({"docs":[],"codes":[format!("Edit {i}")]});
            assert_eq!(replacement.save(root, &edit.to_string()).unwrap(), None);
        }
        replacement.finish(root).unwrap();
        replacement.lock().unwrap();
        let (key, rev, value, _) = vault::unlock(path, pass).unwrap();
        assert_eq!(rev, 5);
        assert_eq!(value["codes"][0], "Edit 4");
        let key = Arc::new(key);
        let mut second = Active::new(path, rev, Some(key.clone()));
        let notice = second.open_notices(root, None).unwrap();
        assert!(notice.contains("already open"));
        assert!(!notice.contains("Different encrypted file"));
        drop(replacement);
        let mut reopened = Active::new(path, rev, Some(key));
        assert_eq!(reopened.open_notices(root, Some(&second)), None);
    }

    #[test]
    fn unavailable_window_check_is_visible_and_does_not_disable_revision_checks() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        std::fs::write(root.join("Open"), "unavailable").unwrap();
        let file = root.join("Trial.ote");
        let path = file.to_str().unwrap();
        let initial = r#"{"docs":[],"codes":[]}"#;
        let other = r#"{"docs":[],"codes":["other"]}"#;
        create(path, initial).unwrap();
        let mut window = Active::new(path, 1, None);
        assert!(window
            .open_notices(root, None)
            .unwrap()
            .contains("couldn't check"));
        update(path, 1, other).unwrap();
        assert!(window.save(root, initial).is_err());
        assert_eq!(read(path).unwrap().1, other);
    }

    #[test]
    fn first_and_last_versions_survive_two_edits_and_reopening() {
        for encrypted in [false, true] {
            let dir = tempfile::tempdir().unwrap();
            let root = dir.path();
            let source = root.join("Study.ote");
            let path = source.to_str().unwrap();
            let start = r#"{"codes":[],"docs":[{"name":"Interview","text":"original wording","marks":[]}]}"#;
            let removed = r#"{"codes":[],"docs":[]}"#;
            let last = r#"{"codes":["final"],"docs":[]}"#;
            let pass = "trial backup phrase";
            let key = if encrypted {
                let key = Arc::new(vault::Key::new(pass).unwrap());
                vault::create(path, &key, start).unwrap();
                Some(key)
            } else {
                create(path, start).unwrap();
                None
            };
            let mut active = Active::new(path, 1, key);
            active.save(root, removed).unwrap();
            active.save(root, last).unwrap();
            active.finish(root).unwrap();
            active.finish(root).unwrap();
            let mut copies = Vec::new();
            for entry in std::fs::read_dir(root.join("Backups")).unwrap() {
                let file = entry.unwrap().path();
                let copy = file.to_str().unwrap();
                assert_eq!(vault::protected(copy).unwrap(), encrypted);
                copies.push(if encrypted {
                    vault::unlock(copy, pass).unwrap().2
                } else {
                    serde_json::from_str(&read(copy).unwrap().1).unwrap()
                });
            }
            assert_eq!(copies.len(), 2);
            for expected in [start, last] {
                assert!(copies.contains(&serde_json::from_str(expected).unwrap()))
            }
            let mut reopened = Active::new(path, 3, active.key);
            reopened.save(root, removed).unwrap();
            assert_eq!(std::fs::read_dir(root.join("Backups")).unwrap().count(), 3);
        }
    }
    #[test]
    fn failed_initial_backup_keeps_project_unchanged() {
        let dir = tempfile::tempdir().unwrap();
        let src = dir.path().join("file.ote");
        let path = src.to_str().unwrap();
        let before = r#"{"docs":[],"codes":["first"]}"#;
        create(path, before).unwrap();
        let mut active = Active::new(path, 1, None);
        assert!(active.save(&src, r#"{"docs":[],"codes":[]}"#).is_err());
        assert_eq!(read(path).unwrap().1, before);
        assert!(active.first_change);
    }
}
