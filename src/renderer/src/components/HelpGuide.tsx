import { useMemo, useState, type ReactNode } from 'react'
import { Search } from 'lucide-react'

type Topic = { id: string; title: string; keywords: string; body: ReactNode }

const K = ({ children }: { children: ReactNode }) => <kbd className="kbd">{children}</kbd>

const TOPICS: Topic[] = [
  {
    id: 'start',
    title: 'Getting started',
    keywords: 'new connection ssh telnet serial first',
    body: (
      <>
        <p>Click <b>New connection</b> (top right), pick SSH, Telnet or Serial, fill in the address and user name, and save. Double-click the host in the left list to connect.</p>
        <ul>
          <li>The first time you connect to a server you are asked to trust its host key. Check it, then answer <i>yes</i>.</li>
          <li>Tick <b>Save password</b> to keep it. Saved passwords are encrypted with Windows (DPAPI) and never written as plain text.</li>
          <li>Press <K>Ctrl+K</K> any time to search hosts and open a connection or a local shell from the keyboard.</li>
          <li>Press <K>Ctrl+Shift+T</K> for a new local shell (PowerShell, CMD, WSL and so on).</li>
        </ul>
      </>
    )
  },
  {
    id: 'import',
    title: 'Importing your sessions',
    keywords: 'import putty superputty mobaxterm tabby openssh winscp securecrt',
    body: (
      <>
        <p>Open <b>Import sessions</b> from the host list or the <K>Ctrl+K</K> palette. KiriXshell finds sessions from PuTTY, SuperPuTTY, MobaXterm, Tabby, your OpenSSH config, WinSCP and SecureCRT, and brings in the folders too.</p>
        <ul>
          <li>Pick what to import and it lands in your host list, keeping the folder layout where the other app had one.</li>
          <li>Imported saved passwords are only brought across when the other app stores them in a way KiriXshell can read. Otherwise you are asked on first connect.</li>
          <li><b>SuperPuTTY:</b> in SuperPuTTY choose File › Export Sessions to save a Sessions.xml, then in KiriXshell choose Import › SuperPuTTY › File… and pick it. Its folders come across as folders. SuperPuTTY does not save passwords, so you are asked on first connect.</li>
        </ul>
      </>
    )
  },
  {
    id: 'folders',
    title: 'Folders and settings that apply to everything inside',
    keywords: 'folder defaults inherit nested subfolder',
    body: (
      <>
        <p>Folders nest as deep as you like. A folder can hold <b>default settings</b> (login, terminal look, legacy ciphers, jump host, color tint for production and so on). Every host inside inherits them, and a host or subfolder can override them.</p>
        <ul>
          <li>Right-click a folder, then <b>Edit</b>, to set its defaults.</li>
          <li>To change many things at once, use <b>Edit settings for everything inside…</b> from the folder menu. See Multi-select below.</li>
        </ul>
      </>
    )
  },
  {
    id: 'multi',
    title: 'Multi-select and bulk actions',
    keywords: 'select many bulk edit move delete connect checkbox shift ctrl',
    body: (
      <>
        <p>Click <b>Select</b> in the Hosts header, or hold <K>Ctrl</K> and click rows (<K>Shift</K> selects a range). Tick any mix of hosts and folders.</p>
        <ul>
          <li>The bar at the bottom offers <b>Edit</b>, <b>Move</b>, <b>Connect</b>, <b>Delete</b> and <b>Clear</b>. <K>Esc</K> clears the selection.</li>
          <li><b>Edit</b> lets you tick only the fields you want to change. Leave a ticked field empty to put it back to inherited.</li>
          <li>For folders you choose: change the folder&apos;s defaults only, or change <b>everything inside</b> so subfolders and hosts follow it. A count shows how many hosts it affects before you apply.</li>
          <li>Delete asks once and can be undone, or restored from Settings › Recently deleted for 30 days.</li>
        </ul>
      </>
    )
  },
  {
    id: 'tabs',
    title: 'Tabs, split panes and detaching',
    keywords: 'tab split pane detach window',
    body: (
      <ul>
        <li><K>Ctrl+Shift+D</K> splits the current tab. Drag the divider to resize.</li>
        <li><K>Ctrl+Tab</K> and <K>Ctrl+Shift+Tab</K> switch tabs. <K>Ctrl+Shift+W</K> closes one.</li>
        <li>Drag a tab out of the window to move it into its own window, and drag it back to re-attach. The session keeps running.</li>
        <li>Press <K>Enter</K> in a disconnected tab to reconnect.</li>
      </ul>
    )
  },
  {
    id: 'profiles',
    title: 'Shell profiles (PowerShell, CMD, WSL)',
    keywords: 'profile wsl powershell cmd git bash azure cloud shell',
    body: (
      <>
        <p>KiriXshell detects PowerShell, CMD, Git Bash, Azure CLI and one profile for every WSL distribution you have installed, and lists them under <K>Ctrl+K</K> and the + menu.</p>
        <ul>
          <li><b>Azure Cloud Shell</b> opens shell.azure.com in your browser.</li>
          <li>Pick your default profile, or add your own, in Settings › Profiles &amp; extensions.</li>
        </ul>
      </>
    )
  },
  {
    id: 'files',
    title: 'Remote files (SFTP)',
    keywords: 'sftp files upload download remote browser',
    body: (
      <>
        <p>Remote files are hidden until you ask for them. Press <K>Ctrl+Shift+F</K>, or use the Remote files button in the left rail or the status bar.</p>
        <ul>
          <li>It follows the SSH tab you are looking at. For Telnet, serial or a local shell it tells you why there is nothing to show.</li>
          <li>Browse folders, upload, download and create folders. Use the panel&apos;s buttons for each.</li>
        </ul>
      </>
    )
  },
  {
    id: 'tunnels',
    title: 'SSH tunnels and jump hosts',
    keywords: 'tunnel port forward jump bastion proxy',
    body: (
      <ul>
        <li><b>Tunnels:</b> from the <K>Ctrl+K</K> palette choose <b>SSH tunnels</b>. Pick a local port and a target, and traffic on your PC is forwarded through the SSH session. Tunnels close when the session ends.</li>
        <li><b>Jump hosts:</b> in a host&apos;s settings add one or more jump hosts to connect through them in order. Put the jump host on a folder so every host inside uses it.</li>
      </ul>
    )
  },
  {
    id: 'network',
    title: 'For network gear: serial, Telnet, legacy SSH, enable',
    keywords: 'serial com console telnet aruba cisco legacy cipher enable break login script',
    body: (
      <ul>
        <li><b>Serial:</b> choose Serial, pick the COM port and speed. <K>Ctrl+Shift+B</K> sends a break.</li>
        <li><b>Older switches:</b> turn on <b>Legacy SSH algorithms</b> for a host or a whole folder when a device only offers old ciphers.</li>
        <li><b>Enable password:</b> save it with the host and press <K>Ctrl+Shift+E</K> to type it.</li>
        <li><b>Login script:</b> send commands automatically after login (for example <code>no page</code>).</li>
        <li>Output is highlighted for Aruba and Cisco (errors, interface up and down, and your own words). Change it in Settings › Highlighting.</li>
      </ul>
    )
  },
  {
    id: 'snippets',
    title: 'Snippets and sending to many tabs',
    keywords: 'snippet send many broadcast command bar paste delay',
    body: (
      <ul>
        <li><K>Ctrl+Shift+S</K> runs a saved snippet in the current tab. Create snippets in Settings › Snippets &amp; sending.</li>
        <li><K>Ctrl+Shift+R</K> lists your scripts: multi-line command sets such as the starter Aruba AOS-CX ones (VLANs, access and trunk ports, LAGs). It asks for values, shows the exact lines, and sends only when you click Send. Add your own, or load .txt files, in Settings › Snippets &amp; sending.</li>
        <li><K>Ctrl+Shift+M</K> opens the command bar to send the same commands to several tabs. By default you write the commands, then send. A <b>live mirror</b> option types into every chosen tab at once, with a warning.</li>
        <li>Paste pacing slows pasted text down for devices that drop characters.</li>
      </ul>
    )
  },
  {
    id: 'logs',
    title: 'Session logs and search',
    keywords: 'log logging find search scrollback',
    body: (
      <ul>
        <li><K>Ctrl+Shift+L</K> starts or stops logging the session to a file. Set the folder and file name in Settings › Session logs.</li>
        <li><K>Ctrl+Shift+H</K> searches the scrollback of the current tab.</li>
      </ul>
    )
  },
  {
    id: 'look',
    title: 'Look and feel',
    keywords: 'theme color scheme font gpu opacity appearance windows terminal',
    body: (
      <ul>
        <li>The sun and moon button flips between light and dark. Settings › Appearance has the accent color and text size.</li>
        <li>Settings › Terminal has 10 color schemes (you can import Windows Terminal ones), font, spacing, opacity, padding and GPU rendering.</li>
        <li>Extension packs are small JSON files in your data folder&apos;s <code>extensions</code> folder that add color schemes or profiles.</li>
      </ul>
    )
  },
  {
    id: 'safety',
    title: 'Lock, privacy and backups',
    keywords: 'lock hello backup export passwords dpapi privacy',
    body: (
      <ul>
        <li><K>Ctrl+Alt+L</K> locks the app. You can require Windows Hello or a PIN to open it again.</li>
        <li>Settings › Privacy &amp; data covers backups and exporting hosts to a <code>.kirixshell</code> file you can move to another PC.</li>
      </ul>
    )
  },
  {
    id: 'shortcuts',
    title: 'Keyboard shortcuts',
    keywords: 'keys hotkey shortcut keyboard',
    body: (
      <>
        <table className="help-keys">
          <tbody>
            {[
              ['Ctrl+K', 'Connect to a host or open a shell'],
              ['Ctrl+,', 'Settings'],
              ['Ctrl+Shift+T', 'New local shell'],
              ['Ctrl+Shift+D', 'Split right'],
              ['Ctrl+Shift+F', 'Remote files'],
              ['Ctrl+Shift+M', 'Send to many tabs'],
              ['Ctrl+Shift+S', 'Run a snippet'],
              ['Ctrl+Shift+L', 'Start or stop logging'],
              ['Ctrl+Shift+H', 'Find in scrollback'],
              ['Ctrl+Shift+E', 'Type the enable password'],
              ['Ctrl+Shift+B', 'Send a serial break'],
              ['Ctrl+Alt+L', 'Lock']
            ].map(([k, d]) => (
              <tr key={k}>
                <td><K>{k}</K></td>
                <td>{d}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="hint">You can rebind any of these in Settings › Keyboard shortcuts.</p>
      </>
    )
  },
  {
    id: 'install',
    title: 'Installing: browser and Defender warnings',
    keywords: 'install unsigned smartscreen defender quarantine blocked download warning',
    body: (
      <>
        <p>KiriXshell is not code-signed yet, so Windows and your browser are cautious about it.</p>
        <ul>
          <li><b>Download:</b> the browser may say the file is not commonly downloaded or may be unsafe. Choose <b>Keep</b> (Edge, Chrome) or <b>Allow</b>.</li>
          <li><b>Defender:</b> after you run the installer, Defender may quarantine the app and show a blocked notification. Open Windows Security › Virus &amp; threat protection › Protection history, find KiriXshell, and choose <b>Allow on device</b> (or <b>Restore</b>).</li>
          <li>The installer opens KiriXshell by itself when it finishes.</li>
        </ul>
      </>
    )
  },
  {
    id: 'feedback',
    title: 'Reporting a bug or asking for a feature',
    keywords: 'bug report feature request feedback issue github',
    body: (
      <p>Some features have not been fully tested yet. Go to Settings › About and choose <b>Report a bug</b> or <b>Request a feature</b>. Describe it and it opens as a draft issue on GitHub for you to review before sending.</p>
    )
  }
]

export function HelpGuide({ onReport }: { onReport: (k: 'bug' | 'feature') => void }) {
  const [q, setQ] = useState('')
  const [open, setOpen] = useState<string>('start')
  const shown = useMemo(() => {
    const n = q.trim().toLowerCase()
    if (!n) return TOPICS
    return TOPICS.filter((t) => (t.title + ' ' + t.keywords).toLowerCase().includes(n))
  }, [q])
  return (
    <div className="help">
      <div className="help-search">
        <Search size={14} />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search the how-to…" />
      </div>
      {shown.length === 0 && <div className="empty">Nothing matches. Try another word, or ask for it with Request a feature in About.</div>}
      {shown.map((t) => {
        const isOpen = !!q || open === t.id
        return (
          <section key={t.id} className={'help-topic' + (isOpen ? ' open' : '')}>
            <button className="help-head" onClick={() => setOpen(isOpen && !q ? '' : t.id)} aria-expanded={isOpen}>
              {t.title}
            </button>
            {isOpen && <div className="help-body">{t.body}</div>}
          </section>
        )
      })}
      <div className="help-foot">
        Something missing or broken?
        <button className="btn small" onClick={() => onReport('bug')}>Report a bug</button>
        <button className="btn small" onClick={() => onReport('feature')}>Request a feature</button>
      </div>
    </div>
  )
}
