//! A local advisory only. SQLite revision checks still decide whether a save
//! may proceed. Never hold an extra lock or file handle on the project itself.
use std::fs::{self, File, TryLockError};
use std::hash::{DefaultHasher, Hash, Hasher};
use std::io;
use std::path::Path;
use tempfile::NamedTempFile;

pub(super) fn register(
    root: &Path,
    project: &str,
    previous: Option<&NamedTempFile>,
) -> io::Result<(NamedTempFile, bool)> {
    // Filesystem identity covers aliases and hard links. A copied project
    // gets its own identity even if its contents are identical.
    let mut hash = DefaultHasher::new();
    same_file::Handle::from_path(project)?.hash(&mut hash);
    let prefix = format!("{:016x}-", hash.finish());
    let dir = root.join("Open");
    fs::create_dir_all(&dir)?;
    let marker = tempfile::Builder::new().prefix(&prefix).tempfile_in(&dir)?;
    // Register before scanning so concurrent opens cannot both miss one
    // another. Only a brief probe by another opener can hold this fresh file.
    marker.as_file().lock()?;
    for entry in fs::read_dir(dir)? {
        let entry = entry?;
        if !entry.file_name().to_string_lossy().starts_with(&prefix)
            || entry.path() == marker.path()
            || previous.is_some_and(|own| entry.path() == own.path())
            || !entry.file_type()?.is_file()
        {
            continue;
        }
        let probe = match File::open(entry.path()) {
            Ok(file) => file,
            Err(e) if e.kind() == io::ErrorKind::NotFound => continue,
            Err(e) => return Err(e),
        };
        match probe.try_lock_shared() {
            // An abrupt quit can leave an empty marker, but never a live lock.
            Ok(()) => continue,
            Err(TryLockError::WouldBlock) => return Ok((marker, true)),
            Err(TryLockError::Error(e)) => return Err(e),
        }
    }
    Ok((marker, false))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn aliases_reopening_multiple_windows_and_copies() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        let path = root.join("Fiction.ote");
        let alias = root.join("Alias.ote");
        let copy = root.join("Copy.ote");
        fs::write(&path, "original").unwrap();
        fs::hard_link(&path, &alias).unwrap();
        fs::copy(&path, &copy).unwrap();
        let open = |p: &Path, old: Option<&NamedTempFile>| {
            register(root, p.to_str().unwrap(), old).unwrap()
        };
        let (first, busy) = open(&path, None);
        assert!(!busy);
        assert!(!open(&alias, Some(&first)).1);
        assert!(!open(&copy, None).1);
        let (second, busy) = open(&alias, None);
        assert!(busy);
        assert!(open(&path, Some(&second)).1);
        drop(first);
        assert!(open(&path, None).1);
        assert!(!open(&path, Some(&second)).1);
        drop(second);
        assert!(!open(&path, None).1);
        assert_eq!(fs::read_dir(root.join("Open")).unwrap().count(), 0);
        assert_eq!(fs::read_to_string(path).unwrap(), "original");
    }

    #[test]
    fn another_process_warns_and_abrupt_exit_leaves_no_live_lock() {
        const CHILD: &str = "OTE_DISPOSABLE_PRESENCE_TEST";
        if let Ok(path) = std::env::var(CHILD) {
            let root = Path::new(&path).parent().unwrap();
            let (_marker, busy) = register(root, &path, None).unwrap();
            assert!(busy);
            std::process::exit(74);
        }
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        let path = root.join("Fiction.ote");
        fs::write(&path, "example").unwrap();
        let path = path.to_str().unwrap();
        let (first, busy) = register(root, path, None).unwrap();
        assert!(!busy);
        let status = std::process::Command::new(std::env::current_exe().unwrap())
            .args([
                "--exact",
                "presence::tests::another_process_warns_and_abrupt_exit_leaves_no_live_lock",
            ])
            .env(CHILD, path)
            .status()
            .unwrap();
        assert_eq!(status.code(), Some(74));
        drop(first);
        assert!(!register(root, path, None).unwrap().1);
    }
}
