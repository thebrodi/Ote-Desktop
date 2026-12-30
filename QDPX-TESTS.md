# REFI-QDA Project exchange tests

Ote imported one public text project from each exporter below. The versions come from the archives’ XML origin fields. Counts describe those files alone. We have not run the proprietary applications, opened Ote exports in them or tested their native project formats.

| Exporter and public sample | Text documents | Codes | Text selections | Code assignments |
| --- | ---: | ---: | ---: | ---: |
| [MAXQDA 2020, release 20.2.1, synthetic survey](https://github.com/ccbogel/QualCoder/issues/37#issuecomment-709626494) | 6,419 | 8 | 7,403 | 7,403 |
| [NVivo for Windows 20.1, Hegarty and McKibbin, Qualitative Data Repository](https://doi.org/10.5064/F6HY9R1Z/AD7C6U) | 47 | 660 | 552 | 552 |
| [ATLAS.ti for Windows 9.1.3.0, EPApp example](https://github.com/Empirical5e-LAB/EPApp/tree/HEAD/CAQDAS_Example_Project) | 4 | 66 | 67 | 518 |

## What the tests establish

The samples indicate that the end position points just past the passage. In the MAXQDA survey, all 7,403 end positions pointed at a newline. In the NVivo file, an inclusive end split 414 Windows line breaks. In the ATLAS.ti example an inclusive end cut into six words. Ote now selects exclusive ends automatically for those three exact exporter strings. Check the preview and override the convention if needed.

A Python reader independent of Ote parsed the original XML and UTF-8 files. After line-ending normalisation, the document texts, assignment counts, code identifiers mapped to their hierarchy positions, start and end offsets and all 25 nonempty code definitions matched. Each of the 8,473 assignments matched its document and code, including repeated assignments on a selection. The MAXQDA file also matched on 12,838 attribute values and 6,419 source group memberships.

The browser test then exported each imported project from Ote, validated its XML against the [Project 1.0 schema](https://github.com/openqda/refi-tools/blob/main/docs/schemas/project/v1.0/Project.xsd) and imported it again. It compared the resulting texts, document names, assignment ranges, attributes, groups, code names, hierarchy, definitions and Ote palette colours. The test substitutes in-memory storage for native file dialogs and SQLite.

## Changes and limits

- Ote added numeric suffixes to 51 duplicate NVivo code names. The codes stayed separate.
- Ote maps incoming colours to the nearest palette colour, retains plain text from formatted sources and skips users and graphs. The ATLAS.ti example includes a graph.
- The samples contained no memos or nonempty passage annotations. Separate synthetic tests exercise those features.
- The offset check uses the exclusive interpretation inferred from these samples. Original vendor selections were not available for a visual comparison. Other versions, platforms, multimedia sources and other offset conventions remain unverified.

## Repeat locally

Use public fixtures only. Download the linked QDPX files outside the repository and unpack the outer MAXQDA ZIP first. Install the development dependencies, Chrome, Python 3 and xmllint. Run `npm run build`, then use the following command with local paths. Omitting `REFI_XSD` skips schema validation.

```sh
REFI_XSD=/path/to/Project.xsd node tests/vendor.mjs /path/to/max.qdpx /path/to/heg.qdpx /path/to/epa.qdpx
```

The test prints aggregate results. No sample archives or project contents are committed.
