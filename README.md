# MD Reader

A small Markdown reader and editor for Windows 11 with three views (Raw, Split, Preview), all of them editable. It works offline.

## Features

- **Raw**: source editor with syntax highlighting, undo and search.
- **Split**: source and preview side by side, with a movable divider and synchronized scrolling.
- **Preview**: editable rendered document: headings, paragraphs, emphasis, links, lists, task lists, quotes, code blocks, tables, images and rules.
- Only the block you change in the preview is rewritten; everything else keeps its original formatting.
- Encoding (UTF-8 with or without BOM, UTF-16, legacy ANSI) and line endings are preserved. Saving an unchanged document leaves the file byte for byte as it was.
- A file whose encoding cannot be detected safely is opened read-only.
- Atomic save, warnings for unsaved text and for changes made by other programs.
- Drag and drop a Markdown or text file onto the window to open it.
- Line formats are not applied to code blocks, tables or frontmatter.
- Light and dark theme following Windows.

Blocks that cannot be edited safely in the preview (raw HTML, frontmatter, footnotes and similar) are shown read-only there. Their **Source** button (or F2) edits the block source.

## Requirements

- Windows 11 (x64) with the WebView2 runtime
- To run: .NET 9 Desktop Runtime
- To build: .NET 9 SDK and Node.js 22 (npm warns about engines below 22.12)

## Build

Run in PowerShell from the repository root:

```powershell
powershell -ExecutionPolicy Bypass -File .\build.ps1
```

This bundles the web interface, runs the unit and script tests, and replaces `dist\` with a Release build.

## Install and uninstall

```powershell
powershell -ExecutionPolicy Bypass -File .\install.ps1
powershell -ExecutionPolicy Bypass -File .\uninstall.ps1
```

`install.ps1` installs the contents of `dist\` for the current user into `%LOCALAPPDATA%\Programs\md-reader`, adds a Start menu shortcut and registers MD Reader for `.md` and `.markdown` files. No administrator rights are needed. `uninstall.ps1` removes the application and restores the previous association.

Close the application before running `build.ps1`, `install.ps1` or `uninstall.ps1`. Build and install copy into a temporary folder first and swap it in, so a failure keeps the previous version.

### Making MD Reader the default

Windows protects your own choice of default program, and a script cannot change it. If another program still opens these files, `install.ps1` prints a warning and opens the Settings page. There:

1. Select the `.md` file type and choose **MD Reader**.
2. Do the same for `.markdown`.

Alternatively, right-click a file in Explorer, choose **Open with** > **Choose another app**, select **MD Reader** and set it to be used always.

## Shortcuts

| Keys | Action |
| --- | --- |
| Ctrl+N, Ctrl+O | New, open |
| Ctrl+S, Ctrl+Shift+S | Save, save as |
| Ctrl+1, Ctrl+2, Ctrl+3 | Raw, Split, Preview |
| Ctrl+B, Ctrl+I, Ctrl+K | Bold, italic, link |
| Ctrl+F | Search in the source |
| F2 | Edit the source of the current preview block |
| Ctrl+click, Ctrl+Enter | Open a link |

## Recovered text

If the preview process stops for good while there is unsaved text, a copy is written to `%LOCALAPPDATA%\md-reader\recovery` as `<name>-<date>-<time>.md`, and the message shows its path. Neither the application nor `uninstall.ps1` deletes these files; remove them yourself once you no longer need them.

If the editor only stops answering for a while, saving and closing are cancelled with a message and nothing is discarded.

## Tests

```powershell
cd ui; npm ci; npm test; cd ..                  # preservation, preview editing, sanitizing
dotnet test tests\MdReader.Core.Tests           # encoding, line endings, saving, input validation
powershell -ExecutionPolicy Bypass -File tests\deploy.tests.ps1   # the folder swap used by build and install
node e2e\smoke.mjs                              # end to end, drives dist\
node e2e\editing.mjs
node e2e\dialogs.mjs
node e2e\recovery.mjs
```

The end-to-end scripts are not part of `build.ps1`. They open windows and need a build in `dist\`.

## Layout

- `ui/` web interface (CodeMirror 6, markdown-it, DOMPurify), bundled locally with esbuild
- `src/MdReader.Core/` file handling, saving rules, input validation
- `src/MdReader.App/` WPF window hosting WebView2
- `tools/` helper scripts for installation

## Security

Documents are treated as untrusted: the preview is sanitized under a strict content security policy, only `http`, `https` and `mailto` links open (in the system browser), images load only from the document's own folder and its subfolders (up to 50 MB, never through symbolic links or junctions), and remote images are never fetched.

## Known limitations

- Files larger than 20 MB are not opened.
- Images referenced with `../`, by absolute or remote address, or through a link or junction are not shown.
- Blocks containing a link reference definition can only be edited as source.
- If the page hangs permanently without crashing, saving and closing stay cancelled; ending the process loses the changes made after the last save.
- Links to other local files and to in-page anchors do not open.
- In the preview, Backspace at the start of a block does not join it with the previous one.
