# Development plan

This is a proposed build order. The [requirements](REQUIREMENTS.md) describe the intended product. No milestone has shipped.

## 1. Code one interview and reopen it

Start with a working desktop window, a portable SQLite project and plain text import. Test a Tauri 2, Rust, React and TypeScript prototype on Windows and macOS before committing to the toolchain. Measure the whole application, including child processes.

- Import a fictional multilingual transcript. Apply two overlapping codes, attach a memo and undo one coding.
- Quit, reopen and check every quotation against its source. Repeat across operating systems with accented characters, emoji and mixed line endings.
- Edit before, inside and across a coded passage. Verify that unaffected ranges stay anchored and that destructive edits require an explicit choice.
- Interrupt a save and restore a backup. Keep the last consistent project intact.

## 2. Compare evidence

Add the hierarchical codebook, document attributes, retrieval and independent comparison columns. Then add synchronised rows and detached windows. Use at least three cases, including one with no matching excerpt and one with multiple interviews. Check that recoding in a detached window updates the main view without losing scroll position.

## 3. Move research in and out

Add document and survey imports, quotation collections and manuscript exports. Test QDPX and QDC with synthetic exports from each supported tool and version. Publish a compatibility table only after comparing codes, text ranges, hierarchy, notes, attributes and omissions against known fixtures. Test Ote export and reimport separately. Never infer full native format support from an exchange file.

## 4. Check analytical results

Implement queries, matrices, word frequencies and charts. Use small hand-counted examples with overlapping and repeated segments. Verify every total by opening its underlying evidence. Test filtered denominators, empty groups, duplicate assignments and multi-document participants.

## 5. Prepare a release

Test installation, offline operation, backups, archival export, accessibility and removal on both platforms. Record hardware, OS, dataset size, startup conditions, idle memory, CPU usage and installer size. Compare an empty project with a large synthetic corpus. Treat the following as preliminary engineering targets, pending measurement.

| Measure | Target |
| --- | --- |
| Installer | Under 50 MB |
| Idle memory, including child processes | Under 150 MB |
| Idle CPU | Under 1% |
| Startup | Under 2 seconds |
| Scale test | 10,000 documents and 1,000,000 coded segments |

Keep participant data and credentials out of builds, tests, issue reports and version control.
