# Ote research checklist

## Starting a study with Ote 0.4.1

For a small pilot, start with non-sensitive public sources or fully anonymised interviews that your study permits you to use. Choose **New project** and set a passphrase before importing. Verify the wording and coding after restoring a backup. For confidential or potentially identifiable material, see [First use with real data](#first-use-with-real-data).

Use the fictional interviews for the installation and recovery tests below. The sample starts unencrypted. Use Project → Save encrypted copy before testing password protection. Automatic backups and earlier revisions can retain text after you edit or remove it.

On a university computer, confirm with IT that an unsigned Windows x64 MSI is allowed. Check Settings → System → About → System type. Use a supported x64 Windows system with Microsoft Edge WebView2 Runtime. Check the installer’s SHA-256 against the [release checksums](https://github.com/thebrodi/Ote-Desktop/releases/tag/v0.4.1). If your device blocks installation, ask IT to assess the package and policy. Leave protection settings on.

### Automated checks on 0.4.1

These checks used fictional interviews and the [Ote 0.4.1 release](https://github.com/thebrodi/Ote-Desktop/releases/tag/v0.4.1).

| Check | Result |
| --- | --- |
| Interrupted writes | We stopped 100 test processes during plain and encrypted saves, upgrades and backups. All projects recovered. Ote detected all nine unregistered backup files from this run. |
| Recovery | A full disk interrupted an encrypted save on Mac. The original reopened unchanged and a separate protected copy preserved the pending edit. Windows restored a Mac backup and the Mac reopened the Windows backup. |
| Offline coding | Two simulated coders with the same initials remained distinct. Duplicate returns were refused. Windows reopened the backup made after withdrawal and showed the expected agreement on the retained passage. Earlier copies still contained the withdrawn text. |
| Windows drafts | On Windows Server 2022, the draft survived Ctrl+P, F5, Ctrl+R, a one-minute idle lock and a simulated sign-out request. Physical sleep and a full Windows 11 sign-out remain untested. |
| Windows removal | Uninstalling left backups and local app data. A scan of 189 remaining files found no readable test markers in UTF-8 or UTF-16LE. This check cannot establish secure erasure. |
| Mac download | The disk image checksum and local signature checks passed. The app opened in the automated test, which lacked a download quarantine flag. Gatekeeper separately rejected the app. |

### Evidence to record before a study

Record the build, operating system, type of data, tester, date and result. Keep the trial fictional. Run the steps below, then close and reopen an encrypted copy and restore its backup under a new name. Confirm that each prompts for its passphrase. Check that blank ages stay out of an Age ≤ 30 query and that coding counts agree across Code, Compare, Analyse and a report. Confirm that Excel line breaks survive an edit. On Windows check that browser print and reload shortcuts leave drafts intact and that earlier field values are not suggested. Record any residual test text found in the WebView2 profile.

With a disposable project, verify the unencrypted original and backups are listed after making a protected copy. Restore an encrypted backup and verify its text before trying Delete and Keep latest. Check both cancel and confirm. Test an idle lock during transcript and memo edits, check detached windows disappear, then unlock and verify the drafts. Test legacy conversion only on a duplicate. Compare the edited file, undo and restored copies with the original wording.

The installer is unsigned. Keep identifiable data out until independent review, platform testing and the checks below are resolved.

### Windows 11 device check

Use the exact MSI under consideration on a representative managed laptop. Record the checksum and any installation message. Use a unique fictional word inside a test Word document and neutral file names.

1. Create a protected project, import the document, code a passage, close Ote and reopen the project. Verify the wording and code.
2. Leave a transcript draft open. Try Ctrl+P, F5 and Ctrl+R. Right-click a selected passage and check the menu. Let Ote lock, put the laptop to sleep, wake it, unlock and check the draft.
3. Save the draft, rename the open file and use **Save as**. Check both versions. With other work saved, try a normal sign-out with a new draft and verify that you can cancel.
4. Close Ote and check the local Ote folder under `%LOCALAPPDATA%\org.thebrodi.ote`, including WebView2 storage, for the fictional word. Record any findings privately. Verify a protected backup by restoring it on a second computer.
5. Uninstall Ote and record which application files, project copies and backups remain.

### Test offline coding on two computers

Use a fictional project and separate working folders. On the first computer, export one interview through **Project → Share for coding**. Leave existing coding and notes unchecked. On the second computer, verify that earlier work is absent. Add a code assignment and memo, close Ote and return the saved copy. Import it on the first computer, check the exact ranges in **Compare → Coders** and confirm that a second import is refused. Repeat with existing coding included and verify that the recipient receives credit only for new work.

### Recovery, imports and collaboration checks

1. Use a disposable project with two fictional interviews. Put one unique word in the first filename, transcript, in vivo code and a linked memo excerpt. Make a withdrawal copy. Reopen it with its own passphrase and verify the remaining interview, coding and memo. Check activity, codebook, archive and a subsequent coding copy for the word. Confirm the original still opens separately. Test ordinary removal and Undo on a separate trial.
2. After saving a change, rename the open test file. Make another correction, decline recovery, then retry and save the correction under a fresh name. Reopen and check the exact coded words. Repeat for an unavailable backup folder and simultaneous edits. Confirm that cancellation preserves work, that a protected file stays protected and that neither original was overwritten.
3. Check both choices when a final backup fails during Open, Close and Restore. Verify that a restored copy has a new name. Reconnect storage, make a manual backup and restore on another device.
4. Put a disposable unregistered copy named `Ote-abc123.ote` in a test backup folder. Change the backup folder. Confirm the old file appears separately in Recent & backups, including when filtered by project. Confirm cleanup leaves it alone. Record any unavailable folders, check each location and account for copies on the other coder’s device.
5. Give two coders separate copies and use the same initials. Check the final interview list. Change a definition, save a quotation and add coding on each interview. Check the import disclosures, cancel a replacement, then confirm it. Remove one return and verify the other. Try Undo and reopen the saved file.
6. Correct an interview after importing both returns. Confirm it leaves both comparisons while the other passages stay aligned. Make a withdrawal copy with a unique marker in a returned note, code and definition. Try both an old full return and an old subset containing only the surviving interview. Check that the marker stays out of the saved project, restored backup and next coding copy. Verify QDPX omissions and review backup cleanup on both devices.
7. On Mac and Windows, import fictional ODT and DOCX transcripts with different marker names in tracked deletions, comments, notes and hidden text. Include a Word header, footer and font-specific symbol. Check the import notes and compare the preview, reopened protected project and coding copy with the expected revised wording. Verify that only the visible words remain.
8. Select fictional text in the main window and a detached Compare column. Try right-click, Shift+F10 and the menu key where available. Check that no system menu appears and keyboard copy and paste still work in an editable field. On Mac, check that the app menu has no Services entry. Do not select any external command.
9. With fictional drafts in a transcript, memo, new code, annotation, query and detached column, try closing each window and quitting from the Mac Dock or Windows taskbar. Check Keep editing, a failed save, a successful save and explicit discard. Reopen the protected project after quitting. In a disposable Windows session with other work saved, check that an ordinary sign-out request with a draft can be cancelled and a clean sign-out still works. Never rely on a prompt during a forced shutdown.
10. Code two adjacent fictional names and link an annotation, a quotation and memo evidence. Replace the names with numbered labels by selecting each occurrence. Repeat by pasting a complete revision with repeated names. Check before and after ranges, use Adjust to correct a proposed link, save and reopen. Check Undo and confirm that the original quotations still need separate review.
11. Move a closed protected project aside. Create a different protected project at its old path. Expect one identity warning, then make four changes and reopen. Check that the warning stays gone. Put an earlier revision of the first file back and verify both the identity and older revision warnings.
12. Open a fictional project in two separate Ote processes under the same local profile. Expect an immediate warning in the second. Try a conflicting save and recover the change to a fresh name. Close both and reopen. Repeat with encryption, a locked window and an abrupt exit. Check that a separate copy opens quietly.
13. Verify the app, extracted ZIP and mounted DMG with `bash scripts/package-macos.sh build/mac-preview` using a fresh directory. On a second Apple Silicon Mac, download the release through a browser, check the checksum and test opening the installed app. Record any macOS warning and leave security settings enabled.

### Review follow-up for 0.3.1

| Finding | Evidence and remaining work |
| --- | --- |
| F10 | Browser accelerators and general autofill are disabled. Test print and reload with drafts and check for a unique fictional marker in the Windows WebView2 profile after closing every window. Record the Windows and WebView2 versions. |
| F11 | Every push runs the browser, TypeScript and native tests on both target platforms. Vendor samples and optional schema checks run separately. The Windows job tests installation, launch and removal. The Windows installer is unsigned and the Mac app lacks notarisation. Check the release checksums and follow local installation policy. |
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

For confidential or potentially identifiable data, record which checks apply to your study and who is responsible. Follow the study’s approval process and keep records private. The roles below are examples.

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
