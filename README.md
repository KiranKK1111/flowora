# FlowOra

A lightweight Windows desktop workspace that combines a notepad, a language-aware code editor and a diagramming board.

![A software architecture diagram on the FlowOra board, with the component library beside it](docs/screenshots/board.png)

- **Notes**: Markdown and plain text with formatting tools, line numbers and a live preview.
- **Code**: syntax highlighting for 50+ languages, detected from the file name, with folding, find and replace, bracket pairing and per-file encoding and line endings.
- **Board**: an infinite canvas with shapes, connectors that stay attached, freehand drawing, sticky notes, components, ten templates, and PNG, SVG and PDF export.

Ordinary files stay ordinary files. A whole workspace can be saved as a `.prismnote` project, and unsaved work is kept as drafts so nothing is lost.

Built with Tauri 2, React, TypeScript and CodeMirror 6. Everything works offline.

## Screenshots

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/screenshots/code.png" alt="A TypeScript file open in the code editor">
      <b>Code.</b> The language is picked up from the file name, and every file type has its own icon in the tabs and sidebar.
    </td>
    <td width="50%" valign="top">
      <img src="docs/screenshots/notes.png" alt="A Markdown note with its live preview, in the light theme">
      <b>Notes.</b> Write Markdown on the left and read it on the right. Shown here in the light theme.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/screenshots/split.png" alt="Python code beside a board that explains binary search">
      <b>Side by side.</b> Keep a file and the board that explains it in view together. Selected code can be sent to the board as a highlighted card.
    </td>
    <td width="50%" valign="top">
      <img src="docs/screenshots/styling.png" alt="A flowchart with one shape selected and the style panel open">
      <b>Styling.</b> Select anything to change its colours, line style and text. Connectors follow their shapes when you move them.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/screenshots/templates.png" alt="The template gallery with ten diagram templates">
      <b>Templates.</b> Ten starting points, from flowcharts to microservice architectures. Everything in them stays editable.
    </td>
    <td width="50%" valign="top">
      <b>Download.</b> Every commit is built on GitHub: open the latest run under <a href="https://github.com/KiranKK1111/flowora/actions">Actions</a> and download the <code>FlowOra-windows</code> artifact. Tagged versions also appear on the <a href="https://github.com/KiranKK1111/flowora/releases">Releases</a> page.
    </td>
  </tr>
</table>

## Install

