# Interface design

Give the transcript most of the window. Keep controls close to the passage they affect. A researcher should be able to open Ote, import a short interview and apply the first code in under 30 seconds. Test this with first-time users.

## Three workspaces

| Workspace | Main interaction |
| --- | --- |
| Code | Browse documents on the left, read the transcript in the centre and work with the code tree on the right. |
| Compare | Put excerpts in columns. Switch between independent scrolling and rows aligned by document or participant. |
| Analyse | Inspect queries, counts and matrices. Select a result to inspect its evidence. |

Make both sidebars resizable, collapsible and interchangeable. Preserve reading position when moving from a result to its source and back. Use a flat layout, fine borders, a small set of outline icons and visible keyboard focus. Keep the interface free of compulsory tutorials and methodological prompts.

## Coding a passage

Selecting text opens a compact menu for an existing code, a new code, an in vivo code, a memo or a comment. Search recent codes first. Creating a code requires only a name. Keep definitions and other fields available on demand.

When text is selected, clicking a code applies it. With no selection, clicking a code retrieves its passages. Make both operations keyboard accessible. Support drag and drop, a context menu, reusing the last code and pinning codes to number keys. Disable numeric shortcuts while typing.

Use subtle highlights and margin stripes. On hover or keyboard focus, show the assigned names and links to notes. Let the reader hide the highlights or stripes independently, or hide all coding marks. Keep overlaps individually selectable.

## Colour and type

Follow the system theme by default and offer light and dark overrides. Use aubergine for primary actions, focus and selected navigation. Reserve the wider palette for research codes.

| Role | Light | Dark |
| --- | --- | --- |
| Accent | `#5C315F` | `#D6B3D9` |
| Strong accent | `#44224A` | `#EEDCF0` |
| Accent surface | `#5C315F` | `#3B2240` |
| Text on accent surface | `#FFFFFF` | `#FBF7FB` |
| Background | `#FFFFFF` | `#141115` |
| Heading | `#1D191E` | `#F4EFF5` |
| Body | `#3A353C` | `#D8D2DA` |
| Muted text | `#655F68` | `#A59DA8` |
| Divider | `#E6E1E7` | `#2F2931` |

Use Schibsted Grotesk for controls and labels and Source Serif 4 for long passages and memos. Provide system fallbacks and test multilingual text. Bundle any approved fonts locally with their licences.

## Code colours

Offer 16 reusable choices in one compact grid. Assign a colour automatically, avoiding adjacent duplicates when possible. A subcode can inherit its parent's colour. Clicking the dot opens the grid and choosing a swatch applies it immediately.

| | | | |
| --- | --- | --- | --- |
| Aubergine | Indigo | Blue | Cyan |
| Teal | Emerald | Green | Olive |
| Mustard | Amber | Orange | Terracotta |
| Red | Rose | Magenta | Slate |

Test the final swatches against both backgrounds, with overlapping passages and with colour vision differences. Keep code names available even when colours repeat. The palette places no limit on the number of codes.
