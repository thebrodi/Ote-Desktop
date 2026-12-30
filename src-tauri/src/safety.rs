use super::*;

fn catalog(root: &Path) -> Result<Connection, String> {
    std::fs::create_dir_all(root).map_err(err)?;
    let db = Connection::open(root.join("recovery.sqlite")).map_err(err)?;
    db.execute_batch("CREATE TABLE IF NOT EXISTS recent(path TEXT UNIQUE);
 CREATE TABLE IF NOT EXISTS snapshots(path TEXT,file TEXT UNIQUE,created INTEGER DEFAULT(unixepoch()));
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
pub(super) fn snapshot(root: &Path, path: &str, data: &str, force: bool) -> Result<(), String> {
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
    create(&name, data)?;
    file.keep().map_err(err)?;
    db.execute(
        "INSERT INTO snapshots(path,file) VALUES(?,?)",
        params![path, name],
    )
    .map_err(err)?;
    Ok(())
}
#[tauri::command]
pub async fn recovery(
    window: tauri::WebviewWindow,
    app: tauri::AppHandle,
    state: tauri::State<'_, Session>,
    action: String,
    id: Option<i64>,
) -> Result<Value, String> {
    require_main(&window)?;
    let root = root(&app)?;
    let selected = if action == "folder" {
        AsyncFileDialog::new().pick_folder().await
    } else {
        None
    };
    let db = catalog(&root)?;
    if let Some(dir) = selected {
        db.execute(
            "INSERT OR REPLACE INTO settings VALUES(1,?)",
            [dir.path().to_str().ok_or("Unsupported folder")?],
        )
        .map_err(err)?;
    }
    let mut current = state.0.lock().map_err(err)?;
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
        let (rev, body, previous) = read(&path)?;
        let data: Value = serde_json::from_str(&body).map_err(err)?;
        if !valid(&data) {
            return Err("Invalid project".into());
        }
        if backup {
            return Ok(data);
        }
        remember(&root, &path)?;
        *current = Some((path.clone(), rev));
        return Ok(
            json!({"path":path,"data":data,"previous":previous.and_then(|s|serde_json::from_str::<Value>(&s).ok()).filter(valid)}),
        );
    }
    if action == "backup" {
        let (path, rev) = current.as_ref().ok_or("Open a project first")?;
        let (revision, body, _) = read(path)?;
        if *rev != revision {
            return Err("Project changed elsewhere. Reopen first.".into());
        }
        snapshot(&root, path, &body, true)?;
    }
    let list = |sql: &str| -> Result<Vec<Value>, String> {
        let mut stmt = db.prepare(sql).map_err(err)?;
        let rows=stmt.query_map([],|r|Ok(json!({"id":r.get::<_,i64>(0)?,"path":r.get::<_,String>(1)?,"created":r.get::<_,i64>(2)?,"file":r.get::<_,String>(3)?}))).map_err(err)?;
        rows.collect::<Result<_, _>>().map_err(err)
    };
    Ok(
        json!({"folder":folder(&db,&root)?,"recent":list("SELECT rowid,path,0,'' FROM recent ORDER BY rowid DESC LIMIT 10")?,"copies":list("SELECT rowid,path,created,file FROM snapshots ORDER BY rowid DESC")?}),
    )
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn independent_snapshots() {
        let tmp = tempfile::tempdir().unwrap();
        let root = tmp.path();
        let data = r#"{"docs":[],"codes":["🌱"]}"#;
        for force in [false, false, true] {
            snapshot(root, "missing.ote", data, force).unwrap();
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
        assert!(snapshot(root, "missing.ote", "{}", true).is_err());
    }
}