Download `FlowOra_<version>_x64-setup.exe` from the [Releases](https://github.com/KiranKK1111/flowora/releases) page and run it.

<img src="docs/screenshots/installer.png" alt="The FlowOra installer's welcome page" width="480">

- Installs for the current user, so no administrator rights are needed.
- Adds FlowOra to the Start menu and registers `.prismnote` files, so they open with a double-click.
- Installs the Microsoft WebView2 runtime if the PC does not have it yet (Windows 11 and most Windows 10 PCs already do).
- Uninstall from **Settings > Apps**, like any other program.

The installer is not code-signed yet, so Windows SmartScreen may say it "protected your PC". Choose **More info**, then **Run anyway**.

## Requirements

- Windows 10 or 11 with the WebView2 runtime (included in Windows 11)
- Node.js 18 or later
- Rust (stable) with the MSVC toolchain

## Run and build

```powershell
npm install
npm run app:dev      # run the desktop app with hot reload
npm run app:build    # build the app and the installer
```

The installer is written to `src-tauri/target/release/bundle/nsis/`. It installs per user, registers `.prismnote` as a FlowOra file type and adds a Start menu entry. Double-clicking a `.prismnote` file opens it; if FlowOra is already running, the file opens in that window.

The installer's artwork lives in `src-tauri/installer/` and is drawn by `scripts/installer-art.html`. After changing the design, run `python scripts/make-installer-art.py` to render the bitmaps again.

On machines with little free memory, cap the number of parallel Rust compile jobs: `$env:CARGO_BUILD_JOBS = '4'`.

## Builds on GitHub

The workflow in `.github/workflows/build.yml` runs on every push and pull request. It runs the unit and native tests, builds the app, and keeps two files as the **FlowOra-windows** artifact on the run's page:

- `FlowOra_<version>_x64-setup.exe`: the installer
- `FlowOra-portable.exe`: the app on its own, no install needed

To publish a release that anyone can download, push a version tag:

```powershell
git tag v1.0.0
git push origin v1.0.0
```

The same two files are attached to a release named after the tag. The builds are not code-signed, so Windows SmartScreen warns the first time the installer is run.

## Tests

```powershell
npm test             # unit tests (Vitest): languages, project format, board logic, documents
npm run test:rust    # native file handling: encodings, line endings, atomic writes
npm run test:e2e -- --exe src-tauri/target/release/flowora.exe
```

The end-to-end suite starts the real application, drives it with mouse and keyboard input through the WebView2 debugging port, and checks results on screen and on disk. It needs Python with `pip install playwright`. The debugging port is only opened when the `FLOWORA_E2E_PORT` environment variable is set.

The test window is kept off screen and unfocused so a run does not interrupt you (pass `--visible` to watch it). Test runs use their own drafts folder and put your settings back when they finish.

## Project layout

```
src/
  app/         window shell: title bar, tabs, sidebar, status bar, dialogs, shortcuts
  state/       the app store and persisted settings
  documents/   creating, opening, saving and closing documents and projects; drafts
  editor/      CodeMirror setup, buffers, find and replace, Markdown tools and preview
  languages/   language registry, detection, file-type icons
  board/       canvas engine: model, geometry, connectors, interaction, rendering, export
  library/     components and templates, written with a small drawing vocabulary
  project/     the .prismnote reader and writer
  files/       the only module that talks to the native filesystem
  theme/       design tokens for the dark and light themes
  ui/          shared controls: popover, menu, dialog, tooltip
src-tauri/     Rust shell: file access, draft storage, launch files, single instance
tests/         unit tests
e2e/           end-to-end tests against the desktop app
docs/          the .prismnote format
```

## Extending

Each of these is one registration; nothing else in the app has to change.

- **A language**: add an entry in `src/languages/registry.ts`, or call `registerLanguage()`.
- **A shape**: `registerShape()` in `src/board/shapes.ts`. Hit-testing, connectors and export work from the outline you provide.
- **A component**: `registerComponent()` in `src/library/components.ts`.
- **A template**: `registerTemplate()` in `src/library/templates.ts`.

The project file format and how to version it are described in [docs/prismnote-format.md](docs/prismnote-format.md).

## Drafts

Unsaved work is never lost. As you type or draw, FlowOra writes drafts to its data folder (`%APPDATA%\app.flowora.desktop\drafts`), and brings everything back the next time it starts, whether it was closed normally, crashed, or the power went out.

- Unsaved notes, boards and unsaved edits to files are all kept. The file on disk is not touched until you save.
- A draft goes away only when you save the document, or close it and choose **Close without saving**.
- A saved, unchanged file needs no draft; it is simply reopened from where it lives.
- The status bar shows **Draft saved** while a document has unsaved work.
- To be asked about unsaved work when closing instead, turn off **Keep unsaved work when FlowOra closes** in Settings. Drafts still protect against crashes.

## Notes on behaviour

- Files are written to a temporary sibling and renamed into place, so a failed save never leaves a half-written file.
- Encoding (UTF-8, UTF-16, Windows-1252), byte-order mark and line endings are detected on open and preserved on save.
- Nothing is written without a save, and nothing unsaved is closed without asking.
- PDF export embeds the board as a lossless image at the chosen resolution. SVG export keeps text as text and embeds the fonts.

File-type icons are from [Material Icon Theme](https://github.com/material-extensions/vscode-material-icon-theme) (MIT).
