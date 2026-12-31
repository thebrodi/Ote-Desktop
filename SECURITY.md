# Ote security and privacy

Ote 0.4.0 is a public pre-release. Use fictional material only. Use a separate local folder outside source control and sync services. Keep the operating system and Ote up to date. Open only files from sources you trust.

## Offline coding in Ote 0.4.0

Treat each exported .ote file as a separate disclosure. Project encryption stays local to each file. A copy uses a new passphrase by default, and disabling protection makes it readable to anyone with the file. The receiving project’s encryption setting governs imported data. Coder names and IDs label contributions without verifying identity. Share only with trusted recipients. Read-only controls preserve alignment during normal use and do not enforce permissions outside Ote.

## Local data

- A project can contain names, full transcripts, attributes, memo text, original quotations, annotations, previous text and activity dates. Deleting a passage or replacing a project does not securely erase earlier data.
- The application data directory for `org.thebrodi.ote` contains `recovery.sqlite` with local paths and dates. The default backup folder is `Backups` there. Changing folders leaves earlier copies in place. Copies persist until removed. Use the backup list to locate them. Close Ote before removing the local catalog. Removing it forgets recent paths, backup references and the folder choice. Independent .ote copies can still be opened directly.
- Plain projects, their backups, printouts and exports are unencrypted. Anyone with access to those outputs can read them. Follow your organisation’s rules for device encryption, access, storage, sharing and deletion. Check exported content and print headers. Avoid sharing archives for a request that only needs a quotation.
- The desktop app uses local file dialogs and local processing. A folder selected for backup can still be synchronised by the operating system or another program. The documentation website is a separate static site and has no research upload form.

## Protected project format in 0.4

A format 3 SQLite file stores authenticated ciphertext for the current and previous project snapshots. The same protection applies to new automatic and manual backups. The SQLite schema, revision number and size remain visible. Project paths, dates and backup locations are recorded in the unencrypted local recovery catalog. Avoid real identifiers in file names and paths.

The native application derives a 32-byte key from the NFC-normalised UTF-8 passphrase for new files using Argon2id v1.3, a random 16-byte salt, 64 MiB of memory, three passes and four lanes. These parameters follow the [second recommendation in RFC 9106](https://www.rfc-editor.org/rfc/rfc9106.html#section-4). Each snapshot uses [RustCrypto XChaCha20-Poly1305](https://docs.rs/chacha20poly1305/) with a fresh random 24-byte nonce and authenticates a format label, salt, random 16-byte file ID and revision. Save as and recovery preserve the original key. Copy with new passphrase generates a fresh salt and key. There is no password reset or escrow.

New passphrases need 15 or more Unicode code points after NFC normalisation, no outer whitespace and a local zxcvbn score of 4. A score cannot guarantee unpredictability. Unlock also supports the original spelling of legacy passphrases and decomposed Unicode. Older copies retain their old credentials. Use the exact original input for legacy files with mixed encodings.

A wrong passphrase or failed authentication prevents opening. Protect independent copies against loss or rollback. The format does not prove which valid copy is newest. Ote creates a fresh file ID for each protected project, Save as file, backup and restore. Ordinary filesystem copies retain the same identity. The local recovery catalog remembers path associations and the highest revision observed for each identity. Ote warns on a mismatch. This history is local, unencrypted and replaceable. It cannot reliably establish freshness across devices, resets or simultaneous branches.

Legacy format 2 remains readable. On the first saved change Ote makes a protected backup, then writes both the previous and current revisions under the new identity in one SQLite transaction. Older builds cannot read the upgraded file. Save a separate copy before editing if older software must retain access. Keep originals and backups in separate access-controlled locations. Editing, copying or changing a passphrase does not erase older files. Exported ZIP files contain readable project JSON.

The idle timer runs in the main WebView and rechecks elapsed time on focus, visibility changes and input. Background suspension can delay locking. Use the operating system screen lock as well. On lock the native session drops its active key and retains a sealed empty snapshot at reserved revision zero to verify the passphrase on return. No draft is written for this purpose. The UI obscures the workspace and hides comparison windows. Unlocked content and drafts remain in WebView memory. This protects the interface from casual access and cannot protect against someone with control of the running process.

Native key buffers are zeroized on drop. Closing the project also reloads the document interface. This cannot guarantee erasure of all in-memory copies, WebView data, swap or system snapshots. Protect the running session and device. An independent review of the format, key lifecycle and real-world recovery is still pending. Test with fictional material only.

## Backup cleanup

The backup list uses local catalog entries and file headers. A label does not validate backup contents. Restore to a new file to verify them. Cleanup requires confirmation and only applies to the selected catalogued backup files. Unavailable or unlisted files, originals, exports, operating system snapshots and synced copies need separate handling. Deletion does not guarantee erasure. Keep at least one independently verified backup in an approved location.

## Reporting a concern

Contact the maintainer privately through GitHub’s private vulnerability reporting option when available. Describe the affected version, operating system and impact with fictional material. Keep research files, credentials, personal paths and raw logs out of public issues.

## Checks before distribution

Run `npm ci`, `npm audit`, `cargo audit --file src-tauri/Cargo.lock`, `gitleaks git --redact` and `gitleaks dir --redact docs`. Review staged files, history, author metadata, screenshots and release attachments separately. Run the tests documented in README.md. Scanners can miss credentials or private content. A passing test run is no assurance that arbitrary files are safe to open.

Follow [SQLite’s defensive configuration guidance](https://www.sqlite.org/security.html) and the [Tauri security guide](https://v2.tauri.app/security/). Review permissions, dependencies, bundled assets and import limits with every release.
