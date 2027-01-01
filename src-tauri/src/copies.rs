//! Write a current snapshot to a new name. Never carry SQLite free pages,
//! previous revisions or the old file identity into the destination.
use super::*;

impl Active {
    pub(super) fn copy_key(&self) -> Result<Option<vault::Key>, String> {
        self.unlocked()?;
        self.key.as_ref().map(|k| k.fresh_file()).transpose()
    }
}

fn write_new(path: &str, value: &Value, key: Option<&vault::Key>) -> Result<(), String> {
    if !valid(value) {
        return Err("Invalid project. No copy written.".into());
    }
    let dest = Path::new(path);
    if dest.try_exists().map_err(err)? {
        return Err("Choose a new file name. Existing files are preserved.".into());
    }
    let body = value.to_string();
    let actual = if let Some(key) = key {
        vault::create(path, key, &body)?;
        vault::current(path, key, 1)?
    } else {
        let tmp = NamedTempFile::new_in(dest.parent().ok_or("Missing destination folder")?)
            .map_err(err)?;
        initialize_plain(tmp.path(), &body)?;
        tmp.as_file().sync_all().map_err(err)?;
        tmp.persist_noclobber(dest).map_err(err)?;
        let (rev, data, previous) = read(path)?;
        if rev != 1 || previous.is_some() {
            return Err("The new copy changed. Check the destination.".into());
        }
        data
    };
    if actual != body {
        return Err("Could not verify the new copy. Check the destination.".into());
    }
    Ok(())
}

pub(super) fn open_new(
    app: &tauri::AppHandle,
    state: &Session,
    path: &str,
    value: Value,
    key: Option<vault::Key>,
    missed: Option<String>,
) -> Result<Value, String> {
    state.unlocked()?;
    write_new(path, &value, key.as_ref())?;
    let mut opened = activate(app, state, path, 1, value, None, key.map(Arc::new))?;
    if let Some(reason) = missed {
        opened["backupWarning"] = json!(format!(
            "The original project has no final backup from this switch. {reason}"
        ));
    }
    Ok(opened)
}

