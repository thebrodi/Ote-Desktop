# Ote field test and first research release

## Windows preview 0.4.0

Use only the fictional interviews supplied with Ote. The preview is for checking workflow and installation. New projects offer encryption. The sample starts unencrypted. Use Project → Save encrypted copy before testing password protection. Automatic backups and earlier revisions can retain text after you edit or remove it.

On a university computer, confirm with IT that an unsigned Windows x64 MSI is allowed. Check Settings → System → About → System type. Use a supported x64 Windows system with Microsoft Edge WebView2 Runtime. Check the installer’s SHA-256 against the [release checksums](https://github.com/thebrodi/Ote-Desktop/releases/tag/v0.4.0). If your device blocks installation, ask IT to assess the package and policy. Leave protection settings on.

### Evidence to record before a study

Record the build, operating system, type of data, tester, date and result. Keep the trial fictional. Run the steps below, then close and reopen an encrypted copy and restore its backup under a new name. Confirm that each prompts for its passphrase. Check that blank ages stay out of an Age ≤ 30 query and that coding counts agree across Code, Compare, Analyse and a report. Confirm that Excel line breaks survive an edit. On Windows check that browser print and reload shortcuts leave drafts intact and that earlier field values are not suggested. Record any residual test text found in the WebView2 profile.

With a disposable project, verify the unencrypted original and backups are listed after making a protected copy. Restore an encrypted backup and verify its text before trying Delete and Keep latest. Check both cancel and confirm. Test an idle lock during transcript and memo edits, check detached windows disappear, then unlock and verify the drafts. Test legacy conversion only on a duplicate. Compare the edited file, undo and restored copies with the original wording.

The installer is unsigned. Keep identifiable data out until independent review, platform testing and the checks below are resolved.

### Test offline coding on two computers

Use a fictional project and separate working folders. On the first computer, export one interview through **Project → Share for coding**. Leave existing coding and notes unchecked. On the second computer, verify that earlier work is absent. Add a code assignment and memo, close Ote and return the saved copy. Import it on the first computer, check the exact ranges in **Compare → Coders** and confirm that a second import is refused. Repeat with existing coding included and verify that the recipient receives credit only for new work.

### Review follow-up for 0.3.1

| Finding | Evidence and remaining work |
| --- | --- |
| F10 | Browser accelerators and general autofill are disabled. Test print and reload with drafts and check for a unique fictional marker in the Windows WebView2 profile after closing every window. Record the Windows and WebView2 versions. |
| F11 | Every push runs the browser, TypeScript and native tests on both target platforms. Vendor samples and optional schema checks run separately. The Windows job tests installation, launch and removal. Verify the run for the specific build, sign and timestamp the Windows installer and sign and notarise the Mac app before general release. |
| F12 | Test Tab, Shift with arrows, Enter twice, code search, Enter and the next selection. Check focus on the intended desktop and with any assistive tools the study uses. |
| F16–F19 | Check text import retries, export error locations, CSV apostrophes and activity names. Saving and undo now share a project state module. Use neutral names because history survives renaming and deletion. |
| F20–F22 | The three unmaintained Rust packages are outside the locked Apple Silicon and Windows x64 build trees. Recheck after upgrades. Library notices ship in the app assets. Use this versioned pilot guide. |

The automated encrypted save test exits a child process after flushing uncommitted changes. It checks both saved revisions and the next save. Still test interruption on representative hardware, including low storage and inaccessible backups.

### A ten-minute trial

1. Open Ote from Start. Choose **Try a sample comparison**. Save as **Practice.ote** in a private local test folder. Four fictional interviews should appear.
2. Open **Code**. In the first interview, select “I stood outside for ten minutes.” Add a code named **Waiting**. Check that the existing **Uncertainty** coding remains.
3. Attach a memo to the same selection. Write a possible interpretation. Return to the memo and follow its quotation to check it opens the right passage.
4. Choose **Project → Recent & backups → Back up now**. Record the time. Close Ote and reopen the project. Verify both codes and the memo.
5. Turn on **Edit text**, change a word inside the selection and switch editing off. Verify the review prompt. Cancel the change or undo it and inspect the highlights.
6. In **Compare**, align by participant. In **Analyse**, open a count and follow a passage back to its source. Check the original words.
7. Restore the backup from step 4 to **Recovered.ote**. Verify the original and the restored copy both open. Export a codebook and check its contents. Close Ote.
8. To remove the app, use Settings → Apps → Installed apps. Remove practice files and backups separately when finished.

Record the Windows version, Ote version, step number, expected result and actual result. Report installation failures, lost changes, wrong links or mismatched quotations before proceeding. Keep real text, usernames, local paths and confidential screenshots out of public reports.

## First use with real data

The following is a proposed decision record for one study. Complete it privately with the study lead, IT and the relevant research data or privacy office. Keep evidence and sign-off outside this repository.

| Decision | Owner | Evidence needed before the pilot |
| --- | --- | --- |
| Scope | Study lead | Approved data types, purpose, participant information, access list, retention schedule and any restrictions on tools or storage. Start with a small, low-risk, genuinely anonymised subset if available. |
| Privacy | Data protection contact | Record the risk assessment, required approvals and whether a formal impact assessment is needed. Treat pseudonyms and redacted narratives as potentially identifiable. |
| Storage | IT | Verify managed accounts, device encryption, recovery keys, screen lock and restricted folders. Cover original inputs, .ote files, backup directories, application data, temporary files, exports, print jobs and cloud sync. Document permitted transfers. |
| Distribution | Maintainer and IT | Review the pinned source and dependency reports, sign and timestamp the Windows package or formally approve an internal distribution channel. Verify publisher, checksum, install, upgrade, rollback and removal on a representative managed laptop. |
| Reliability | Independent tester | Compare known text, overlapping codes, multilingual offsets, memos, attributes and quotations across save, restart, backup recovery, export and migration. Exercise interrupted writes, low disk space, inaccessible backup folders and concurrent opens with synthetic projects. |
| Confidentiality | Independent reviewer | Check local permissions, import handling, network isolation during use, accidental disclosure through reports, backup deletion, recovery catalog paths and residual earlier revisions. Resolve material findings and repeat affected tests. |
| Operations | Study lead | Demonstrate a restore from a different approved storage device, assign responsibility for backups, specify acceptable data loss, plan incident reporting and agree when to stop the pilot. |

If file-level encryption is required, defer real data until projects, backups and any sensitive side files are protected with a reviewed design and tested key recovery. Device encryption alone cannot protect an exported file once copied off the device. Resolve retention requirements before use. Current backups remain until manually removed, and editing text does not erase prior copies.

### Pilot exit criteria

Run on a copy, retain the approved originals, and compare the results with a hand-checked baseline. Stop if a passage changes unexpectedly, an export includes unexpected data, a backup cannot be restored or data reaches an unapproved location. Resume only after review and a successful repeat test. Record the exact build, outstanding limitations, and the decision to expand, repeat or end the pilot.

See the [EDPB security guide](https://www.edpb.europa.eu/sme-data-protection-guide/secure-personal-data_en), [Microsoft BitLocker documentation](https://learn.microsoft.com/en-us/windows/security/operating-system-security/data-protection/bitlocker/) and [Tauri Windows signing guidance](https://v2.tauri.app/distribute/sign/windows/).
