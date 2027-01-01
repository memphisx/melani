# Release verification checklist

Use this checklist for each release candidate. Melani retains the original app ID and IndexedDB name for compatibility. This review covers code, packaging and functional tests. It does not certify every platform or assistant.

## Automated checks

The test suite includes a migration from a populated version 4 database,
a 500-chapter manuscript with cross-references, review exchange, local
command packs, backup rollback, reader annotations, PDF extraction and
offline English and Greek OCR. The browser install test loads the training data and source archive after
disconnecting. The LibreOffice checks use generated documents and slides.
See [compatibility](docs/compatibility.md) for what each check establishes.

## Additional release scenarios

- Reopen a downloaded encrypted workspace in a fresh profile. Use the wrong password and an altered copy. Check that private drafts remain outside scheduled backups.
- Recover the current draft from a scheduled ZIP and restore its library JSON. Check the seven-copy limit. Confirm portable preferences leave permissions unchanged.
- Review two disjoint assistant suggestions in both orders. Check overlapping edits and external changes. Test the real Ollama and LanguageTool endpoints using synthetic content.
- Check table, dashboard and canvas views with keyboard and touch. Test recurring deadlines on month boundaries.
- Present on a second display, record a short WebM and verify no speaker notes appear. Check the generated Office samples for running text and page numbers.

## Release checks

1. **Verify distribution.** The project and all three Etesian packages use AGPL-3.0-only. Check third-party notices and corresponding source before publishing. Browser builds include a source download. Verify the deployed archive matches each release and check GHCR package visibility. Test a clean install with a new contributor account and a clean hosted CI run with the automatic token.
2. **Protect saved work.** Desktop writes are serialised per resolved destination in one main process. Tests cover 24 competing writers and a simulated full disk during flush. A separate writer can still race the final check and replacement. Exercise network filesystems, disk-full errors, extended metadata, hard-link support and native quit with multiple dirty documents. Test note and history continuity across rename and first save.
3. **Review data retention.** API keys are session-only. Project indexing captures unopened text and Markdown files for history. Verify indexing exclusions before opening sensitive projects. Review discussions, branches and reader page notes live separately from automatic file history. Test their retention and export before clearing application data. Drafts and browser documents persist independently of version history. Recovery is best effort and depends on local storage availability.
4. **Exercise packaged apps.** Verify first launch, file dialogs, Unicode paths, folder watching, external edits, PDF export, dropped images, assistant opt-in and uninstall on each target. Cross-building an architecture does not run it. Verify [signing and notarisation](CONTRIBUTING.md#desktop-signing-and-native-arm64-checks) with the release identities. Verify icons and check existing desktop profiles on each platform.
5. **Expand integration coverage.** Playwright runs the production SPA and unpackaged Electron build. It exercises real editor transitions, split preview, undo, CRLF, tables, fenced code, recovery, downloads, competing browser edits and a real file save with an external conflict. Tests also cover book compilation, keyboard bindings, review exchange, branch merging, math, diagrams and spelling. Native file selection is stubbed. Firefox and WebKit now cover selected editor and conversion flows. Check Safari, raw HTML, front matter, streaming cancellation and undo after assistant edits.

The explorer now skips symlinks and special entries. New assistant opens use the same file list as quick-open, including its eight-level recursion limit. This costs a directory walk per new open. Consider a shared index if large folders become slow. New windows are denied, so provide an explicit external-link action if needed.

## Browser and KlainMainLang plan

**Static browser edition implemented.** The SPA uses a browser adapter, import and download controls, and an IndexedDB library. Data is local to the origin and browser profile. Optional browser assistants support on-device inference and compatible APIs. Check origin permissions and verify that browser keys expire with the session. Native CLI providers remain desktop-only. Exercise storage quotas and browser eviction before public hosting.

**Hosted services are deferred.** Keep storage and collaboration infrastructure separate from the local application.

**Port the host first.** The local [KlainMainLang](https://github.com/memphisx/KlainMainLang) checkout at a56667ca describes embedding a built Quasar SPA via `klain:webview` and `embedDir`. Its README reports macOS and Windows verification and compile-only Linux coverage. First prove open, edit, save, reopen and persistence across restarts on all three engines. Verify a stable storage origin, clipboard, CodeMirror selection and Milkdown composition. Implement HostBridge request/response and event subscriptions against src-shared/host-api.ts, with a browser fallback for dropped files. Run shared contract tests against each adapter.

Electron BrowserWindow, preload IPC, native dialogs, trash, custom image URLs and printToPDF require replacements. Prototype watching, subprocess streams and MCP transport separately before assuming Node library compatibility. Keep these optional. Embedding the Vue bundle preserves the existing UI as JavaScript. A full language rewrite would require separate work on the UI and editor dependencies. No cloud service or Klain runtime was added.

## Native smoke tests

Run the checks in [Contributing](CONTRIBUTING.md). Native package smoke tests use an isolated profile and exercise opening and saving a Unicode filename. Cross-built packages still require native testing. Rehearse [backup and recovery](docs/recovery.md) before upgrades.
