# Changelog

## Unreleased

### Changed

- The whole user interface is now in English instead of Hungarian, including dialogs, messages and the context menu.
- The application is now called MD Reader. Installing again replaces the Start menu shortcut that had the earlier name.

### Fixed

- Undo in the preview no longer drops the focus and the next keystroke.
- Retyping a task keeps its done state.
- Quotes and lists containing a link reference definition are edited as source, so the definition is not lost.
- Shift+Enter at the end of a line, and bold or italic text ending in punctuation, no longer discard what was typed.
- Saving and closing stop with a message when the editor does not answer, instead of using older text.
- The source button and checkboxes no longer act on outdated positions.
- Line formats leave code, tables and frontmatter alone and treat underlined headings as headings.
- Pictures next to a document in a drive root are shown.
- A crashing renderer is reloaded at most three times, keeping the text.
- Malformed messages from the page are ignored.
- An interrupted installation or build keeps the previous version and can be run again.

### Security

- Links and junctions below the document folder are never followed for pictures.
- Pictures are limited to 50 MB, and paths with control characters are rejected.
- Link tooltips always show the real address; links open with Ctrl+click only.
- Updated jsdom, a development dependency, to a version without known vulnerabilities.

## 1.0.0

- First version: Markdown reader and editor with source, split and preview views.
