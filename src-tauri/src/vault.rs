// SQLite format 3 stores only authenticated ciphertext and public format metadata.
// The KDF parameters are fixed by the format, never supplied by a project file.
use super::*;
use argon2::{Algorithm, Argon2, Params, Version};
use chacha20poly1305::{
    aead::{Aead, Payload},
    KeyInit, XChaCha20Poly1305, XNonce,
};
use unicode_normalization::UnicodeNormalization;
use zeroize::Zeroizing;

const INVALID: &str = "Could not unlock this project. Check the passphrase and file integrity.";
pub struct Key {
    file_id: Option<[u8; 16]>,
    salt: [u8; 16],
    secret: Zeroizing<[u8; 32]>,
}

fn random<const N: usize>() -> Result<[u8; N], String> {
    let mut bytes = [0; N];
    getrandom::fill(&mut bytes).map_err(err)?;
    Ok(bytes)
}
fn validate_new(password: &str) -> Result<(), String> {
    if password.trim() != password {
        return Err("Passphrase: remove leading and trailing spaces.".into());
    }
    if password.chars().count() < 15 {
        return Err("Passphrase: use at least 15 characters.".into());
    }
    if zxcvbn::zxcvbn(password, &["ote", "project", "research"]).score() < zxcvbn::Score::Four {
        return Err("Passphrase: too predictable. Try five unrelated random words.".into());
    }
    Ok(())
}
impl Key {
    pub fn new(password: &str) -> Result<Self, String> {
        let normalized = Zeroizing::new(password.nfc().collect::<String>());
        validate_new(&normalized)?;
        Self::derive(&normalized, random()?, Some(random()?))
    }
    pub fn identity(&self) -> Option<[u8; 16]> {
        self.file_id
    }
    pub fn legacy(&self) -> bool {
        self.file_id.is_none()
    }
    pub fn fresh_file(&self) -> Result<Self, String> {
        Ok(Self {
            file_id: Some(random()?),
            salt: self.salt,
            secret: self.secret.clone(),
        })
    }
    fn derive(password: &str, salt: [u8; 16], file_id: Option<[u8; 16]>) -> Result<Self, String> {
        let mut secret = Zeroizing::new([0; 32]);
        let params = Params::new(65536, 3, 4, Some(32)).map_err(err)?;
        Argon2::new(Algorithm::Argon2id, Version::V0x13, params)
            .hash_password_into(password.as_bytes(), &salt, secret.as_mut())
            .map_err(err)?;
        Ok(Self {
            salt,
            secret,
            file_id,
        })
    }
    fn aad(&self, revision: i64) -> Vec<u8> {
        if let Some(id) = self.file_id {
            return [
                b"Ote/v3/project".as_slice(),
                &self.salt,
                &id,
                &revision.to_be_bytes(),
            ]
            .concat();
        }
        [
            b"Ote/v2/project".as_slice(),
            &self.salt,
            &revision.to_be_bytes(),
        ]
        .concat()
    }
    fn seal(&self, revision: i64, data: &str) -> Result<Vec<u8>, String> {
        let nonce = random::<24>()?;
        let body = XChaCha20Poly1305::new((&*self.secret).into())
            .encrypt(
                XNonce::from_slice(&nonce),
                Payload {
                    msg: data.as_bytes(),
                    aad: &self.aad(revision),
                },
            )
            .map_err(|_| "Encryption failed")?;
        Ok([nonce.as_slice(), &body].concat())
    }
    fn open(&self, revision: i64, blob: &[u8]) -> Result<Value, String> {
        if blob.len() < 40 {
            return Err(INVALID.into());
        }
        let (nonce, body) = blob.split_at(24);
        let clear = Zeroizing::new(
            XChaCha20Poly1305::new((&*self.secret).into())
                .decrypt(
                    XNonce::from_slice(nonce),
                    Payload {
                        msg: body,
                        aad: &self.aad(revision),
                    },
                )
                .map_err(|_| INVALID)?,
        );
        let value = serde_json::from_slice(&clear).map_err(|_| INVALID)?;
        if !valid(&value) {
            return Err(INVALID.into());
        }
        Ok(value)
    }
}
pub fn protected(path: &str) -> Result<bool, String> {
    match connect(path)?
        .query_row("PRAGMA user_version", [], |r| r.get::<_, i64>(0))
        .map_err(err)?
    {
        1 => Ok(false),
        2 | 3 => Ok(true),
        _ => Err("Unknown project format.".into()),
    }
}
pub fn create_at(path: &Path, key: &Key, body: &str) -> Result<(), String> {
    let id = key.file_id.ok_or("Missing project identity")?;
    let blob = key.seal(1, body)?;
    let mut db = connect(path.to_str().ok_or("Unsupported file name")?)?;
    let tx = db.transaction().map_err(err)?;
    tx.execute_batch("PRAGMA user_version=3; CREATE TABLE vault(id INTEGER PRIMARY KEY CHECK(id=1),salt BLOB NOT NULL,revision INTEGER NOT NULL,data BLOB NOT NULL,previous BLOB,file_id BLOB NOT NULL CHECK(length(file_id)=16))").map_err(err)?;
    tx.execute(
        "INSERT INTO vault VALUES(1,?,1,?,NULL,?)",
        params![key.salt.as_slice(), blob, id.as_slice()],
    )
    .map_err(err)?;
    tx.commit().map_err(err)
}
pub fn create(path: &str, key: &Key, body: &str) -> Result<(), String> {
    let target = Path::new(path);
    let temp =
        NamedTempFile::new_in(target.parent().ok_or("Missing destination folder")?).map_err(err)?;
    create_at(temp.path(), key, body)?;
    temp.as_file().sync_all().map_err(err)?;
    temp.persist_noclobber(target).map_err(|e| {
        if e.error.kind() == std::io::ErrorKind::AlreadyExists {
            "Choose a new file name for an encrypted copy. Existing files are preserved.".into()
        } else {
            err(e)
        }
    })?;
    Ok(())
}
fn identity(db: &Connection) -> Result<Option<[u8; 16]>, String> {
    match db
        .query_row("PRAGMA user_version", [], |r| r.get::<_, i64>(0))
        .map_err(err)?
    {
        2 => Ok(None),
        3 => db
            .query_row("SELECT file_id FROM vault WHERE id=1", [], |r| {
                r.get::<_, [u8; 16]>(0)
            })
            .map(Some)
            .map_err(|_| INVALID.into()),
        _ => Err(INVALID.into()),
    }
}
fn authenticate(
    password: &str,
    salt: [u8; 16],
    id: Option<[u8; 16]>,
    rev: i64,
    data: &[u8],
) -> Result<(Key, Value), String> {
    let normalized = Zeroizing::new(password.nfc().collect::<String>());
    let mut key = Key::derive(&normalized, salt, id)?;
    // Older credentials may have been entered in decomposed form.
    let value = match key.open(rev, data) {
        Ok(value) => value,
        Err(_) => {
            let legacy = Zeroizing::new(if *normalized != password {
                password.to_owned()
            } else {
                password.nfd().collect::<String>()
            });
            if *legacy == *normalized {
                return Err(INVALID.into());
            }
            key = Key::derive(&legacy, salt, id)?;
            key.open(rev, data)?
        }
    };
    Ok((key, value))
}
// A locked session retains no native key. A sealed empty snapshot at the
// reserved revision zero allows resuming a draft even if its disk was removed.
pub struct Resume {
    salt: [u8; 16],
    file_id: Option<[u8; 16]>,
    proof: Vec<u8>,
}
impl Resume {
    pub fn new(key: &Key) -> Result<Self, String> {
        Ok(Self {
            salt: key.salt,
            file_id: key.file_id,
            proof: key.seal(0, r#"{"codes":[],"docs":[]}"#)?,
        })
    }
    pub fn verify(&self, password: &str) -> Result<Key, String> {
        authenticate(password, self.salt, self.file_id, 0, &self.proof).map(|(key, _)| key)
    }
}
pub fn unlock(path: &str, password: &str) -> Result<(Key, i64, Value, Option<Value>), String> {
    let mut db = connect(path)?;
    let tx = db.transaction().map_err(err)?;
    let id = identity(&tx)?;
    let (salt, rev, data, previous): ([u8; 16], i64, Vec<u8>, Option<Vec<u8>>) = tx
        .query_row(
            "SELECT salt,revision,data,previous FROM vault WHERE id=1 AND revision>0",
            [],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
        )
        .map_err(|_| INVALID)?;
    tx.commit().map_err(err)?;
    let (key, value) = authenticate(password, salt, id, rev, &data)?;
    let previous = previous.map(|b| key.open(rev - 1, &b)).transpose()?;
    Ok((key, rev, value, previous))
}
fn stored(db: &Connection, key: &Key, rev: i64) -> Result<Vec<u8>, String> {
    if identity(db)? != key.file_id {
        return Err("Project identity changed. Save a separate copy.".into());
    }
    db.query_row(
        "SELECT data FROM vault WHERE id=1 AND revision=? AND salt=?",
        params![rev, key.salt.as_slice()],
        |r| r.get(0),
    )
    .map_err(|_| "Project changed elsewhere. Reopen or save a copy.".into())
}
pub fn current(path: &str, key: &Key, rev: i64) -> Result<String, String> {
    let mut db = connect(path)?;
    let tx = db.transaction().map_err(err)?;
    let blob = stored(&tx, key, rev)?;
    Ok(key.open(rev, &blob)?.to_string())
}
pub fn update(path: &str, key: &Key, rev: i64, body: &str) -> Result<Option<Key>, String> {
    let mut db = connect(path)?;
    let tx = db
        .transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)
        .map_err(err)?;
    let old = stored(&tx, key, rev)?;
    let previous = key.open(rev, &old)?;
    let upgraded = if key.legacy() {
        Some(key.fresh_file()?)
    } else {
        None
    };
    let next = upgraded.as_ref().unwrap_or(key);
    let blob = next.seal(rev.checked_add(1).ok_or("Revision limit reached")?, body)?;
    let previous = if let Some(new) = &upgraded {
        tx.execute_batch("ALTER TABLE vault ADD COLUMN file_id BLOB; PRAGMA user_version=3;")
            .map_err(err)?;
        new.seal(rev, &previous.to_string())?
    } else {
        old
    };
    if tx
        .execute(
            "UPDATE vault SET previous=?,data=?,revision=revision+1,file_id=? WHERE id=1",
            params![previous, blob, next.file_id.ok_or(INVALID)?.as_slice()],
        )
        .map_err(err)?
        != 1
    {
        return Err("Cannot save this project.".into());
    }
    #[cfg(test)]
    if tests::EXIT_BEFORE_COMMIT.get() {
        tx.cache_flush().unwrap();
        // Exit without running SQLite or Rust cleanup in the disposable child.
        std::process::exit(73);
    }
    tx.commit().map_err(err)?;
    Ok(upgraded)
}

