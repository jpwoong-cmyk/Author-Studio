$origin = Read-Host 'Enter your GitHub Pages origin (example https://username.github.io, no repository path)'
if ($origin -notmatch '^https://[a-zA-Z0-9.-]+\.github\.io$') { throw 'Enter a valid GitHub Pages origin without a path.' }
[Environment]::SetEnvironmentVariable('OLLAMA_ORIGINS', $origin, 'User')
[Environment]::SetEnvironmentVariable('OLLAMA_HOST', '127.0.0.1:11434', 'User')
[Environment]::SetEnvironmentVariable('OLLAMA_NO_CLOUD', '1', 'User')
Write-Host 'Quit Ollama completely from the system tray, then reopen it. Refresh Author Studio.'
Write-Host 'Only authorize a trusted origin. All repositories on that origin share this permission.'
