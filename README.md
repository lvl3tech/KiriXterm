# KiriXterm

A modern SSH and terminal client for Windows. It has a calm "Graphite" look with dark and light themes and native
Windows window buttons (with Snap Layouts). It also imports your saved sessions from other apps in one click.


## What works in this first version

- **Tabs and split panes** (`Ctrl+Shift+D` splits the current tab into a second connection side by side) for SSH and local shells (PowerShell 7, Windows PowerShell, CMD, WSL, Git Bash are detected).
- **SSH** with password, private key, SSH agent (Windows OpenSSH agent) and keyboard-interactive / 2FA prompts.
  Host keys are checked trust-on-first-use, with a loud warning if a server's key changes.
- **Network devices** (Cisco, Aruba and other gear):
  - **Serial console** on any COM port (USB console cable or console server), with baud rate, data bits, parity, stop bits and
    flow control. `Ctrl+Shift+B` (or **Break** in the status bar) sends a break for ROMMON or the boot menu. Unplugging the cable
    says so instead of failing silently.
  - **Telnet** with the usual option negotiation (terminal type, window size, server echo).
  - **Automatic login** on Telnet and serial: the host's saved username and password answer the device's `Username:` and
    `Password:` prompts, once each.
  - **Enable password**: pick a shared credential (the username can be empty) on a host or folder, then press `Ctrl+Shift+E`
    (or **Enable** in the status bar) after typing `enable`. The password goes straight to the device.
  - **Older SSH algorithms** (`diffie-hellman-group1/14-sha1`, `ssh-rsa`, `ssh-dss`, CBC ciphers, `hmac-sha1/md5`) for older IOS,
    ASA and ProCurve devices, switched on in Settings, per folder or per host. Modern algorithms are still tried first. If a
    device can't agree on algorithms, the error says where to turn this on.
  - **Per-host and per-folder settings** in the host and folder editors (Advanced settings): character set (UTF-8, Latin-1,
    Windows-1252), Backspace sends DEL or ^H, terminal type, keepalive, timeout, font, size, cursor and scrollback. Anything left
    as Inherited comes from the folder above, then from Settings.
  - **Press Enter to reconnect** after a connection drops, in the same tab.
  - Serial sessions imported from PuTTY and SecureCRT keep their speed and line settings.
  - **Session logs**: `Ctrl+Shift+L` (or **Log** in the status bar) records a tab to a file; turn on automatic logging in
    Settings, per folder or per host. Logs go to `Documents\KiriXterm\Logs\<folder>\<host>_<date>_<time>.log` by default
    (folder and file name pattern are configurable, `%USERPROFILE%` works). Logs are clean text with a timestamp per line:
    colors are stripped and erased pager prompts (`--More--`, `-- MORE --`) and corrected typing don't end up in the file.
    Right-click **Log** to show the file.
  - **Keyword highlighting** as output arrives: Aruba AOS-CX and AOS-S (event log levels, on-line/off-line, loop protect,
    STP, PoE faults), Cisco IOS, IOS-XE and NX-OS (syslog severities, line protocol, err-disabled, error counters), and common
    words, IPs and MAC addresses. Add your own words or regular expressions with a live preview in Settings, Highlighting.
    Folders and hosts can pick Aruba only, Cisco only, or off.
  - **Find** in the scrollback with `Ctrl+Shift+H`, with a match count and highlight-all.
  - **Send to many** (`Ctrl+Shift+M`, or the status bar): write commands once and send them to the checked tabs, with
    All / None / Same folder pickers and a history (Up arrow). `{{host}}` becomes each tab's host name. **Live mirror**
    sends every key typed in one checked tab to all of them; it asks first and the bar turns red while it's on.
  - **Snippets** (`Ctrl+Shift+S`) with variables: `{{name}}` or `{{name:default}}` are asked for before sending;
    `{{host}} {{address}} {{user}} {{folder}} {{date}} {{time}}` are filled in per tab. A snippet can be a **button** in the
    button bar under the terminal, for every host or only for one folder (right-click a button to edit it).
  - **Paste pacing**: a pause after each line (and optionally each character) for console servers and older switches that
    drop characters, set globally, per folder or per host. Used by paste, snippets and Send to many.
- **Keyboard shortcuts** can be changed in Settings, Keyboard shortcuts, with a warning when two clash.
- **Saved hosts in nested folders** (imported paths like `Team 2 / Site / IDFS` become a real tree), with drag and drop,
  folder colours and login defaults, favorites, recent hosts, search, and a breadcrumb in the status bar showing where the
  current host lives. Hosts imported by older versions are converted automatically.
- **Saved passwords**: after you type a password, KiriXterm offers to save it (Save / Not now / Never for this host), and
  offers to update it if a saved one stops working. **Shared credentials** let many hosts use one login. Everything secret is
  encrypted with Windows DPAPI (`safeStorage`), never plain text.