// Keep the full pending action, including reviewed transcript links, until
// the user declines or a verified file has become the new active project.
pub(super) async fn rescue(
    app: &tauri::AppHandle,
    state: &Session,
    source: &str,
    rev: i64,
    protected: bool,
    data: &str,
    reason: String,
) -> Result<Value, String> {
    let value = serde_json::from_str(data).map_err(err)?;
    if !valid(&value) {
        return Err(reason);
    }
    let protection = if protected {
        "The new file will use your current passphrase."
    } else {
        "The new file will be unencrypted, like the current project."
    };
    let answer = rfd::AsyncMessageDialog::new()
        .set_title("Save this change in a new project file?")
        .set_description(format!(
            "Ote could not save to the original file. {reason}\n\nSave the project including this change under a new name and switch to it? {protection} No final backup of the original will be made."
        ))
        .set_buttons(rfd::MessageButtons::YesNo)
        .show().await;
    if answer != rfd::MessageDialogResult::Yes {
        return Err(reason);
    }
    state.unlocked()?;
    let Some(target) = choose_path(true).await? else {
        return Err(reason);
    };
    let path = target.to_str().ok_or("Unsupported file name")?;
    let key = {
        let current = state.0.lock().map_err(err)?;
        let active = current.as_ref().ok_or("Open a project first.")?;
        if active.path != source || active.rev != rev || active.key.is_some() != protected {
            return Err("The session changed. Try saving again.".into());
        }
        if path == source {
            return Err("Choose a different filename for the recovery copy.".into());
        }
        active.copy_key()?
    };
    let opened = open_new(app, state, path, value, key, Some(reason))?;
    Ok(json!({
        "path":path, "notice":opened["notice"], "warning":opened["warning"],
        "backupWarning":opened["backupWarning"]
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn contains_marker(path: &Path) -> bool {
        let marker = b"WITHDRAWN-XYZ";
        std::fs::read(path)
            .unwrap()
            .windows(marker.len())
            .any(|s| s == marker)
    }

    #[test]
    fn reclaimed_pages_and_fresh_files_do_not_keep_withdrawn_text() {
        let dir = tempfile::tempdir().unwrap();
        let clean = json!({"codes":[],"docs":[]});
        let old = json!({"codes":[],"docs":[{"name":"Study","marks":[],"text":"WITHDRAWN-XYZ ".repeat(12000)}]});
        for legacy in [false, true] {
            let file = dir
                .path()
                .join(if legacy { "legacy.ote" } else { "current.ote" });
            let path = file.to_str().unwrap();
            create(path, &old.to_string()).unwrap();
            assert!(contains_marker(&file));
            if legacy {
                let db = connect(path).unwrap();
                db.execute_batch("PRAGMA secure_delete=OFF").unwrap();
                db.execute("UPDATE ote SET data=?,revision=2", [clean.to_string()])
                    .unwrap();
                assert!(contains_marker(&file));
            } else {
                update(path, 1, &clean.to_string()).unwrap();
                assert_eq!(read(path).unwrap().2, Some(old.to_string()));
            }
            for rev in 2..7 {
                update(path, rev, &clean.to_string()).unwrap();
            }
            if !legacy {
                assert!(!contains_marker(&file));
            }
            let target = file.with_extension("fresh.ote");
            let dest = target.to_str().unwrap();
            write_new(dest, &clean, None).unwrap();
            assert!(!contains_marker(&target));
            assert_eq!(read(dest).unwrap(), (1, clean.to_string(), None));
            assert!(write_new(dest, &old, None).is_err());
            assert!(!contains_marker(&target));
        }
    }

    #[test]
    fn rescue_preserves_pending_changes_protection_and_conflicting_file() {
        let pass = "fictional blue orchard summer maple";
        let original = json!({"codes":[],"docs":[]});
        let changed = json!({"codes":["first"],"docs":[]});
        let pending = json!({"codes":["first"],"docs":[{"name":"A","text":"edited words","marks":[{"code":0,"start":0,"end":6}]}]});
        for encrypted in [false, true] {
            for failure in ["moved", "concurrent", "backup"] {
                let dir = tempfile::tempdir().unwrap();
                let root = dir.path();
                let file = root.join("first.ote");
                let path = file.to_str().unwrap();
                let key = encrypted.then(|| Arc::new(vault::Key::new(pass).unwrap()));
                write_new(path, &original, key.as_deref()).unwrap();
                let mut active = Active::new(path, 1, key);
                active.save(root, &changed.to_string()).unwrap();
                let moved = root.join("moved.ote");
                match failure {
                    "moved" => std::fs::rename(&file, &moved).unwrap(),
                    "concurrent" => {
                        if let Some(key) = &active.key {
                            vault::update(path, key, 2, &original.to_string()).unwrap();
                        } else {
                            update(path, 2, &original.to_string()).unwrap();
                        }
                    }
                    _ => {
                        std::fs::rename(root.join("Backups"), root.join("offline")).unwrap();
                        std::fs::write(root.join("Backups"), "unavailable").unwrap();
                    }
                }
                let source = if failure == "moved" { &moved } else { &file };
                let before = std::fs::read(source).unwrap();
                if failure != "backup" {
                    assert!(active.save(root, &pending.to_string()).is_err());
                }
                assert!(active.finish(root).is_err());
                assert!(active.needs_final);
                let dest = root.join("rescue.ote");
                let target = dest.to_str().unwrap();
                let fresh = active.copy_key().unwrap();
                write_new(target, &pending, fresh.as_ref()).unwrap();
                assert!(write_new(source.to_str().unwrap(), &pending, fresh.as_ref()).is_err());
                assert_eq!(before, std::fs::read(source).unwrap());
                assert_eq!(vault::protected(target).unwrap(), encrypted);
                if encrypted {
                    let (key, rev, body, previous) = vault::unlock(target, pass).unwrap();
                    assert_ne!(key.identity(), active.key.as_ref().unwrap().identity());
                    assert_eq!((rev, body, previous), (1, pending.clone(), None));
                    active.lock().unwrap();
                    assert!(active.copy_key().is_err());
                } else {
                    assert_eq!(read(target).unwrap(), (1, pending.to_string(), None));
                }
            }
        }
    }
}
