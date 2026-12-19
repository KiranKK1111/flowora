# The `.prismnote` project format

A `.prismnote` file is a FlowOra project: every document in a workspace (notes, code files and boards) together with the layout they were arranged in. It is a single UTF-8 JSON file, written with LF line endings and no byte-order mark.

Current format version: **1**. The reader and writer live in [`src/project/format.ts`](../src/project/format.ts).

## Top level

```jsonc
{
  "format": "prismnote",        // always this string; identifies the file
  "version": 1,                 // integer format version
  "app": "FlowOra 1.0.0",       // what wrote the file (informational)
  "savedAt": "2026-12-19T10:15:00.000Z",
  "workspace": {
    "activeDocument": "d1",     // id of the focused document, or null
    "split": true,              // document and board side by side
    "splitRatio": 0.5           // 0.2 – 0.8, width of the left pane
  },
  "documents": [ /* in tab order */ ],
  "assets": {}                  // reserved for embedded binary assets
}
```

## Text documents

```jsonc
{
  "id": "d1",
  "kind": "text",
  "name": "main.rs",
  "path": "C:\\src\\main.rs",   // linked file on disk, or null
  "language": "rust",           // id from the language registry
  "languageLocked": false,      // true when the user chose the language by hand
  "encoding": "utf-8",          // utf-8 | utf-16le | utf-16be | windows-1252
  "bom": false,
  "eol": "lf",                  // lf | crlf, used when the file is written
  "markdownView": "edit",       // edit | split | preview
  "content": "fn main() {}\n",  // always \n line endings
  "unsavedChanges": false       // content had edits not yet written to `path`
}
```

Standard files are never converted. A document with a `path` stays an ordinary file on disk; the project keeps a copy of its text so the project still opens if the file moves.

When a project is opened:

| `path` | `unsavedChanges` | What is loaded |
| --- | --- | --- |
| `null` | any | `content` from the project |
| set | `false` | the file on disk; if it is missing, `content`, marked unsaved |
| set | `true` | `content` from the project, marked unsaved |

## Boards

```jsonc
{
  "id": "b1",
  "kind": "board",
  "name": "Architecture",
  "board": {
    "background": "default",    // "default" (follows the theme) or "#rrggbb"
    "grid": true,
    "snap": false,
    "view": { "x": 0, "y": 0, "zoom": 1 },
    "elements": [ /* back to front */ ]
  }
}
```

### Elements

Every element has these fields:

| Field | Type | Meaning |
| --- | --- | --- |
| `id` | string | unique within the board |
| `type` | string | `shape`, `text`, `card`, `draw` or `line` |
| `x`, `y`, `w`, `h` | number | box in canvas units (see `line` below) |
| `angle` | number | rotation in degrees around the box centre |
| `groupId` | string \| null | elements sharing an id are grouped |
| `style` | object | see below |

`style`:

| Field | Values |
| --- | --- |
| `stroke`, `fill`, `textColor` | `#rrggbb`, `#rrggbbaa`, or a keyword: `ink` (canvas foreground), `surface` (card colour), `none` |
| `strokeWidth` | number |
| `strokeStyle` | `solid`, `dashed`, `dotted` |
| `opacity` | 0.05 – 1 |
| `fontSize`, `fontWeight` | number |
| `textAlign` | `left`, `center`, `right` |

Type-specific fields:

| Type | Fields |
| --- | --- |
| `shape` | `shape` (id from the shape registry: `rect`, `rounded`, `ellipse`, `diamond`, `pill`, `parallelogram`, `hexagon`, `triangle`, `cylinder`, `document`, `subprocess`, `cloud`, `sticky`), `text`, `icon` (pictogram id or null) |
| `text` | `text`, `autoWidth` (box hugs the text until the width is resized) |
| `card` | `variant` (`info`, `note`, `warning`, `code`), `text` (first line is the title, except for code), `language` and `title` for code cards |
| `draw` | `points`: flat `[x0, y0, x1, y1, …]` relative to `(x, y)` |
| `line` | `routing` (`straight`, `elbow`, `curve`), `start` and `end` (attachment or null), `startHead` and `endHead` (`none`, `arrow`, `triangle`, `dot`, `diamond`), `text` (label) |

For a `line`, the free end points are `(x, y)` and `(x + w, y + h)`, so `w` and `h` may be negative. An attachment is `{ "id": "<element id>", "side": "auto" | "top" | "right" | "bottom" | "left" }`. An attached end ignores its free point and follows the element, which is why connectors stay connected when shapes move.

## Reading rules

The reader never trusts the file:

- Text that is not JSON, or JSON without `"format": "prismnote"` and a `documents` array, is rejected with an error. The open workspace is left untouched.
- A file whose `version` is higher than the reader's is rejected with a message to update FlowOra.
- Inside a valid file, every value is checked. Out-of-range numbers are clamped, unknown enum values fall back to defaults, and colours must match the grammar above.
- Elements that cannot be repaired (no id, unknown type, duplicate id) are skipped and reported. Attachments to elements that do not exist are removed and the line keeps its free end point.
- Unknown fields are ignored, so files from later minor revisions still open.

## Versioning and migration

`version` is bumped when a change would make older readers misread a file. To change the format:

1. Increase `FORMAT_VERSION` in `src/project/format.ts`.
2. Add a step to `MIGRATIONS`, keyed by the version it upgrades from:

   ```ts
   MIGRATIONS[1] = (file) => ({ ...file, /* reshape v1 into v2 */ });
   ```

3. Add a test in `tests/project.test.ts` that opens a file in the old shape.

On load, steps run in order from the file's version up to the current one, then the result goes through the normal validation. Additive changes (a new optional field with a safe default) do not need a version bump.