- **Safe deletes**: every delete asks first (folders say what's inside and let you keep it), shows an **Undo** button, and goes
  to **Recently deleted** for 30 days.
- **Settings** (`Ctrl+,`, searchable): appearance (dark / light / follow Windows, accent, text size, density, sidebar width),
  hosts, terminal (font, cursor, scrollback, copy on select, right-click paste, multi-line paste warning, bell, default shell),
  connections (keepalive, timeout, default user), credentials, AI & integrations, Recently deleted.
- **Import** from PuTTY/KiTTY (registry or `.reg`), MobaXterm (`MobaXterm.ini` / `.mxtsessions`), Tabby (`config.yaml`),
  OpenSSH (`~/.ssh/config`, with `Include`), WinSCP (`WinSCP.ini` or registry) and SecureCRT (session folder).
  You preview and tick what to import; duplicates are skipped; nothing in the other app is changed.
- **Export**: right-click a host or folder › Export, or use the export button above the host list for everything. Formats:
  a KiriXterm file (re-imports with folders and shared credentials; saved passwords only if you choose to include them,
  encrypted with a passphrase you pick), MobaXterm `.mxtsessions`, OpenSSH config, or CSV.
- **AI sidebar** (`Ctrl+Shift+A`):
  - Chat with Anthropic (Claude) or any OpenAI-compatible provider: OpenAI, OpenRouter, DeepSeek, Kimi, GLM, Qwen (Alibaba), Groq,
    Mistral, Ollama, LM Studio, or a custom URL. Connecting is one card: paste a key, KiriXterm tests it and lists the models.
    Ollama and LM Studio running on your PC are found automatically, and keys in environment variables (such as
    `ANTHROPIC_API_KEY`) can be imported with one click.
    It can include the terminal selection or recent output, and every code block has **Insert** (types it into the active terminal
    without pressing Enter) and **Copy**. Nothing runs by itself. API keys are DPAPI-encrypted.
    Errors say what to do, for example "this account has no credits" with a link to the provider's billing page.
  - **Agent tabs** run Claude Code, Codex CLI, Gemini CLI, Qwen Code or your own command in an embedded terminal. If an agent
    isn't installed, the tab shows an Install button (runs `npm install -g …` where you can watch it) instead of an error.
    Pick which agents get a tab in Settings › AI.
- **SFTP panel** (`Ctrl+Shift+F`) on the focused SSH tab's connection: browse, double-click to download, Upload button or
  drag files from Explorer, new folder.
- **Status bar** with connection count, the focused session's address and terminal size, and Split / SFTP / AI toggles.
- **Quick connect** palette (`Ctrl+K`, searches folder names too), new local tab (`Ctrl+Shift+T`), close tab (`Ctrl+Shift+W`
  or middle-click), next tab (`Ctrl+Tab`), jump to tab (`Ctrl+1`…`Ctrl+9`), a list of all tabs, and mouse-wheel tab scrolling.
- **Resizable layout**: drag the edges of the sidebar, AI panel, split panes and SFTP panel. Sizes are remembered;
  double-click an edge to reset it.
- **Tabs in their own window**: drag a tab out of the window, or right-click it › Move to new window. The connection stays
  up, with its scrollback. "Move back" returns it to the main window. Drag tabs along the strip to reorder them.
- **Jump hosts**: pick saved SSH hosts to go through, in order, per host or per folder. Each hop uses its own saved login.
  Imported `ProxyJump` lines work too.
- **Proxy**: SOCKS5 or HTTP CONNECT, in Settings › Connections or per host or folder. A proxy login is asked for, never
  stored in the address.
- **Login scripts**: per host or folder, run after connecting. One step per line: `expect`, `send`, `type`, `wait`,
  `enable` (types the enable password), `#` comments.
- **Auto-reconnect**: a dropped connection (not a logout) is retried after 3, 5, 10, 20 and 30 seconds. Esc stops it,
  Enter tries now. Right-click a tab › Reconnect all disconnected.
- **Known hosts manager** in Settings › Connections: see trusted host keys and forget one after a device is replaced.

- **Tab names and colors**: double-click a tab to rename it; right-click › Tab color. Host tabs use the host's color unless
  you pick one.
- **Workspaces**: save the open tabs (names, colors and split) and open them again in one go, from Workspaces in the status
  bar or from Quick connect. Manage them in Settings › Hosts & folders.
- **Host notes**: rack, circuit IDs, quirks. Edit them in the host editor or from Notes in the status bar. They show in the
  host's tooltip, and the host filter searches them.
- **Tray and hotkey**: an optional notification-area icon with recent hosts, close to tray, and a system-wide show/hide key
  (Settings › Keyboard shortcuts).
- **Drop-down mode**: the show/hide key drops KiriXterm from the top of the screen, like a Quake console.

- **App lock**: after an idle time, or when Windows locks, every window is covered until Windows Hello (face, fingerprint
  or PIN) unlocks it (`Ctrl+Shift+L` locks now). Connections stay up.
- **Backups**: a daily copy of the data file (keeps the last 10), Back up now, Save a copy, and Restore with a safety copy
  first. Settings › Privacy & data.
- **Settings as JSON**: edit all settings at once, with checks before anything changes.
- **New version notice**: checks GitHub releases once a day (stable, or stable and beta, or never). Nothing downloads by
  itself.
- **Ask AI about this output** (`Ctrl+Shift+X`, or right-click a tab): sends the selection or recent output to the AI chat.
- **MCP server** (off by default): Claude Code and Codex in the AI panel can list tabs and hosts, read a tab's output and
  suggest commands. A suggestion is a card with Insert and Copy; nothing runs unless you press Enter. Local only, with a key
  that changes on every start.

## Not yet

Port forwarding, more than two panes, SFTP rename/delete, RDP and VNC connections (imported and shown, but can't connect
yet), keychain, sync, Termius import, auto-update, code signing.

## Get the installer

Every push to `main` builds a Windows installer with GitHub Actions (`.github/workflows/build-windows.yml`).
Open the repo's **Actions** tab, pick the latest "Build Windows installer" run, and download **KiriXterm-Windows-Setup**
from Artifacts. Pushing a tag like `v0.2.0` also publishes it as a GitHub Release.
The installer isn't code-signed yet, so Windows SmartScreen will warn you: click "More info", then "Run anyway".

## Run from source on Windows

You only need Node.js 22 or newer. No Visual Studio or C++ tools are required: the terminal module (`node-pty`) and the
serial port module (`serialport`) ship prebuilt Windows binaries.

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
