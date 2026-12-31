# Ote product requirements

Ote is a free, open-source desktop application planned for academic qualitative research on Windows and macOS. Its scope is textual data and individual researchers. It should stay responsive on ordinary laptops. Researchers choose their own methods, coding stages and terminology.

The following decisions describe intended behaviour. Deferred items and feasibility studies are explicitly marked. The first release excludes AI integration, collaboration, cloud services and multimedia analysis.

## Projects and coding

1. Store documents and analysis together in a portable SQLite-based `.ote` file. Support new, open, import, recent projects, Save As, autosave, manual save, undo, redo, automatic backups and recovery. Let users choose the backup location.
2. Open transcripts read-only. An explicit editing mode supports corrections and anonymisation. Preserve coded text positions after unrelated edits and warn before changing or deleting coded material.
3. Organise documents with nested folders, groups and favourites. Import attributes from spreadsheets and filter by text, number, Boolean, date or category. Keep participant identity separate from document identity so one case can contain several interviews.
4. Offer both highlights and coding stripes. Allow overlapping, identical, nested, multi-paragraph and whole-document selections. Adjust boundaries or remove one assignment independently.
5. Provide an editable codebook table with code, parent, definition, inclusion and exclusion criteria, example, segment count and document count. Require only a name. Support creating codes directly from selected text.
6. Pin codes to numeric shortcuts. Support code search, recently used codes and repeating the last assignment. See [interface design](DESIGN.md) for interaction details.

## Codes and notes

7. Allow arbitrary hierarchy depth and drag-and-drop reorganisation. Support renaming, sorting, searching, merging, splitting, duplicating, promoting, demoting and confirmed deletion. Preserve assignments across moves.
8. Permit direct coding with parent codes.
9. Retrieve a parent alone, its descendants alone or both. Label the counting unit. Count a shared segment once in a distinct-segment total even if several selected codes apply.
10. Allow a code to belong to multiple named sets without moving it in the hierarchy.
11. Defer user-defined, directional relationships between codes to a later release.
12. Distinguish short plain-text annotations from rich-text memos. Support standalone and project memos, tags, folders, headings, lists, quotations, links and simple tables.
13. Link a single memo to several documents, codes and passages without duplicating its content.
14. Use `@` references to link to codes, documents and other memos. Keep references valid after renaming.
15. Insert quotations into memos with source, location and coding information. A click returns to the passage. Flag changes to the underlying text.
16. Maintain an exportable local activity history of imports, coding changes, codebook revisions and memo activity.

## Retrieval and comparison

17. Retrieve passages directly from a code. Include document, paragraph location, co-assigned codes, notes and a link back to the transcript.
18. Expand surrounding context in place by one, three or five paragraphs.
19. Show multiple codes side by side. Add, remove, reorder, resize, filter and scroll columns independently. Allow recoding and memo writing in place. Avoid an arbitrary column limit.
20. Detach columns into separate windows. Keep edits consistent across monitors.
21. Optionally align columns by document or participant. Show missing matches explicitly. Expand a cell to inspect all its excerpts.
22. Compare codes, documents, groups and individual codes across groups or documents.
23. Combine Boolean operators, overlap, containment, proximity, attributes and group filters in a visual query builder. Distinguish co-presence in a document from overlap in a passage. Save query definitions and refresh results after changes.

## Analysis and writing

24. Show segment counts, distinct documents and document coverage. Display the denominator for filtered results. Link every analytical result to its contributing evidence.
25. Offer a co-occurrence matrix with selectable rules for overlap, paragraph, document and distance. Label the unit and expose the matching pairs behind each count.
26. Offer code-by-document matrices with counts, relative frequencies, presence, percentage of text coded and optional heatmaps. Avoid double-counting overlapping text in coverage.
27. Support full-text, exact phrase, whole-word, case-sensitive and regular expression search. Include keywords in context, word frequencies and editable stopword lists.
28. Allow coding of reviewed search matches. Preview the selected matches and make the operation reversible.
29. Export publication-quality trees, charts and heatmaps as SVG, PNG and PDF. Include frequency bars and coding distribution by document.
30. Maintain named quotation collections independent of codes. Preserve source links and support illustrative quotations, counterexamples and manuscript tables.
31. Defer conceptual mapping and network visualisation.

## Import, export and data ownership

32. Prioritise DOCX, TXT, selectable PDF, XLSX and CSV. Add RTF, Markdown and ODT next. Defer HTML and OCR. Preserve Unicode text and paragraph boundaries.
33. Support drag and drop, batch and recursive folder import, previews, automatic naming and duplicate detection.
34. Map spreadsheet columns to identifiers, attributes or analysable answers. Create one document per participant by default, using question headings for responses.
35. Optionally assign structural codes for survey questions. Leave the choice to the researcher.
36. Import and export [REFI-QDA projects](https://www.qdasoftware.org/project) as `.qdpx`. Prioritise documents, exact coded passages, code hierarchies, colours, definitions, memos, annotations, cases, attributes, groups and sets.
37. Import and export [REFI-QDA codebooks](https://www.qdasoftware.org/refi-qda-codebook) as `.qdc` independently of project data.
38. Investigate native MAXQDA, ATLAS.ti and NVivo project import separately. Record tested versions and platforms. Treat support as unconfirmed until verified.
39. Report imported, skipped, altered and uncertain items with reasons and affected records. Flag suspect offsets before accepting a coding. Preserve originals. A report can only account for data present in the supplied export.
40. Export selected evidence and results using the formats below. Provide a complete native project copy as well as exchange formats.
41. Offer an archival ZIP containing documented, readable files with stable identifiers and links between records. Include a manifest and report any omissions.
42. Provide configurable presets for quotation tables, codebook appendices and reports. Let users select identifiers, attributes, locations, codes, memos, quotations and context. Preview identifying fields before export.
43. Keep all research processing local. No accounts, telemetry, advertisements, cloud uploads or tracking. Optional update checks must transmit no research content. All research workflows must function offline.
44. Offer passphrase encryption for project contents, undo data and backups. Preserve legacy files when creating protected copies. Identify unencrypted files and warn before exporting plaintext from a protected project.

## Export matrix

| Material | Planned formats |
| --- | --- |
| Projects | OTE, QDPX, archival ZIP |
| Codebook | DOCX, XLSX, CSV, PDF, QDC |
| Coded passages | DOCX, XLSX, CSV, PDF |
| Documents | DOCX, TXT, Markdown, PDF |
| Memos | DOCX, Markdown, PDF |
| Quotation collections | DOCX, XLSX, PDF |
| Queries, counts, matrices, attributes and history | XLSX, CSV |
| Figures | SVG, PNG, PDF |
