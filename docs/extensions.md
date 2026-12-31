# Writing a Melani command pack

Press **F1 → Manage extensions → Download example** or copy the [Writing pack](../src/assets/writing.json). Choose **Import command pack**, inspect its templates and select **Install commands**. The pack appears in the command palette and supports the same keyboard shortcut settings as built-in commands.

Open a document and run **Writing · Revision brief** to start an outline and list unfinished tasks. Select a passage and run **Writing · Excerpt card** to create a research note. Save the resulting draft where you want it. The original remains open.

## File format

A UTF-8 JSON file up to 64 KiB supplies one to twenty commands. Set `format` to `melani-commands-1`. Give the pack a unique `id` and a display `name`. Each entry in `commands` has its own unique `id`, a `label` and a Markdown `template`. Identifiers start with a lowercase ASCII letter and contain up to 48 lowercase letters, digits or hyphens. Names and labels have a 64-character limit.

~~~json
{
  "format": "melani-commands-1",
  "id": "journal",
  "name": "Journal",
  "commands": [
    {
      "id": "daily",
      "label": "Start a field entry",
      "template": "# Field entry · {{date}}\n\n## Location\n\n## Observations\n"
    }
  ]
}
~~~

| Placeholder | Value |
| --- | --- |
| `{{date}}` | Local date in YYYY-MM-DD form |
| `{{name}}` | Active tab filename |
| `{{selection}}` | Selected text, required when used |
| `{{document}}` | Full working Markdown, including unsaved text and metadata |
| `{{outline}}` | Headings as a nested list |
| `{{tasks}}` | Unchecked Markdown checklist items |
| `{{words}}` | Word count from Writing tools |

Substitution runs once. Output opens as ordinary editable Markdown with a size limit of two million characters including template overhead. A template using only literal text and the date works without an open document.

Packs have no executable hooks. They cannot call the host bridge or assistant APIs. As with imported Markdown, check links, embedded content and private text before sharing. Installed packs are stored in this profile. Keep the original JSON for backup. Disable a pack to hide its commands, or remove it to clear its shortcuts. Remove an old pack before installing a replacement with the same ID.

## Transform a draft

A command can include an optional `steps` array. For example, use `"template": "{{selection}}"` and `"steps": ["trim", "unique-lines", "sort-lines", "quote"]` for a sorted quotation list. Other operations are `uppercase` and `lowercase`.

Melani shows the operations before installation. A dedicated worker receives only the expanded text and the names of up to eight built-in operations. It stops after five seconds. Line operations accept at most 50,000 rows. Results open in a separate draft. Packs cannot supply executable JavaScript.
