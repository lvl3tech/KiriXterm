# KiriXterm

A modern SSH and terminal client for Windows. It has a calm "Graphite" look with dark and light themes and native
Windows window buttons (with Snap Layouts). It also imports your saved sessions from other apps in one click.


## What works in this first version

- **Tabs and split panes** (`Ctrl+Shift+D` splits the current tab into a second connection side by side) for SSH and local shells (PowerShell 7, Windows PowerShell, CMD, WSL, Git Bash are detected).
- **SSH** with password, private key, SSH agent (Windows OpenSSH agent) and keyboard-interactive / 2FA prompts.
  Host keys are checked trust-on-first-use, with a loud warning if a server's key changes.
- **Saved hosts** with groups, colours and search. Passwords are encrypted with Windows DPAPI (`safeStorage`), never plain text.
- **Import** from PuTTY/KiTTY (registry or `.reg`), MobaXterm (`MobaXterm.ini` / `.mxtsessions`), Tabby (`config.yaml`),
  OpenSSH (`~/.ssh/config`, with `Include`), WinSCP (`WinSCP.ini` or registry) and SecureCRT (session folder).
  You preview and tick what to import; duplicates are skipped; nothing in the other app is changed.
- **AI sidebar** (`Ctrl+Shift+A`):
  - Chat with Anthropic (Claude) or any OpenAI-compatible provider: OpenAI, DeepSeek, Kimi, GLM, Qwen (Alibaba), Ollama, or a custom URL.
    It can include the terminal selection or recent output, and every code block has **Insert** (types it into the active terminal
    without pressing Enter) and **Copy**. Nothing runs by itself. API keys are DPAPI-encrypted.
  - **Claude Code** and **Codex CLI** tabs run those agents in an embedded terminal (install them with npm first).
- **SFTP panel** (`Ctrl+Shift+F`) on the focused SSH tab's connection: browse, double-click to download, Upload button or
  drag files from Explorer, new folder.
- **Status bar** with connection count, the focused session's address and terminal size, and Split / SFTP / AI toggles.
- **Quick connect** palette (`Ctrl+K`), new local tab (`Ctrl+Shift+T`), close tab (`Ctrl+Shift+W`), next tab (`Ctrl+Tab`).

## Not yet

Port forwarding, more than two panes, SFTP rename/delete, jump hosts (imported but not used yet), serial/telnet/RDP connections
(imported and shown, but can't connect yet), snippets, settings screen, sync, Termius import, auto-update, code signing.

## Get the installer

Every push to `main` builds a Windows installer with GitHub Actions (`.github/workflows/build-windows.yml`).
Open the repo's **Actions** tab, pick the latest "Build Windows installer" run, and download **KiriXterm-Windows-Setup**
from Artifacts. Pushing a tag like `v0.2.0` also publishes it as a GitHub Release.
The installer isn't code-signed yet, so Windows SmartScreen will warn you: click "More info", then "Run anyway".

## Run from source on Windows

You only need Node.js 22 or newer. No Visual Studio or C++ tools are required: the terminal module (`node-pty`)
ships prebuilt Windows binaries.

```powershell
npm.cmd install        # in PowerShell use npm.cmd, or allow scripts once with:
                       #   Set-ExecutionPolicy -Scope CurrentUser RemoteSigned
npm.cmd run dev        # first run downloads Electron (~100 MB), then starts the app
npm.cmd test           # importer tests
npm.cmd run dist:win   # builds dist\KiriXterm-Setup-0.1.0.exe
```

If an earlier install failed, delete the `node_modules` folder first and run `npm.cmd install` again.

## Layout

```
src/main/          Electron main process: window, IPC, SSH (ssh2), local shells (node-pty), store, AI
src/main/importers One parser per app; pure functions, tested in test/importers.test.ts
src/preload/       The window.kiri API exposed to the UI (context isolation on, sandboxed)
src/renderer/      React UI: sidebar, tabs, xterm.js terminals, import dialog, AI panel
src/shared/        Types shared by both sides
```

Data lives in `%APPDATA%\KiriXterm\kirixterm.json` (hosts, settings, encrypted secrets) and `known_hosts.json`.
