# Author Studio v2.0
Static GitHub Pages edition. No Python or npm required.

1. Upload the contents of this ZIP to your repository root. In Settings > Pages choose Deploy from a branch, main, / (root).
2. On Windows, open PowerShell in the extracted folder and run `powershell -ExecutionPolicy Bypass -File .\setup\configure-ollama.ps1`. Enter your Pages origin (e.g. https://username.github.io, not the repository path). This replaces your user-level Ollama origin configuration and enables loopback-only and no-cloud settings on supported Ollama versions. Quit Ollama fully and restart it. Use locally downloaded models only.
3. Open the Pages site in Chrome or Edge, allow local network access if requested, and refresh Models. Browser policies may still block the connection; if so, serve these same static files locally using a trusted local static server. No cloud proxy is included.
4. Select an installed model or pull a local model. Write, generate, revise and accept. Review character profiles for accuracy. Unload releases model memory, not disk storage.

Storage: IndexedDB, scoped to browser profile, origin and repository path. Export project JSON regularly; clearing site data can erase your work. Import v1 project JSON via Project settings. Raw v1 studio.json is not directly supported. Avoid simultaneous editing in multiple tabs. GitHub stores only code; never commit manuscripts or backups. A public Pages origin is shared by all repositories under the same account; only authorize an origin you trust. Hosted code updates can access browser data, so review changes. No external analytics or libraries are included. Model pulls require internet. The PWA caches static files only, not Ollama requests. Browser installation and offline behavior depend on browser support. Model behavior varies.

Testing: JavaScript syntax and static file checks; live browser/Ollama integration not verified. Character extraction and long-context writing depend on selected model.
