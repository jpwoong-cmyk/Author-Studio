# Author Studio 2.4.1

Chat with AI 01 accepts natural language replies. Generate profile sends saved conversation and unsent notes to AI 02 in batches for preview. Write into profile sends your instruction to AI 01, then AI 02 uses the latest six messages to populate unlocked fields immediately. Auto-fill is optional per character and off by default. It applies author-confirmed details from the last six messages after chat. AI 01 sees the latest twelve messages and the approved profile. Use Generate for older context. Review the results. A single undo is available until conflicting edits. If extraction fails, chat is saved. Use an Ollama version and AI 02 model supporting structured outputs.

# Author Studio 2.4 — Character Workshop

Export each current project before replacing the GitHub Pages root files. Keep the same URL and browser profile. Existing profiles remain as baseline facts. Their older automatically appended notes have no source dates, so review them manually for future spoilers.

Choose Stheno as AI 01 and a JSON-capable model as AI 02. In Characters, add a character with a name or working name. Describe them, respond to questions, review proposed replacements and apply selected fields. Unchecked suggestions are discarded on apply. Lock fixed details. Manual edits save automatically. Enter aliases separated by commas. Chat history persists in project backups.  AI 02 handles structured output in 2.4.1.

Writing desk defaults to Creative. Any autonomy option is prompt guidance. Names and aliases in scene directions prioritise relevant profiles. Context is limited. Profiles are global to a novel. Accepted history is ordered through the target chapter, with up to three recent observations per character. Keep future plot secrets in author-only wiki entries.

With auto sync enabled, AI 02 extracts observations after acceptance. Discovered names appear as provisional profiles. Review uncertain references in the cast list. A unique first name can match an existing full name. For unrelated people with similar names use distinct full names and check suggestions. Relationships are textual observations. History notes can be corrected or removed. Editing passage text invalidates its observations. Deletion removes its history. Run Sync to rebuild from accepted passages. Rebuilding replaces custom observation edits. Discovered profiles without relevant history stay out of prompts until promoted or edited.

The tests use simulated model responses and browser controls. No local model weights are included.

# Author Studio 2.3

Choose Whole chapter or Section within a chapter on the Writing desk. Titles identify chapters, so use unique titles. Existing text is retained. Accepting a section keeps the parent selected. Blank section names receive a number. At a chapter boundary, the move arrow moves the entire chapter. Existing passages stay in their original order on upgrade. Edit a passage to set its chapter and optional section title. JSON restores the structure and Markdown uses nested headings.

# Author Studio 2.2.1

Set Novel genre above Chapter / section in the Writing desk. It saves automatically for the selected novel and accompanies writing, revision and review prompts.

# Author Studio 2.2

Export project saves one novel including its current working draft, review and revisions, accepted passages, profiles, genre, canon, wiki and a copy of global generation preferences. Import project opens a separate copy. Choose Cancel on the settings question to keep existing global preferences. Model files are separate. Markdown exports only the accepted story. Acceptance starts a fresh draft and clears its working history.

Story wiki autosaves.  Title matching uses the chapter, direction, draft, revision prompt and last two passages. Priority articles go first. The wiki excerpt budget is 60% of the context window number measured in characters, capped at 6000. Long entries can crowd out later entries. Author-only articles are excluded from prompt assembly but included in backups. Keep key rules in the story bible. The preview shows wiki text only.

To upgrade, export a backup and replace the files at your existing Pages root. Keep the same browser profile and site path. The previous setup instructions below still apply.

# Author Studio v2.1 — AI Team Edition

Static GitHub Pages application. No Python, npm, cloud AI API key or hosted database is required.

## Upgrade from v2.0

1. Extract this ZIP. Upload its **contents** to the root of your existing Author-Studio repository. Replace the existing application files, including index.html, app.js, styles.css, sw.js, manifest.json and storage.js. Commit to the same branch already used by GitHub Pages. Keep .nojekyll.
2. Wait for GitHub Pages to redeploy, then reload the website. If the old version is still shown, close all Author Studio tabs and reopen the same URL; if necessary, unregister only the old service worker from browser developer tools and reload. **Do not clear site data**, since it includes your novels.
3. Existing v2.0 IndexedDB projects and selected model are retained when you use the same browser profile, website origin and repository path. AI 01 inherits your old selected model. AI 02 defaults to the same model until independently assigned.
4. Make a project JSON export before upgrading. This release keeps your project schema and adds default values for missing model/review settings.

## First-time Ollama connection

If v2.0 already connects to Ollama, you don't normally need to run the setup script again.

Otherwise, on your Windows PC open PowerShell in the extracted folder and run:

```powershell
powershell -ExecutionPolicy Bypass -File .\setup\configure-ollama.ps1
```

