# KiriXshell

KiriXshell is the new name and the new look of KiriXterm. It keeps every KiriXterm feature except the AI panel and MCP server, which were removed, and adds GPU rendering, color schemes, a profile per WSL distro, extension packs and local SSH tunnels.

If you used KiriXterm, KiriXshell picks up its hosts, folders, saved passwords and settings automatically (it keeps using the same data folder, so KiriXterm and KiriXshell can't run at the same time). `.kirixterm` exports still import.

Run `npm run dist:win:x64` on Windows to build `dist/KiriXshell-Setup-0.8.3-x64.exe`, or download an installer (x64 or arm64) from the Releases page.

## KiriXshell features

The desktop client supports light and dark themes, native Windows window controls with Snap Layouts, and saved-session imports from other terminal clients.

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
    Settings, per folder or per host. Logs go to `Documents\KiriXshell\Logs\<folder>\<host>_<date>_<time>.log` by default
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
- **Saved passwords**: after you type a password, KiriXshell offers to save it (Save / Not now / Never for this host), and
  offers to update it if a saved one stops working. **Shared credentials** let many hosts use one login. Everything secret is
  encrypted with Windows DPAPI (`safeStorage`), never plain text.
- **Safe deletes**: every delete asks first (folders say what's inside and let you keep it), shows an **Undo** button, and goes
  to **Recently deleted** for 30 days.
- **Settings** (`Ctrl+,`, searchable): appearance (dark / light / follow Windows, accent, text size, density, sidebar width),
  hosts, terminal (font, cursor, scrollback, copy on select, right-click paste, multi-line paste warning, bell, default shell),
  connections (keepalive, timeout, default user), credentials, Recently deleted.
- **Import** from PuTTY/KiTTY (registry or `.reg`), MobaXterm (`MobaXterm.ini` / `.mxtsessions`), Tabby (`config.yaml`),
  OpenSSH (`~/.ssh/config`, with `Include`), WinSCP (`WinSCP.ini` or registry) and SecureCRT (session folder).
  You preview and tick what to import; duplicates are skipped; nothing in the other app is changed.
- **Export**: right-click a host or folder › Export, or use the export button above the host list for everything. Formats:
  a KiriXshell file (re-imports with folders and shared credentials; saved passwords only if you choose to include them,
  encrypted with a passphrase you pick), MobaXterm `.mxtsessions`, OpenSSH config, or CSV.
- **SFTP panel** (`Ctrl+Shift+F`) on the focused SSH tab's connection: browse, double-click to download, Upload button or
  drag files from Explorer, new folder.
- **Status bar** with connection count, the focused session's address and terminal size, and Split / SFTP toggles.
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
- **Drop-down mode**: the show/hide key drops KiriXshell from the top of the screen, like a Quake console.

- **App lock**: after an idle time, or when Windows locks, every window is covered until Windows Hello (face, fingerprint
  or PIN) unlocks it (`Ctrl+Shift+L` locks now). Connections stay up.
- **Backups**: a daily copy of the data file (keeps the last 10), Back up now, Save a copy, and Restore with a safety copy
  first. Settings › Privacy & data.
- **Settings as JSON**: edit all settings at once, with checks before anything changes.
- **New version notice**: checks GitHub releases once a day (stable, or stable and beta, or never). Nothing downloads by
  itself.
## Aruba snippet library

Open **Snippets** in a terminal or **Settings → Snippets & sending**. Filter by Aruba AOS-Switch, Aruba AOS-CX, or ArubaOS 8 controllers. Each built-in snippet inserts a read-only `show` command. Press Enter in the terminal when you’re ready to run it. Commands that need a port or client MAC prompt for the value first.

The library covers common port, VLAN, LLDP, MAC table, PoE, spanning-tree, and event checks on switches, and AP, client, and managed-device checks on controllers. Availability depends on the device model, ArubaOS version, and CLI context. [AOS-Switch CLI](https://arubanetworking.hpe.com/techdocs/AOS-S/16.11/FCI/content/fci/s%20commands%2016.08.htm) · [AOS-CX CLI](https://arubanetworking.hpe.com/techdocs/AOS-CX/10.18.xxxx/HTML/CLI_6200/interface-commands/show-interface.html) · [ArubaOS 8 CLI](https://arubanetworking.hpe.com/techdocs/CLI-Bank/Content/aos8/sh-ap.htm)

AI chat, provider integration, agent tabs, and the local MCP server are disabled in this release. Existing saved provider settings remain in the user profile.

## Not yet

More than two panes, SFTP rename/delete, RDP and VNC connections (imported and shown, but can't connect
yet), keychain, sync, Termius import, auto-update, code signing.

## Get the installer

Download the installer for your PC (x64, or arm64 for Snapdragon) from the [Releases page](https://github.com/lvl3tech/KiriXterm/releases/latest). The installer includes the desktop runtime and is unsigned.

## Run from source on Windows

You only need Node.js 22 or newer. No Visual Studio or C++ tools are required: the terminal module (`node-pty`) and the
serial port module (`serialport`) ship prebuilt Windows binaries.

```powershell
npm.cmd ci
npm.cmd run dev        # first run downloads Electron (~100 MB), then starts the app
npm.cmd test
npm.cmd run dist:win:x64
```

If an earlier install failed, delete the `node_modules` folder first and run `npm.cmd install` again.

## Layout

```
src/main/          Electron main process: window, IPC, SSH (ssh2), local shells (node-pty), store
src/main/importers One parser per app; pure functions, tested in test/importers.test.ts
src/preload/       The window.kiri API exposed to the UI (context isolation on, sandboxed)
src/renderer/      React UI: sidebar, tabs, xterm.js terminals, import dialog, snippet picker
src/shared/        Types shared by both sides
```

Data lives in `%APPDATA%\KiriXshell\kirixshell.json` (or the old `%APPDATA%\KiriXterm` folder if you came from KiriXterm) (hosts, settings, encrypted secrets) and `known_hosts.json`.

## Look and feel, profiles and extension packs

- **GPU rendering** (Settings > Terminal): the terminal draws with WebGL by default (Auto) and falls back to normal drawing by itself if the PC or driver can't.
- **Color schemes**: ten built in, separate choices for a dark and a light window, and import from a Windows Terminal `settings.json`.
- **Terminal look**: font weight, letter spacing, background opacity, padding, minimum contrast, scroll speed and smoothness, word separators. Every setting is also in the raw JSON editor.
- **Profiles** (Settings > Profiles & extensions): PowerShell 7, Windows PowerShell, Command Prompt, every WSL distro, Git Bash and Azure CLI are found automatically. Azure Cloud Shell opens in your browser. Add your own with a folder and environment variables.
- **Extension packs**: `.json` files in the `extensions` folder of the data folder add color schemes and profiles. They hold settings only, never code.

## Updates and releases

Installed copies of KiriXshell check GitHub Releases once a day, download a newer installer in the background (the file is checked against the SHA-512 in `latest.yml`) and offer "Restart to update". It also installs when you next quit.

To ship a version: bump `version` in `package.json`, merge, then push a tag with the same number (`git tag v0.9.0 && git push origin v0.9.0`). CI builds the x64 and arm64 installers and publishes the release with `latest.yml`, `SHA256SUMS.txt` and a build attestation (`gh attestation verify <file> --repo lvl3tech/KiriXterm`). The installer is not code-signed yet, so Windows SmartScreen may warn on first install.

## License

MIT, see [LICENSE](LICENSE).