#[cfg(test)]
mod tests {
    use super::*;
    const PASS: &str = "fictional ocean 🍃 winter";
    const MARKER: &str = "private-test-quotation-901";
    fn fixture() -> String {
        json!({"codes":["Sample"],"docs":[{"id":"one","name":"Fiction","text":MARKER,"marks":[{"code":0,"start":0,"end":7}]}]}).to_string()
    }
    #[test]
    fn new_passphrase_policy() {
        for weak in [
            "aaaaaaaaaaaa",
            "password1234",
            "123456789012",
            "aaaaaaaaaaaaaaaaaaaa",
            "password123456789",
            "12345678901234567890",
            "a long enough phrase ",
            " a long enough phrase",
        ] {
            assert!(validate_new(weak).is_err());
        }
        assert!(validate_new(PASS).is_ok());
    }
    #[test]
    fn equivalent_unicode_and_legacy_passwords() {
        let tmp = tempfile::tempdir().unwrap();
        let composed = "väylä mango fjord lattice autumn";
        let decomposed = composed.nfd().collect::<String>();
        for (i, key) in [
            Key::new(&decomposed).unwrap(),
            Key::derive(&decomposed, random().unwrap(), Some(random().unwrap())).unwrap(),
        ]
        .into_iter()
        .enumerate()
        {
            let file = tmp.path().join(format!("case{i}.ote"));
            let path = file.to_str().unwrap();
            create(path, &key, &fixture()).unwrap();
            let (opened, rev, _, _) = unlock(path, composed).unwrap();
            update(path, &opened, rev, &fixture()).unwrap();
            assert_eq!(unlock(path, &decomposed).unwrap().1, 2);
        }
        let file = tmp.path().join("legacy.ote");
        let path = file.to_str().unwrap();
        let original = " short legacy ";
        let old = Key::derive(original, random().unwrap(), None).unwrap();
        std::fs::File::create(path).unwrap();
        let db = connect(path).unwrap();
        db.execute_batch("PRAGMA user_version=2; CREATE TABLE vault(id INTEGER PRIMARY KEY,salt BLOB,revision INTEGER,data BLOB,previous BLOB);").unwrap();
        db.execute(
            "INSERT INTO vault VALUES(1,?,1,?,NULL)",
            params![old.salt.as_slice(), old.seal(1, &fixture()).unwrap()],
        )
        .unwrap();
        drop(db);
        assert!(unlock(path, original).is_ok());
        assert!(unlock(path, original.trim()).is_err());
        let next = fixture().replace("Sample", "Updated");
        let upgraded = update(path, &old, 1, &next).unwrap().unwrap();
        assert!(!upgraded.legacy());
        let (key, rev, value, prev) = unlock(path, original).unwrap();
        assert_eq!(rev, 2);
        assert_eq!(value["codes"][0], "Updated");
        assert_eq!(prev.unwrap()["codes"][0], "Sample");
        assert_eq!(key.file_id, upgraded.file_id);
    }
    #[test]
    fn separate_file_identities_and_resume() {
        let tmp = tempfile::tempdir().unwrap();
        let key = Key::new(PASS).unwrap();
        let copy = key.fresh_file().unwrap();
        let a = tmp.path().join("a.ote");
        let b = tmp.path().join("b.ote");
        let a = a.to_str().unwrap();
        let b = b.to_str().unwrap();
        create(a, &key, &fixture()).unwrap();
        create(b, &copy, &fixture()).unwrap();
        assert_ne!(key.file_id, copy.file_id);
        assert!(current(a, &copy, 1).is_err());
        assert!(update(b, &key, 1, &fixture()).is_err());
        let proof = Resume::new(&copy).unwrap();
        drop(copy);
        assert!(proof.verify("mistyped").is_err());
        let resumed = proof.verify(PASS).unwrap();
        update(b, &resumed, 1, &fixture()).unwrap();
        assert_eq!(unlock(b, PASS).unwrap().1, 2);
        assert_eq!(unlock(a, PASS).unwrap().1, 1);
    }
    fn no_cleartext(path: &Path) {
        let bytes = std::fs::read(path).unwrap();
        for s in [PASS, MARKER] {
            assert!(!bytes.windows(s.len()).any(|w| w == s.as_bytes()))
        }
    }
    thread_local! {
        pub(super) static EXIT_BEFORE_COMMIT: std::cell::Cell<bool> = const { std::cell::Cell::new(false) };
    }
    #[test]
    fn encrypted_save_process_exit() {
        const CHILD: &str = "OTE_DISPOSABLE_SAVE_TEST";
        if let Ok(path) = std::env::var(CHILD) {
            let key = Key::new(PASS).unwrap();
            let body = fixture();
            create(&path, &key, &body).unwrap();
            update(&path, &key, 1, &body.replace("Sample", "Saved")).unwrap();
            EXIT_BEFORE_COMMIT.set(true);
            update(&path, &key, 2, &body.replace(MARKER, &"x".repeat(262144))).unwrap();
            panic!("Child reached the commit");
        }
        let tmp = tempfile::tempdir().unwrap();
        let file = tmp.path().join("interrupted.ote");
        let status = std::process::Command::new(std::env::current_exe().unwrap())
            .args(["--exact", "vault::tests::encrypted_save_process_exit"])
            .env(CHILD, &file)
            .status()
            .unwrap();
        assert_eq!(status.code(), Some(73));
        let path = file.to_str().unwrap();
        let (key, rev, data, previous) = unlock(path, PASS).unwrap();
        assert_eq!(rev, 2);
        assert_eq!(data["codes"][0], "Saved");
        assert_eq!(data["docs"][0]["text"], MARKER);
        assert_eq!(previous.unwrap()["codes"][0], "Sample");
        update(path, &key, rev, &fixture()).unwrap();
        assert_eq!(unlock(path, PASS).unwrap().1, 3);
    }

