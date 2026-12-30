# Desktop assistant guide

AI starts disabled. Open **Settings → Assistants**, enable the provider types you want and add named profiles. Create separate profiles for servers or accounts with different sharing rules.

| Provider | Setup |
| --- | --- |
| Ollama | Start the local server, enter its base URL and choose an installed model that supports tool calls. |
| OpenAI-compatible API | Enter the API base URL, model ID and any required session key. Check whether the endpoint forwards requests. |
| Claude Code | Install and authenticate the CLI separately. Set the command or binary path and optionally a profile-specific configuration directory. |
| Hermes CLI | Configure the CLI and its MCP server integration before using it. CLI permissions are managed outside Melani. |

Use **Test connection** before sharing a document. HTTP model discovery does not send your document. An unlisted model can still work. Keys must be entered again after restarting.

## Review a passage

1. Open the project, select a passage and choose **Note for assistant**. Write the specific question.
2. Choose the assistant and check its project connection. For advice only, enable **Read-only editor tools**. It restricts all Melani tool handlers. It cannot restrict an independent CLI or a provider's retention policy.
3. Choose **Preview note request**. Check the draft prompt, model and destination. For extra sources choose **Send with notes…** and select only the related notes you intend to attach.
4. Send when ready. **Stop assistant** cancels the active request. Check any edits applied before cancellation. **Undo last assistant edit** is available while the current document still matches that edit. For older changes use history.

In an empty conversation, choose **Edit suggestions** to store reusable prompts. Keep confidential extracts out of these settings. Project access also permits reads through the available tools, independently of the notes you attached. Disconnect assistants that should no longer have access.

If streaming fails, verify the address, model, credentials and tool support. Start a new conversation after changing accounts. A local endpoint label identifies the address contacted by Melani and cannot guarantee what the server does next.
