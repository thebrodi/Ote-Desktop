# Ote security and privacy

This development preview is for fictional material. Use a separate local folder outside source control and sync services. Keep the operating system and Ote up to date. Open only files from sources you trust.

## Local data

- A project can contain names, full transcripts, attributes, memo text, original quotations, annotations, previous text and activity dates. Deleting a passage or replacing a project does not securely erase earlier data.
- The application data directory for `org.thebrodi.ote` contains `recovery.sqlite` with local paths and dates. The default backup folder is `Backups` there. Changing folders leaves earlier copies in place. Copies persist until removed. Use the backup list to locate them. Close Ote before removing the local catalog. Removing it forgets recent paths, backup references and the folder choice. Independent .ote copies can still be opened directly.
- Projects, backups and exports are unencrypted. Anyone with access to the files can read them. Follow your organisation’s rules for device encryption, access, storage, sharing and deletion. Check exported content and print headers. Avoid sharing archives for a request that only needs a quotation.
- The desktop app uses local file dialogs and local processing. A folder selected for backup can still be synchronised by the operating system or another program. The documentation website is a separate static site and has no research upload form.

## Reporting a concern

Contact the maintainer privately through GitHub’s private vulnerability reporting option when available. Describe the affected version, operating system and impact with fictional material. Keep research files, credentials, personal paths and raw logs out of public issues.

## Checks before distribution

Run `npm ci`, `npm audit`, `cargo audit --file src-tauri/Cargo.lock`, `gitleaks git --redact` and `gitleaks dir --redact docs`. Review staged files, history, author metadata, screenshots and release attachments separately. Run the tests documented in README.md. Scanners can miss credentials or private content. A passing test run is no assurance that arbitrary files are safe to open.

Follow [SQLite’s defensive configuration guidance](https://www.sqlite.org/security.html) and the [Tauri security guide](https://v2.tauri.app/security/). Review permissions, dependencies, bundled assets and import limits with every release.
