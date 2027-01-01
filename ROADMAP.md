# Melani roadmap

Melani is a local-first workspace for writing, research, notes and presentations.
Markdown stays the internal format and the default file type. A writer can collect
sources, draft a chapter, send an editable Word copy to a reviewer and present
the main ideas without putting their research notes in the published files.

## Current capabilities

The sections below describe the application by workflow. Release numbers
are generated from commits. See the [user guide](docs/guide.md) for instructions
and the [release checklist](REVIEW.md) for outstanding platform checks.

### Recovery and related notes

Library backups support previews and transactional restore. [Detailed backups](docs/recovery.md) preserve reviews, checkpoints, branches, history, reader annotations and personal words. Related Markdown files open
beside the draft and have their own history. Selection annotations remain
available for feedback about a passage.

### How related files work

Given a project folder containing the following files, opening
`document1.md` shows **research**, **interview with Maria** and **review.v2**
in the related notes panel.

```text
document1.md
document1.research.md
document1.interview with Maria.md
document1.review.v2.md
document10.md
```

Match the full stem, a literal dot, a nonempty free-form label and the final
`.md` in the same folder. Respect filesystem naming rules. Melani suggests the longest matching
stem. Writers can pin or dismiss it in Related notes. For example, adding `document1.review.md` makes it a possible
parent of `document1.review.v2.md`. Desktop file renames preview related
filenames and collisions. Including related files requires explicit opt-in.

Use the same convention in the browser and Android library within a project.
Keep notes out of exports by default. For assistant requests, let the writer
select individual notes, preview exactly what will be sent and remove any
item before sending. A filename match alone grants no assistant access.

### Quick notes and offline use

- Open a dedicated Notes view directly into quick capture. Save an untitled
  local draft immediately, derive its title from the first line and let the
  writer file it into a project or attach it to an existing document later.
- Notes supports search, pins, tags, checklists, daily notes, wiki links and
  backlinks. Rename previews matching quick-note references and can update
  unambiguous links in the same local transaction.
- Install the browser edition for offline use. Browser imports work on independent local copies.

### Document exchange and project tools

All editions export Word (.docx), ODT and HTML. Desktop also exports PDF.
Browser and Android use the print dialog for PDF where available. Test
headings, lists, tables, images, links, Unicode and page breaks with sample
documents. Check exported files in Word and LibreOffice.

Local DOCX and ODT import previews Markdown and creates an independent
copy with its own history. Reimport creates another copy. The import preview compares the conversion
with the open draft or a saved Markdown revision.

Desktop history optionally compares local Git commits, saved revisions and
the current draft. Recovery remains available without Git.

### Presentations and distribution

Markdown decks now support live preview, presenter mode, speaker notes and
local PPTX import into independent copies. Writers can preview a split by
heading level and create a separate Markdown deck. PowerPoint export includes notes
only on request. Slide PDFs omit notes and use desktop export or browser and Android print.

- Verify exported slides in PowerPoint and LibreOffice, including image
  placement, long titles and speaker notes.
- Enable the opt-in update feeds when desktop signing and notarisation are configured.

### Knowledge management

Workspace search spans Markdown files, open drafts and quick notes. Explore
tags, wiki links, backlinks, unlinked mentions and the local graph. Templates
start new documents or notes.

### Writing and productivity

Writing tools include a navigable outline, word targets, reading statistics,
focus and typewriter modes. History compares saved revisions with each other
or the current draft. Android supports document and slide PDF printing.

## Writing workflows

Markdown stays portable and the interface uses Etesian controls.

### Writing and publishing

The outline can be pinned beside the editor, folded and reordered by section.
Optional typography, page margins, line spacing and paragraph spacing apply
to the document view and exports. Writing insights show sentence length,
estimated English reading grade, repeated words and recent revision activity.

Table tools insert, remove, reorder and align Markdown table rows and columns.
Worksheet JSON and HTML preserve fixed column widths and horizontal merges. Markdown exports use a rectangular table.

Document images can be linked or embedded, resized, captioned, aligned,
replaced and removed from Markdown without deleting the underlying asset.

Workspace replacement previews literal and regular-expression changes with
case sensitivity, per-match selection and group undo. Document edits are
staged in tabs. Quick notes use a separate transactional update.

Writing tools support inserting, editing and reusing Markdown footnotes and
citations. Import BibTeX or RIS and format entries offline. Document exports group citations in a bibliography.

EPUB export supports book metadata, cover art, an optional title page,
heading depth and a separate reader navigation document.

### Knowledge management

Writing tools edit typed YAML properties. Workspace collections save filters
by property, tag and project folder on the local device.

Workspace tasks include a draggable Kanban board and a calendar with daily
notes, deadlines and scheduled work. Both update Markdown checklists.

