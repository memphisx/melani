# Assistant guide

AI starts disabled. Open **Settings → Assistants**, enable the provider types you want and add named profiles. Create separate profiles for servers or accounts with different sharing rules.

| Provider | Setup |
| --- | --- |
| Ollama | Start the local server, enter its base URL and choose an installed model that supports tool calls. |
| OpenAI-compatible API | Enter the API base URL, model ID and any required session key. Check whether the endpoint forwards requests. |
| Claude Code | Install the official tool once. Choose **Sign in through Claude Code**. Advanced settings allow a custom installation or account directory. |
| Claude API | Enter your Anthropic API key and choose a model. Uses the Messages API. |
| Claude via OpenRouter | Choose **Claude API → Add → Claude provider → Claude via OpenRouter**. Enter an OpenRouter key and test the connection for Claude models. |
| ChatGPT via Codex | Desktop only. Install [Codex](https://developers.openai.com/codex/cli/) once. Under **OpenAI API → Add**, choose **OpenAI connection → Sign in with ChatGPT**. |
| OpenAI API | Enter your OpenAI API key and choose a model that supports Chat Completions and tools. |
| Hermes CLI | Configure the CLI and its MCP server integration before using it. CLI permissions are managed outside Melani. |

Use **Test connection** before sharing a document. HTTP model discovery does not send your document. An unlisted model can still work. Session keys must be entered again after restarting. See [Remember key](#more-ways-to-connect) for supported devices.

## Sign-in and costs

Choose your provider before entering credentials. Each route uses its own account. To change providers later, add a separate profile. Melani keeps sign-in inside Claude Code and does not import session tokens. See [Anthropic’s authentication rules](https://code.claude.com/docs/en/legal-and-compliance).

For **Claude via OpenRouter**, use an [OpenRouter API key](https://openrouter.ai/settings/keys). The preset shows only `anthropic/claude-` models. Saving it enables OpenRouter in your assistant list. OpenRouter receives the request and routes it to a model provider. Check pricing and data handling before sharing a draft. Claude subscriptions do not cover these calls. The general OpenRouter profile still offers its full model list.

**Using ChatGPT?** Select **Sign in with ChatGPT** and finish in your browser, or choose **Test connection** to check an existing login. Codex manages [authentication](https://developers.openai.com/codex/auth/) and shares its sign-in with other sessions. Saving the new profile enables Codex in the assistant list. Melani checks the sign-in method again before sending from this profile and blocks requests when Codex reports API key billing or an unknown method. Existing general Codex profiles retain their configured login method. Plan limits and any purchased extra usage apply. Codex can read files in the working directory during a session.

**Already paying for Claude?** Choose **Claude Code → Add**. Use **Installation guide** if you need the official tool. Choose **Sign in through Claude Code** and sign in with the account tied to your eligible plan in your browser. If you already use Claude Code, check its active account before sending. The connection test checks the installation. Melani cannot verify your allowance or remaining balance.

[Claude Code subscription limits](https://support.claude.com/en/articles/11145838-use-claude-code-with-your-pro-max-or-ultra-plan) apply. Paid extra usage can incur charges. A computer with `ANTHROPIC_API_KEY` configured can use API billing even after subscription sign-in. Melani asks for confirmation when it detects this setting before starting a conversation. Cancel if you only want to use your plan. Other account settings inside Claude Code can also affect billing.

**Prefer no installation?** Select **Claude API** or **OpenAI API**, enter a key from your provider account and check the billing settings for that account. On desktop, **Add → Get an API key** opens the provider console. **Test connection** requests the model list. Select a chat model with tool support and save. After restarting, edit the profile to enter the key again.

- Anthropic charges for [Claude API usage](https://platform.claude.com/docs/en/about-claude/pricing) separately. Any applicable API credits can offset those costs. Check the API account before relying on a plan allowance.
- [OpenAI handles API billing separately from ChatGPT](https://help.openai.com/en/articles/9039756-managing-billing-for-chatgpt-and-the-api-platform). ChatGPT sign-in does not authorise API calls in Melani.
- Hermes and custom servers use the provider configured by you or your administrator. Check its pricing and where it forwards data. Ollama running a local model uses your hardware. A remote or cloud model may incur fees.

A single message can generate several requests as the assistant reads documents or uses tools. Read-only mode limits editing, and usage charges still apply. Check provider spending controls and usage dashboards before sharing a large project.

## Review a passage

1. Open the project, select a passage and choose **Note for assistant**. Write the specific question.
2. Choose the assistant and check its project connection. For advice only, enable **Read-only editor tools**. It restricts all Melani tool handlers. It cannot restrict an independent CLI or a provider's retention policy.
3. Choose **Preview note request**. Check the draft prompt, model and destination. For extra sources choose **Send with notes…** and select only the related notes you intend to attach.
4. Send when ready. **Stop assistant** cancels the active request. Check any edits applied before cancellation. **Undo last assistant edit** is available while the current document still matches that edit. For older changes use history.

In an empty conversation, choose **Edit suggestions** to store reusable prompts. Keep confidential extracts out of these settings. Project access also permits reads through the available tools, independently of the notes you attached. Disconnect assistants that should no longer have access.

If streaming fails, verify the address, model, credentials and tool support. Start a new conversation after changing accounts. A local endpoint label identifies the address contacted by Melani and cannot guarantee what the server does next.

## Context and edits

Expand **Context and edits** after selecting an assistant. Set its role and project instructions. They are stored locally and prefixed to each outgoing message. Project instructions go to whichever assistant you use in that project. Leave secrets out. The token indicator estimates conversation text at four characters per token. It excludes attachments, tools and provider-side overhead. Ollama profiles can request reported capabilities and the model's maximum context, which can differ from the runtime configuration.

Turn on **Preview assistant edits** before sending a request to queue proposed Melani editor changes. Review the removed and inserted text and accept or reject individual proposals. An approved change updates the working draft. Save normally. Independent edits on the same original passage set can be reviewed in sequence. Overlapping edits and changes made outside the review invalidate the original proposal. Switching projects clears the queue. Preview mode leaves annotation resolution to the writer. Read-only mode still takes priority. Neither option controls external CLI actions.

**Semantic search** requires an embedding model installed in local Ollama on port 11434. Enter a model and query, then choose **Search draft**. This sends the active draft (up to 96,000 characters) and query to that loopback server. Melani ranks 1,500-character passages by cosine similarity and displays up to three. **Insert passage** adds a result to the composer. Review the destination before sending.

## Project search and index storage

On desktop, open a project, select **Search entire project** and run a semantic search. This sends the query and eligible Markdown passages, including unsaved changes in open files, to Ollama on `127.0.0.1:11434`. Project index exclusions apply. Melani caches file paths, content digests and vectors in local browser storage by project and model. Subsequent searches reuse unchanged entries. Treat this index as sensitive and choose **Clear project index** to remove it.

Review the ranked excerpts and insert the ones you want into the composer. Sending the message shares those excerpts with the selected assistant.

## Project review and local models

In **Project consistency**, enter comma-separated variants such as `email, e-mail, Email` to compare exact usage. Leave the field blank to compare sentence lengths and repeated words. This check runs locally. Select a result to open its source.

Background refresh is optional. When enabled, it updates changed project embeddings after edits while the assistant panel is active. Check selected sources and the destination assistant before asking a question with citations. Save a role as a persona to reuse it. Turn on **Preview assistant edits** to review proposed edits individually across documents.

With a local Ollama profile, inspect installed models and confirm downloads or removals. Downloads can require network access and substantial disk space. Stopping the wait may leave work running on the Ollama server. Confirming a model switch clears the current conversation. Copy any messages you need first.

## More ways to connect

Browser and Android users can enable assistants from Settings after setup. Only enable them on an installation you trust. Browsers require the provider to allow requests from the app origin. Android permits specific HTTPS services and model downloads. Desktop adds command-line providers. Codex runs installed Codex in an ephemeral read-only session. Review its sign-in and account usage limits, and share only projects the CLI can inspect.

Gemini, Groq, Mistral, OpenRouter and DeepSeek use provider-specific OpenAI-compatible endpoints. Choose a tool-capable chat model. Model and streaming support varies. Opening an Ollama or LM Studio profile checks the default loopback server. For named API providers, **Remember key** uses Electron safeStorage on supported desktops or Android Keystore on Android. Browser keys remain session-only. Edit and save the profile with remembering disabled to discard its stored key.

In the browser, select **Browser library → Enable offline use** and wait for **Ready offline** to save the editor and its inference runtime. For offline writing choose **On this device** and download a model. This requires significant bandwidth, RAM and browser cache space. Melani stores large model files in private site storage where supported. If the browser removes the files, select the download button again. Inference never starts a model download automatically. The suggested size uses reported browser memory where available. For HTTP providers set input and output rates in USD per million tokens and an optional monthly warning. Counts use response metadata where available and estimates otherwise. These UTC calendar-month totals exclude other applications, incomplete requests, CLI billing and provider-specific fees.

Under **Context and edits → Writing review**, select connected assistants, review the exact text and optional comparison draft or image, and enter one instruction per line. The next step receives the preceding answer. Each assistant starts independently. Only attach images to models that support vision. Save steps as a workflow. Remembered text is local to this project and included in subsequent writing reviews. Clear it to stop sharing it. Review output opens as a separate draft.
