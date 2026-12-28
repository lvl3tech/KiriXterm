import type { Snippet } from './snippets'

/**
 * Starter AOS-CX scripts. Each one is a multi-line snippet marked as a script: it asks for its
 * {{variables}}, shows the filled-in lines, and waits for a click before anything is sent.
 */
type Row = [slug: string, name: string, description: string, lines: string[]]

const rows: Row[] = [
  ['pre-change', 'Pre-change snapshot', 'Read-only: firmware, VLANs, port and LAG state before you change anything.', ['show version', 'show vlan', 'show interface brief', 'show lacp interfaces', 'show running-config']],
  ['vlan', 'Create a VLAN', 'Adds a VLAN with a name.', ['configure terminal', 'vlan {{vlan}}', 'name {{name}}', 'end']],
  ['access-ports', 'Access ports in a VLAN', 'Turns a port or range into untagged access ports for one VLAN.', ['configure terminal', 'interface {{ports:1/1/1-1/1/10}}', 'no shutdown', 'no routing', 'vlan access {{vlan}}', 'end']],
  ['trunk-port', 'Trunk port', 'Turns a port into a trunk with a native VLAN and an allowed list.', ['configure terminal', 'interface {{port}}', 'no shutdown', 'no routing', 'vlan trunk native {{native:1}}', 'vlan trunk allowed {{vlans:10,20,30}}', 'end']],
  ['lag', 'LACP link aggregation', 'Creates a trunked LACP LAG and adds member ports to it.', ['configure terminal', 'interface lag {{lag}}', 'no shutdown', 'no routing', 'vlan trunk native {{native:1}}', 'vlan trunk allowed {{vlans:all}}', 'lacp mode active', 'exit', 'interface {{members}}', 'no shutdown', 'lag {{lag}}', 'end']],
  ['svi', 'VLAN interface (SVI) with an IP', 'Gives a VLAN a layer 3 interface.', ['configure terminal', 'interface vlan {{vlan}}', 'ip address {{ip:10.0.0.1/24}}', 'no shutdown', 'end']],
  ['describe-port', 'Describe a port', 'Sets the description on one port.', ['configure terminal', 'interface {{port}}', 'description {{description}}', 'end']],
  ['shutdown-port', 'Shut down ports', 'Administratively disables a port or range.', ['configure terminal', 'interface {{ports}}', 'shutdown', 'end']],
  ['hostname', 'Set the host name', 'Changes the switch host name.', ['configure terminal', 'hostname {{hostname}}', 'end']],
  ['save', 'Save the configuration', 'Copies the running config to the startup config.', ['copy running-config startup-config']]
]

export const ARUBA_CX_SCRIPTS: Snippet[] = rows.map(([slug, name, description, lines]) => {
  const readOnly = lines.every((l) => l.startsWith('show '))
  return {
    id: `sn-aruba-script-cx-${slug}`,
    platform: 'aos-cx',
    name,
    description,
    script: true,
    text: lines.join('\n'),
    enter: true,
    confirm: !readOnly,
    lineDelayMs: readOnly ? undefined : 100
  }
})

/** Lines worth sending from a file: no blank lines, no comment lines starting with # or !. */
export function cleanScriptText(text: string): string {
  return text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((l) => l.replace(/\s+$/, ''))
    .filter((l) => l.trim() && !/^\s*[#!]/.test(l))
    .join('\n')
}

/** A script from an imported file, named after the file. Lines are cleaned unless `keepComments`. */
export function scriptFromFile(fileName: string, text: string, platform: Snippet['platform'] = 'aos-cx', keepComments = false): Snippet {
  const name = fileName.replace(/^.*[\\/]/, '').replace(/\.[^.]*$/, '').replace(/[_-]+/g, ' ').trim() || 'Imported script'
  return {
    id: 'sn-' + Math.random().toString(36).slice(2, 10),
    name,
    platform,
    script: true,
    text: keepComments ? text.replace(/\r\n?/g, '\n').trimEnd() : cleanScriptText(text),
    enter: true,
    confirm: true,
    lineDelayMs: 100
  }
}