Graph navigation supports back and forward, text and tag filtering, and
separate views of backlinks, outgoing links and unlinked mentions.

Workspace supports saved searches and starred documents and notes. The
desktop file tree pins folders and the outline bookmarks sections.

Wiki links navigate to documents, headings and marked paragraphs. Read-only
text embeds display one level of referenced content in rich and split views.
Exports keep the original references.

### Long-form projects

Workspace → Book stores order, parts, styles and export settings in
`book.yaml`. Drag chapters, preview the combined manuscript and track a
word goal. Character, location and research templates support planning.
Compile selected chapters to PDF, DOCX, ODT or EPUB. Research and related
notes are excluded by default.

### Editing and review

Review tracks net changes against an accepted baseline. It supports
threaded selection comments, reviewer names, recorded decisions and portable review packages. Workspace →
Compare offers named checkpoints, alternative text branches, document
comparisons and three-way merges into a new draft. Desktop users can
include local Git revisions, manage local branches and commit a single tracked document.

### Presentation authoring

Slide thumbnails support dragging and keyboard reordering. Themes, layouts
and reusable slide templates use portable Markdown. The presentation timer
and speaker notes stay on the presenter screen when a separate audience
window is open. Bar charts and process diagrams retain their source during
direct PowerPoint round trips. Verify edits in third-party applications
against the [format matrix](docs/compatibility.md).

### Writing aids and extensions

The command palette supports custom shortcuts. The rich editor previews
Mermaid and LaTeX. Document exports embed rendered previews as images. Spelling supports US English and Greek with automatic selection and a local personal dictionary.

The PDF and scan reader provides page notes, bookmarks, excerpt comments, annotated PDF downloads, text extraction and
multi-page offline OCR in Greek and English. Local [command packs](docs/extensions.md) extend the palette
with templates and permissioned WebAssembly transformations in dedicated workers. Private Markdown workspaces support rich editing, encrypted downloads, optional encrypted history and idle locking.

## Writing assistants

[Assistant profiles](docs/assistants.md) support on-device writing, direct API providers and desktop CLI tools including Codex. Writing review supports saved workflows and comparison across assistants. Local usage estimates can warn about a monthly budget.

Ollama, Claude API, OpenAI API, OpenAI-compatible servers, Claude Code and Hermes CLI use the existing
project permissions. The assistant menu and note preview identify the model.
The composer supports custom suggestions and editable annotation requests.
Read-only editor tools enforce the same operation list for HTTP and MCP calls.
Independent CLI permissions remain outside Melani.

Profiles support assistant roles and project instructions. Optional edit previews let writers review each proposal. Ollama can report model details and rank passages from the active draft or project using a separate embedding model. Users can select sources, refresh changed documents and compare terminology and writing statistics across a project.

## Local workflows

Saved collections offer tables, dashboards and canvases. The planner handles recurring tasks and reminders. The writing tools combine templates, insertable blocks, focus and typewriter modes, local grammar suggestions and export styles. Presentations have reusable colour and layout designs, a chart editor and live WebM recording where supported. See the [workflow guide](docs/guide.md).

## Additional local workflows

The [guide](docs/guide.md#worksheets-and-letters) covers worksheets, mail merge, section layouts, numbering, indexes, project kits and local Git operations. The [assistant guide](docs/assistants.md) covers project sources, model management and review. External copy retention is opt-in per project. The interface includes Greek and German translations.

## v1.0 · Release readiness

Verify packaged applications across supported platforms, including accessibility,
offline use, upgrades, recovery and large projects. The [format matrix](docs/compatibility.md)
records verified conversions and remaining native application checks.

## Research, portability and extensions

[Studio and project transfer](docs/guide.md#studio-and-project-transfer) cover sources, attachments, timelines, scene organisation, translation and portable archives. Home combines search and progress. Capture tools cover local speech, handwriting and direct transfers. Android adds a quick note widget and camera input. Desktop can use a portable profile. [Extension commands](docs/extensions.md) support imports, exports, proposed edits and workspace views. Users can create local rules separately.

## Deferred decisions

The built browser version supports optional read-only OneDrive imports with a deployment-specific Microsoft app registration. Remote write-back and managed synchronisation are outside the local workflow.
Managed sync, accounts, hosted storage and collaboration remain separate
commercial product decisions. The same applies to team administration,
managed AI, hosted backups, publishing and enterprise integrations. Review
licensing separately before developing proprietary services. No cloud provider or new backend is required
for the planned local workflows.

## Deferred · KlainMainLang prototype

Reuse the Quasar and Etesian interface. Keep relationship matching, conversion,
search and slide parsing in shared TypeScript. Isolate filesystem access,
native dialogs, printing and updates behind platform adapters. Exercise the
same open, save, restore and export fixtures against both desktop hosts.