Enter your exact GitHub Pages origin, e.g. https://username.github.io (not its repository path). This replaces your user-level Ollama origin configuration and enables loopback and no-cloud settings on supporting Ollama versions. Quit Ollama fully and restart. Open GitHub Pages in Chrome or Edge and allow local-network access if prompted. If the browser refuses the connection, serve the same files locally using a trusted static server. No cloud relay is included.

## AI Team

Open **Models & AI team** and choose AI 01 and AI 02 independently from your installed models. AI 02 can also use the same model as AI 01.

- **AI 01 — Narrator:** generate a new passage, or revise a working draft according to your revision prompt.
- **AI 02 — Editor & archivist:** review the working passage, revise manually if requested, and automatically extract character profiles when you accept a passage (when automatic character sync is enabled in Project settings).
- **Review draft:** the AI 02 review is separate from the manuscript. Click **Use review as revision instructions** if you agree, and choose the model to apply the revision. A review never automatically overwrites the working text.
- **Automatic review:** optional checkbox in Models. If enabled, AI 02 reviews the draft following a successful generation or revision.
- **Accept:** commits the narrative, then uses AI 02 for character sync. Review extracted facts before relying on them.

Requests are sequential in this studio, not concurrent. The default is to request model release after each AI task (Ollama keep_alive: 0). Turn it off to retain a model for up to five minutes, or manually unload either assigned model. Unloading releases memory; it does not delete model files. Model residency depends on Ollama scheduling and other applications. A model's load size, context and speed depend on quantization and available memory.

## Model discovery and pulling

The Models tab includes all models reported by your local Ollama installation. Filter by name, and assign any installed model to one or both roles.

### Pull any compatible tag

Enter a supported Ollama model tag, for example `qwen2.5:7b`. Or enter a Hugging Face GGUF reference, e.g. `hf.co/owner/repository:Q4_K_M` (replace owner/repository with a real model repository). A plain Hugging Face repository URL is also accepted. Use a compatible local model, not a cloud-only model.

Press **Pull model**. Ollama downloads the files on your PC and the installed model list is refreshed. Then assign the model to AI 01 or AI 02. **Stop download request** aborts the browser request; Ollama may continue or retain some layers, so refresh installed models afterwards.

Model pulling can use multiple gigabytes of disk space. Check the model card and license before downloading. Not every GGUF repository or architecture works in every Ollama version. For custom model files, you may need to import them into Ollama separately first.

### Find models

- **Ollama catalogue:** the Models tab links to the current official Ollama catalogue. Enter any tag from it. The embedded starter tags are examples, not the complete catalogue.
- **Hugging Face discovery:** enter a model name or leave the search empty to explore popular public GGUF repositories. Search results come from the Hugging Face Hub API. Select the desired quantization (or repository default) and choose **Use pull tag**; then explicitly press Pull model. Model cards open on Hugging Face. If pagination is exposed by the API, Load more is available.
- If catalogue search fails due to networking, browser CORS or a service change, browse the official sites and paste the tag manually. Search results are not an exhaustive offline mirror of all model repositories. The app cannot guarantee a given repo has the selected quantization.
- If direct browser pulling fails, use `ollama pull <exact-model-tag>` in your desktop terminal and refresh the model list afterwards.

References:
- https://docs.ollama.com/api/pull
- https://docs.ollama.com/api/chat
- https://huggingface.co/docs/hub/en/ollama
- https://ollama.com/search

## Privacy and local backups

The writing interface calls your loopback Ollama service for inference. Only your explicitly entered model-catalogue search query is sent to Hugging Face; no manuscript, prompts, drafts or character profiles are sent to that catalogue. Model downloads require internet. Author Studio does not add a cloud inference service or analytics.

Use trusted local models, keep no-cloud mode enabled where supported, and verify the actual model origin and behavior. Public Pages code and all repositories on the same Pages origin share origin-level trust; review the source before running it and don't commit manuscripts or exported backups.

Novel data stays in IndexedDB in the browser profile. Clearing site data can delete the workspace; export backups regularly. The local database is shared across tabs of the same origin/path, so avoid simultaneous editing sessions.

## Tests and limitations

Run the dependency-free mock regression harness from this folder with Node.js:

```bash
node tests/workflow-test.cjs
```

Tests cover v2 settings migration, AI 01 generation, AI 02 review/revision, accepted passage and cast extraction, auto-review, local-save calls, arbitrary model-tag pulls, mock Hugging Face search and DOM ID validation. JavaScript syntax and archive integrity are checked as well.

The browser and the remote model catalogue are mocked in this test. Live GitHub Pages-to-Ollama connectivity, actual model downloads, browser catalogue CORS and generation quality must be verified on the user's PC. PWA installation depends on browser support. This release does not guarantee any model's response quality, model compatibility or memory fit.
