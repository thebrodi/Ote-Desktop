# Ote

Free, lightweight qualitative data analysis for academic researchers on Windows and macOS.

Ote is being designed for researchers who work with interviews, field notes and open-ended survey responses. Its central idea is simple. Put the evidence for several codes side by side, then let the researcher move from any quotation or count straight back to the original passage.

**Ote 0.4.1** runs offline on Windows x64 and Apple Silicon Macs. For a first study, start with non-sensitive public sources or fully anonymised interviews. [Protect your research data](https://thebrodi.github.io/Ote-Desktop/guide.html#research-data) before importing.

The Windows installer is unsigned. The Mac app is signed locally and has no Apple notarisation. Your system may block installation. Keep security settings enabled. Check the [release notes and SHA-256 checksums](https://github.com/thebrodi/Ote-Desktop/releases/tag/v0.4.1) and follow the [pilot checklist](PILOT.md).

[Download for Windows x64](https://github.com/thebrodi/Ote-Desktop/releases/download/v0.4.1/Ote-0.4.1-Windows-x64.msi) · [Download for Mac with Apple Silicon](https://github.com/thebrodi/Ote-Desktop/releases/download/v0.4.1/Ote-0.4.1-macOS-arm64.dmg)

[Website](https://thebrodi.github.io/Ote-Desktop/) · [User guide](https://thebrodi.github.io/Ote-Desktop/guide.html) · [Security and privacy](SECURITY.md)

Ote works offline and never checks for updates. Download new versions manually from [GitHub Releases](https://github.com/thebrodi/Ote-Desktop/releases). Back up your projects and close Ote before installing a new version.

## Offline coding with colleagues

Use Ote 0.4.1 on each computer. [Try the fictional coding example](https://github.com/thebrodi/Ote-Desktop/releases/download/v0.4.1/Ote-0.4.1-coding-example.zip) or follow the [offline collaboration guide](https://thebrodi.github.io/Ote-Desktop/guide.html#offline-coding). You can start alone and invite colleagues at any time.

1. In your existing project, choose **Project → Share for coding**. Choose all documents or just the interviews you want reviewed. Check the names, text, code names, definitions and rules for sensitive information.
2. Leave **Include existing coding** and **Include memos and annotations** unchecked for a clean copy. Select either or both to share read-only references. Memos can quote other interviews, so they require all documents. Other coders’ returns, attributes, code examples and project history stay out of the copy.
3. Choose whether to allow new codes. Protect the copy with a separate passphrase. Send each person a fresh copy of the exported .ote file through an approved channel and send the passphrase separately. Never edit one shared file simultaneously.
4. Each coder opens their own copy, enters a name or initials, codes as usual and returns the saved file. The file includes their coding, notes and revision history. Names are self-reported. A unique ID is assigned at first use, so two people can have the same name. Sending a copy that already has a name reuses that identity.
5. In the original project, choose **Project → Import coding**. Check the preview and enter your name on the first import to label existing work. Ote checks document IDs and exact transcript text. Review skipped interviews and codebook differences before accepting the return.
6. In **Compare → Coders**, choose two people. Only documents both received enter the comparison. Overlapping ranges form a row. **Same coding** requires matching code names and exact boundaries. **Different coding** includes differences in selection length. **Only one coder** shows one-sided assignments. Choose **Memos** for each person's notes, or click a document heading to read the source.

Contributions stay separate. Only new work is attributed to the recipient. Your codebook, analysis counts, standard reports and QDPX exports cover your own work. The full project archive includes other coders’ contributions in unencrypted project.json. Protect the original project and backups before importing.

### Reviewing returned coding

- Check **Shared codebook** before export, especially codes taken directly from interviews. Check the final document list before sending. Shared memos replace missing or changed linked excerpts with placeholders. Review typed notes yourself.
- **Import coding** lists skipped interviews and differences in definitions and rules against your current codebook. Saved quotations stay in the coder’s file. Compare uses exact code names and ranges. Even a change of capitalisation can change a comparison. Check definitions separately.
- For a correction, have the coder update their existing file. **Replace coding** replaces their entire earlier return after review. An unchanged return is refused. The × beside a coder in **Compare → Coders** removes their return after confirmation. A fresh copy has a separate identity even if the name matches.
- Owners can edit or remove interviews after import. Confirming detaches the interview and its linked excerpts from all returns. Returns with no interviews left disappear. Ordinary edits and removal preserve Undo and may leave copied words in notes and codebooks.
- If any interview is missing or changed, only coding ranges on matching interviews come back. A withdrawal copy applies this limit to every existing return and every older coding copy, including subsets. Returned notes, annotations and code definitions are excluded. Unmatched codes receive neutral labels and cannot count as agreements. Share a fresh copy for further work.
- Once the owner has verified the return, each coder should follow the study’s retention plan. When removal is due, close the project so the last backup finishes. In **Recent & backups**, check the path and delete the relevant automatic backups. Close Ote and remove the working file and transfer copies. Check synced folders and external backups separately.

## Try Ote

Choose **Try a fictional interview** to save a new sample project, or **New project** to start empty. Choose a name. Use a fresh filename. Replacing an unencrypted project resets its undo history. Import a UTF-8 TXT file, select a passage and click a code or create one. Select another passage to attach a memo. With no selection, click a code to retrieve its passages across documents. Click an excerpt to jump back.

Turn **Edit text** on to correct a transcript in place. Switch it off to save and return to coding, or choose **Cancel** to discard the draft. Completed actions save automatically. **Undo** also restores the previous saved state immediately after reopening. **Project → Save as** creates and switches to an independent copy. Keep separate backups. The project retains the preceding revision, which may contain text removed during editing.

Select a name and type its replacement directly. Ote can use the selection to distinguish identical names. Pasting a whole revision leaves Ote to estimate the boundaries. Check the proposed wording and position for each link, especially with adjacent names. To correct a link, click **Adjust**, select the intended words in the revised transcript and click **Use selection**. Check any removals before saving. Quotations keep their original wording. Anonymise before import where possible.

Ote checks for unfinished work when you request Quit. Save annotations and code names from the prompt or choose **Keep editing**. Finish changes in Compare, detached windows and Queries in their own editors. A failed save keeps the draft open. Drafts stay in memory and can be lost on forced exit, restart or power failure.

Ote stores JSON snapshots in SQLite with UTF-16 offsets and LF line endings. Browser tests cover 6,000 short survey answers, 200 interviews with 100 assignments each, and a single interview with 1,500 assignments. These are separate synthetic tests. Saving still sends a full project snapshot. Test a fictional project of comparable size on your computer first. Blank attributes are missing values, including in negated comparisons. Exact duplicate assignments count once per code and passage. QDPX import reports how many it combined. Ote tracks separate edits within a transcript. Check the before and after wording for each affected link, especially when wording repeats. If Ote cannot safely match a large edit, save smaller changes. Closing the window with an unsaved transcript or memo lets you save, discard or keep editing.

## Passphrases

**New project** and QDPX import offer encryption first. Enter and confirm a long, unique passphrase of at least 15 characters. Try five random words. Ote checks new passphrases locally and rejects predictable choices and spaces at either end. Older files still use their original passphrase, including spaces. Keep it in an approved password manager. Ote cannot reset it. Choosing **Use unencrypted file** or starting a fictional sample creates a plain project. A closed lock beside the file name identifies an encrypted project.

For a legacy or sample project choose **Project → Save encrypted copy** and give the copy a new file name. Verify it by closing and reopening it. The original, earlier backups and imported files are unchanged. Manage those separately according to your retention rules. Ote 0.1 cannot open a protected file.

**Save as** keeps the current protection. **Copy with new passphrase** creates a separate project with a fresh key. Older copies still need their original passphrase. **Close project** closes detached views and drops the active key. Unlocking is required after reopening. Encrypted projects lock after five minutes of inactivity by default. Change Auto-lock in Project for this run, or choose Lock now. Enter the project passphrase to return. Ote keeps unsaved drafts in memory and hides detached comparisons. Quitting while locked discards drafts and skips the final backup. Lock the device when you step away.

Ote 0.4 opens encrypted 0.2 projects. The first saved change upgrades the file to format 3, which older builds cannot open. Use Save as before editing to keep the 0.2 original. New encrypted files, backups and restored copies receive separate authenticated file IDs. If Ote reports an older revision or a changed identity, stop and check the file against your independent backups.

The project contents, preceding revision and new backups of encrypted projects are encrypted. File names, local paths, timestamps, file sizes, the backup catalog, exports, archives and printouts remain outside this protection. Use neutral file names. See [the security notes](SECURITY.md) for the format and limits.

## Saving and recovery

Open **Project → Recent & backups** or choose **Recent & backups** on the start screen. Choose a recent path to reopen it. Use **Choose folder** to store future backups somewhere else. Make sure that location is writable and private. Older copies stay in their original folders.

Completed actions save to the working file. Ote backs up the original project before the first change of each session. If that backup fails, the original stays unchanged. After five minutes, the next saved action triggers another backup. There is no background timer while idle. Ote also backs up changed projects when you close them or switch projects. **Back up now** saves the current committed state immediately. Finish text edits and memo drafts first. Ote also backs up an existing project before replacing it. There is no automatic expiration.

After Save encrypted copy, review the original path and the recorded backups. Verify the encrypted project and a restored backup before deleting anything. In Recent & backups, choose a project and use Keep latest to preview a one-time cleanup of available backups. Check the listed paths before confirming. You can also delete a single backup. Removing files does not guarantee secure erasure. Manage the original, exports and any synced or unlisted copies separately.

Choose **Restore copy** by date and original path. Give the recovered project a fresh name in the save dialog. Check a document, its highlighted passages and its memos before continuing. If the list is unavailable, choose **Open project** and open the backup .ote directly, then use **Save as**. Opening a backup directly allows changes to that copy.

### Recovery and withdrawal

- If saving fails, choose **Yes** to save the attempted change in a new file. Pick an unused name and keep the original for comparison. The new file keeps the current protection. Ote reads the new file back before switching. If you cancel, keep the draft open and try again. **Save as** can also copy the last committed state when the closing backup fails. Check the warning, fix the backup folder and use **Back up now**. For Open, Restore or Close, choose **No** to stay in the current project if the final backup fails.
- **Recent & backups** flags files outside its catalogue in known backup folders. They may belong to another project or be incomplete. Review them separately. Keep database and journal files together. Never assume that cleanup found every copy.
- Ordinary **Remove** preserves Undo. In the owner’s project, choose **… → Remove document → Withdrawal copy…**. This creates a separate encrypted project. Review any suggested code names. The copy omits the document, its coding, annotations, saved quotations, linked memo excerpts, activity and undo history, and empty folders. Document references become placeholders. The [limits on returned coding](#reviewing-returned-coding) apply. Check other documents, attributes, code definitions, memos, queries and coder names for copied words. Repeat for each affected document.
- Reopen and verify the new project and a fresh backup. The old project still contains the interview and switching can create a final backup of it. Account for all earlier files, imports, exports, synced storage and each coder’s copies and backups under the study's retention rules. This workflow cannot guarantee erasure.

## REFI-QDA Project exchange

Choose **QDPX** on the start screen or **Project → Project exchange · QDPX** in an open project. Select a local archive, review the import report and highlighted boundaries, then save an independent `.ote` project. The original archive is read only. To export, open the same dialog from a project and choose **Export current project**. Check the report before sharing. Archives include full text and identifying information.

This is a text-focused implementation of [REFI-QDA Project 1.0](https://www.qdasoftware.org/project-implementation-files). The exchange uses Unicode code points. Automatic import uses exclusive end positions for the three [tested exporter versions](QDPX-TESTS.md) and Ote archives marked exclusive. Other imports and new exports default to inclusive ends. Choose exclusive if the producing or receiving tool counts the first character after a passage. Inspect the preview carefully, especially around emoji and line breaks. Invalid ranges are skipped and reported.

| Material | Exchange behaviour |
| --- | --- |
| Documents | Internal UTF-8 plain text, including inline text. Windows line endings become LF. External files, PDFs, media and rich formatting are excluded. |
| Codes | Hierarchy, definitions, code sets, overlapping assignments and colours. Incoming colours use the nearest Ote palette colour. |
| Cases and variables | One whole-document participant per source, source groups, text, numeric, date and Boolean attributes. Case attributes are copied to member documents. |
| Notes | Plain-text memos, project notes, references and passage annotations. Formatting, inline positions, memo tags and folders may be lost. |
| Ote settings | Keep the original project for quotation collections, saved queries, stopwords, folder structure, shortcuts, coding rules and undo history. |

The archive limit is 64 MiB compressed and 64 MiB expanded with up to 10,000 files. See the [public MAXQDA, NVivo and ATLAS.ti sample results](QDPX-TESTS.md) for verified counts, alterations and remaining compatibility limits.

## Documents and imports

In **Code**, click **Import** or drop files or a folder into an open project. Review the extracted text and any import notes, check the selected documents, then click **Import selected**. The batch is a single undo step. Folder structure is retained. Identical trimmed text for the same participant is unchecked by default. Review short or repeated answers before accepting the selection.

For TXT and Markdown, Ote detects UTF-16 with a byte order mark. If decoding fails, retry with Windows-1252 or the matching UTF-16 encoding and check the preview. Ote reads UTF-8 TXT, Markdown as plain text, OpenDocument text (ODT), the main text of DOCX, selectable PDF, CSV and XLSX. PDF reading order and line breaks depend on the source. Scans require external OCR. Keep original files separately.

**Check the wording before importing.** Earlier imports from Ote 0.4.0 may contain tracked deletions and comments from ODT and hidden text from Word. Use a reviewed UTF-8 text file if you removed names. A black rectangle over a name can leave the underlying text intact. Check earlier imports, backups and shared copies separately.

Ote reads revised ODT and DOCX text and reports omissions including comments, notes, tracked deletions and recognised hidden text. Word text boxes appear at their anchors. Check reading order and gaps where headers, footers or font-specific symbols were omitted. Ote also disables the system context menu in both windows. Use Cmd+C and Cmd+V on Mac or Ctrl+C and Ctrl+V on Windows.

For spreadsheets, use the first row for headings. Map columns to a participant ID, document name, group, answers and typed attributes. **Create documents from answers** creates one document per nonempty response row. The optional question codes apply only to answer text. **Update existing attributes** matches exact document names when mapped, otherwise participant IDs across interviews. Check replacements in the preview. Store identifiers with leading zeros as text.

Drag a document onto a folder or the Documents heading. Use **…** for details, renaming or confirmed removal. Use the star to mark favourites and the sliders to filter by group or attribute. Folder paths use / and groups use commas. The people icon opens the same bulk editor available in Compare.

## Coding workspace

To code by keyboard, tab to the transcript. Move with the arrows and hold Shift to select. Press Enter to reach the menu, then Enter again to find a code. Type its name and press Enter to apply it. Select text to open the floating menu. Search with the magnifier, choose a recent code, or create a code or memo. **In vivo** starts with the selected words as the code name. Press **Esc** to clear a selection. Use **… → Edit → Number shortcut** on a code to pin a key from **1** to **9**. Select a passage and press that key or **R** to repeat the last code. Shortcuts pause while typing.

The highlighter and stripe buttons control transcript markings independently. Click a stripe or **Adjust boundaries** in the passage list, reselect the desired text and choose **Apply**. Only that assignment changes. Drag either sidebar divider or focus it and use the arrow keys. The two buttons beside the Ote logo hide and restore each sidebar.

## Code management

Click a colour dot to choose a swatch. Click a code name to retrieve passages or apply it to selected text. Drag a name onto another code to nest it. Drop it on **Move to top level** to promote it. The **Parent** menu offers the same choices.

Use **…** to rename a code, edit its definition, criteria or example, duplicate its assignments, split selected passages into a new code, merge into another branch or confirm deletion. The book icon opens the codebook. Click a name there to edit it. Counts include direct assignments only. Undo reverses each change.

Older projects open with default colours. Use the current build for further edits, since older builds can discard new codebook fields.

## Compare

Choose **Try a sample comparison** to save a fictional four-interview project, or switch from **Code** to **Compare** in an existing project. Choose a code in each column. The sliders filter passages by text, document, group, participant and code hierarchy. A passage is a distinct text range within a document. Applying several matching codes to the same range counts it once.

Use **Documents** to assign participant IDs and one or more groups per interview. In **By participant**, identical IDs share a row and blank IDs stay separate. **By document** keeps each interview on its own row. Missing matches remain visible. Expand a cell to see the rest of its excerpts.

In **Independent**, scroll each column separately. Move columns with the arrows and drag the header edge to resize. Double-click the edge to restore automatic width. Detach a column to work on another display. Closing that window returns its column to the main workspace.

Click the source and paragraph number to return to the transcript. **Context** adds one, three or five paragraphs on each side. **Recode** changes assignments on the exact excerpt and the sticky note adds a short annotation. The main window also has a notebook icon for adding the excerpt to a rich-text memo. Saved changes and undo are shared between windows. Layout, filters and unsaved annotation drafts are temporary.

## Analyse

Open **Try a sample comparison**, switch to **Analyse** and choose a scope. Click a count, bar or matrix cell to see the evidence, then click an excerpt to highlight the range in **Code**. Return to **Analyse** to continue reviewing.

- **Overview** counts distinct ranges assigned directly to each code and documents containing those ranges. Coverage divides the union of a code’s ranges by the number of characters in the selected documents, including uncoded documents. Character counts use Unicode code points and include whitespace.
- **Documents** shows counts, presence, percentage of all code assignments in each document, or text coverage. Use the heatmap to compare values within the current matrix.
- **Co-occurrence** counts pairs of assignments from two different codes in one document. Overlap requires shared text. For containment, the row passage must include the column passage. Distance counts intervening characters. Adjacent ranges have distance zero. A paragraph is separated by one or more line breaks.
- **Queries** starts with a code. Require or exclude relationships, group membership and attribute values. Combine conditions with **All** or **Any**. Saving stores the query and scope in the project. Each qualifying starting passage appears once, regardless of how many other passages matched.
- **Words** uses case-insensitive word segmentation. Edit the project’s stopword list to exclude words from frequencies.
- **Search** accepts literal phrases, whole words, case-sensitive text and regular expressions. Select the matches to code, review the passages and apply a new or existing code. Undo reverses the batch. Zero-length matches are skipped. Searches exceeding six seconds or 50,000 matches ask for a narrower search.

**Export** previews the first five rows for CSV or XLSX. It exports the entire current result with the analysis name and scope. Check identifying text before sharing. The current build is intended for small research projects. Large pair matrices can be slow.

## Publication figures

In **Analyse**, set the scope and click the chart icon beside the document count. Click a bar, tree node or heatmap cell to inspect the passages behind it.

- **Overview** offers frequency bars sorted by passage count and a code tree. Counts include direct assignments only.
- **Documents** shows a heatmap or bars grouped by code. Choose the measure in Analyse before opening the figure.
- **Co-occurrence** uses the current pair rule. A dash marks the diagonal, where a code would be compared with itself.
- **Words** plots the most frequent words after applying the current filter and stopword list.

Change the title, colour, row count or labels in the preview. Document numbers follow project order. Enable **Use document names** to include original names. Check every label and title before sharing. Figure settings are temporary and leave project data unchanged.

Choose **SVG** for editable vector artwork, **PNG** for a 3× raster image or **PDF** to use the system print dialog. For PDF, check orientation and turn off headers and footers. Narrow the scope or reduce the row count if the figure is too dense for one page.

## Memos and annotations

Select text in **Code**. The sticky note adds a plain-text annotation. Older passage notes appear here as annotations. Use the pencil in **Passages** to edit one.

Choose **Memo** to quote the selection in a new or existing memo. Use the notebook beside **Analyse** to open the memo library, write a standalone memo, or mark one as a project memo. All memos live in the current project. Search titles, text and tags, or filter by folder. **Save memo** commits the changes to the project.

- Type **@** to insert a reference to a code, document or another memo. Click a reference to follow it. Renames update the displayed reference.
- Use the book icon to insert a saved quotation. Click a quotation to return to the transcript. The memo keeps the original wording and flags changes. If you remove a document, its quoted text remains in memos.
- Use the toolbar for headings, emphasis, lists, block quotes, web links and tables. Select a table cell and click the table icon to add rows or columns. Click a web link to inspect or edit its address locally.

## Quotation collections

Select text in **Code** or find an excerpt in the main **Compare** window and click its bookmark. Enter a new or existing collection name, choose **Illustrative** or **Counterexample** and optionally add a note. Open the bookmark beside **Analyse** to review a collection. Click a source name to return to the transcript.

Quotations keep their saved wording. If the source changes, review the new wording with the pencil before exporting. You can adopt the replacement or remove the quotation. If you delete an entire passage, select a new passage to replace it. Removing a document also removes its quotations.

**Preview export** shows every row. Only the quotation and role are included by default. Check optional fields and the wording itself for identifiers. Locations use paragraph numbers and one-based UTF-16 positions. Codes and annotations include overlapping links. The Memos column includes titles of memos that quote an overlapping passage. Context includes the surrounding paragraphs. DOCX groups details beside each quotation, XLSX keeps separate columns and PDF uses the system print dialog.

## Reports and archives

Open **Project → Reports & archive**. Choose Codebook, Coded passages, Documents, Memos, Attributes or Activity. Filter rows by a text fragment, select the fields and check the first five results. Filters search all columns. Review the complete output before sharing. Ote offers CSV, XLSX, DOCX, PDF through the system print dialog, TXT and Markdown. Rich memo formatting is flattened in reports. Activity can retain document names, code names and memo titles after deletion or undo. Treat this history as sensitive. CSV adds a protective apostrophe to formula-like cells, including dialogue beginning with a hyphen. Choose XLSX for literal text.

Passages use one row per coding. Positions count UTF-16 units from zero, excluding the end. Context adds up to 80 units on each side. Quotation collections have their own manuscript preview with paragraph context.

For a separate codebook, choose **Codebook → QDC**. The full hierarchy, definitions, palette colours and sets travel together. Criteria, examples and shortcuts stay in Ote. To bring codes into an open project, expand **Import a QDC codebook**, choose a file under 8 MiB, review names and warnings and click **Add**. Duplicate names get numeric suffixes. Use Undo to reverse the import.

**Full archive · ZIP** includes the entire current project regardless of filters or field selection. Read manifest.json first. Use project.json for full memo structure, quotations, links and queries. The CSV files are reading copies. Document and memo IDs match the JSON. Code indexes are local to the snapshot. Original input files and previous revisions are excluded. For a working copy use **Project → Save as**.

## Privacy and troubleshooting

Projects without a passphrase and their backups are readable without unlocking. Recent paths and backup references are stored in recovery.sqlite in Ote’s local application data folder. Removing a name from a transcript can leave it in earlier revisions, backups, quotations, memos or exports. Review these separately. Keep project files outside Git and cloud folders. See [security and privacy](SECURITY.md).

- **Project already open.** Use one window to edit a file. Ote warns when another instance using the same local Ote profile has it open. Use separate files for independent work. Other computers and earlier versions can go undetected.
- **Different encrypted file at a known path.** Check that the replacement is the project you intended to open. Ote warns once per replacement. It continues to check for older revisions of each file.
- **Project changed elsewhere.** Preserve both versions under different names. Use the recovery prompt to save the attempted change under a fresh name. Check both files before continuing. Ote does not merge concurrent changes.
- **Backup failed.** Check free space and write permissions, choose a local folder and try Back up now. A saved working project can still lack a backup.
- **Cannot finish editing.** Review any affected passages in the transcript header. Confirm the changes or keep editing. Cancel discards the draft.
- **Missing text.** Check file encoding, selectable PDF text and the import preview. The current reader limits files and declared expanded archive contents to 64 MiB with at most 10,000 entries. Split large inputs. OCR and RTF are unavailable.
- **Missing exchange data.** Check the import report, the original application’s export settings and the passage end convention. Keep the originals. Direct import of native NVivo, ATLAS.ti and MAXQDA files is unverified.
- **Excel export fails.** A cell can hold up to 32,767 characters. Reduce context or choose a text report.

## Development

Development, issues and releases live in [thebrodi/Ote-Desktop](https://github.com/thebrodi/Ote-Desktop). Start new work from `main`. Before committing, check your Git author and committer addresses. Use your GitHub no-reply address if you want to keep your email private.

Check the version in `package.json` before building. The tests below use the 0.4.1 source. With Node 22, Rust and Tauri 2 platform prerequisites installed, run `npm ci` then `npm run tauri dev`. For a macOS application run `npm run tauri build -- --bundles app`.

On Mac, run `bash scripts/package-macos.sh build/mac-preview` with a fresh output directory. It verifies the whole app before packaging, after ZIP extraction and on the mounted DMG. Ote uses an ad hoc signature. It has no verified publisher identity or Apple notarisation.

Run `npm test` and `cargo test --locked --manifest-path src-tauri/Cargo.toml`. With Chrome installed, run `npm run build` then `npm run test:browser` for interface tests with simulated native commands. GitHub Actions runs these checks and packages both platforms on push. The separate vendor suite requires the external projects described in [QDPX tests](QDPX-TESTS.md).

For schema validation, set `REFI_XSD` to the local path of the [Project 1.0 schema](https://github.com/openqda/refi-tools/blob/main/docs/schemas/project/v1.0/Project.xsd) and run `node tests/qdpx.mjs` with `xmllint` installed.

## Planned research workflow

1. Import a set of interviews and a table of participant attributes into one portable project.
2. Select a passage and apply one or more codes. Add a memo when an interpretation emerges.
3. Compare two codes in independent columns, or align excerpts by participant to see where accounts differ.
4. Save illustrative quotations with links to their sources and export them for a manuscript.

Ote will leave the choice of method to the researcher. It will work offline without accounts, telemetry, AI services or subscription tiers.

## Project documents

- [Requirements](REQUIREMENTS.md) covers the 44 product decisions and the editable codebook.
- [Interface design](DESIGN.md) describes the workspaces, colour system and interaction rules.
- [Development plan](ROADMAP.md) defines the first working version and how to test it.

## Research data

Use fictional material in examples, screenshots, test files and issue reports. Never share participant data, project backups or identifiable quotations in this repository.

## Licence

Ote is licensed under the [GNU General Public License, version 3 only](LICENSE) (GPL-3.0-only).

The [bundled library notices](public/licenses/third-party.txt) ship with the frontend. Run `node scripts/notices.mjs` after dependency changes to regenerate the list for Windows x64 and Apple Silicon.