    #[test]
    fn protected_round_trip_and_recovery() {
        let tmp = tempfile::tempdir().unwrap();
        let source = tmp.path().join("source.ote");
        let path = source.to_str().unwrap();
        let key = Key::new(PASS).unwrap();
        let body = fixture();
        create(path, &key, &body).unwrap();
        assert!(protected(path).unwrap());
        assert!(super::super::read(path).is_err());
        assert!(create(path, &key, &body).is_err());
        let next = body.replace("Sample", "Belonging");
        update(path, &key, 1, &next).unwrap();
        assert!(update(path, &key, 1, &body).is_err());
        let (reopened, rev, data, previous) = unlock(path, PASS).unwrap();
        assert_eq!(rev, 2);
        assert_eq!(data["codes"][0], "Belonging");
        assert_eq!(previous.unwrap()["codes"][0], "Sample");
        assert!(unlock(path, "mistyped passphrase").is_err());
        let saved = current(path, &reopened, rev).unwrap();
        for force in [false, true] {
            safety::snapshot(tmp.path(), path, &saved, force, Some(&reopened)).unwrap()
        }
        no_cleartext(&source);
        std::fs::remove_file(source).unwrap();
        let copies = std::fs::read_dir(tmp.path().join("Backups"))
            .unwrap()
            .map(|f| f.unwrap().path())
            .collect::<Vec<_>>();
        assert_eq!(copies.len(), 2);
        assert_ne!(
            std::fs::read(&copies[0]).unwrap(),
            std::fs::read(&copies[1]).unwrap()
        );
        for copy in copies {
            no_cleartext(&copy);
            assert_eq!(unlock(copy.to_str().unwrap(), PASS).unwrap().2, data);
        }
    }
    #[test]
    fn protected_format_requires_valid_key_and_revision() {
        assert!(Key::new("too short").is_err());
        let key = Key::new(PASS).unwrap();
        let mut blob = key.seal(1, &fixture()).unwrap();
        assert!(key.open(2, &blob).is_err());
        blob[25] ^= 1;
        assert!(key.open(1, &blob).is_err());
        assert!(key.open(1, &blob[..20]).is_err());
    }
    #[test]
    fn migration_preserves_original() {
        let dir = tempfile::tempdir().unwrap();
        let old = dir.path().join("old.ote");
        let new = dir.path().join("new.ote");
        let body = fixture();
        super::super::create(old.to_str().unwrap(), &body).unwrap();
        let original = std::fs::read(&old).unwrap();
        let key = Key::new(PASS).unwrap();
        assert!(create(old.to_str().unwrap(), &key, &body).is_err());
        create(new.to_str().unwrap(), &key, &body).unwrap();
        assert_eq!(original, std::fs::read(&old).unwrap());
        no_cleartext(&new);
    }
}
