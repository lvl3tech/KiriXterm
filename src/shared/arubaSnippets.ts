import type { Snippet, SnippetPlatform } from './snippets'
import { ARUBA_CX_SCRIPTS } from './arubaScripts'

export const SNIPPET_PLATFORM_LABELS: Record<SnippetPlatform, string> = {
  'aos-switch': 'Aruba AOS-Switch',
  'aos-cx': 'Aruba AOS-CX',
  'arubaos-8': 'ArubaOS 8 controllers'
}

export const ARUBA_SNIPPET_LIBRARY_VERSION = 2

const commands: Record<SnippetPlatform, [slug: string, name: string, command: string][]> = {
  'aos-switch': [
    ['version', 'Firmware version', 'show version'],
    ['ports', 'Port status', 'show interfaces brief'],
    ['port-detail', 'Port counters', 'show interfaces {{port}}'],
    ['vlans', 'VLAN list', 'show vlans'],
    ['neighbors', 'LLDP neighbors', 'show lldp info remote-device'],
    ['macs', 'MAC address table', 'show mac-address'],
    ['trunks', 'Trunks and link aggregation', 'show trunks'],
    ['stp', 'Spanning tree status', 'show spanning-tree'],
    ['poe', 'PoE summary', 'show power-over-ethernet brief'],
    ['logs', 'Event log', 'show logging']
  ],
  'aos-cx': [
    ['version', 'Firmware version', 'show version'],
    ['ports', 'Port status', 'show interface brief'],
    ['port-detail', 'Port details and counters', 'show interface {{port}}'],
    ['vlans', 'VLAN list', 'show vlan'],
    ['neighbors', 'LLDP neighbors', 'show lldp neighbor-info'],
    ['macs', 'MAC address table', 'show mac-address-table'],
    ['lacp', 'LACP interfaces', 'show lacp interfaces'],
    ['stp', 'Spanning tree status', 'show spanning-tree'],
    ['poe', 'PoE summary', 'show power-over-ethernet brief'],
    ['events', 'Event log', 'show events'],
    ['routes', 'IP routing table', 'show ip route']
  ],
  'arubaos-8': [
    ['version', 'Controller firmware version', 'show version'],
    ['ap-db', 'Access point inventory', 'show ap database'],
    ['ap-summary', 'Access point status summary', 'show ap database-summary'],
    ['active-aps', 'Active access points', 'show ap active'],
    ['bss', 'BSS and SSID table', 'show ap bss-table'],
    ['associations', 'Wireless associations', 'show ap association'],
    ['clients', 'Connected clients', 'show user-table'],
    ['client-summary', 'Client summary', 'show user-table summary'],
    ['client-mac', 'Client lookup by MAC', 'show user-table mac {{mac}}'],
    ['managed-devices', 'Managed devices (Mobility Conductor)', 'show switches summary']
  ]
}

export const ARUBA_SNIPPETS: Snippet[] = (Object.keys(commands) as SnippetPlatform[]).flatMap((platform) =>
  commands[platform].map(([slug, name, text]) => ({
    id: `sn-aruba-${platform}-${slug}`,
    platform,
    name,
    text
  }))
)

/** Show commands plus the starter AOS-CX scripts. */
export const ARUBA_LIBRARY: Snippet[] = [...ARUBA_SNIPPETS, ...ARUBA_CX_SCRIPTS]

export function addArubaSnippets(existing: Snippet[]): Snippet[] {
  const ids = new Set(existing.map((snippet) => snippet.id))
  return [...existing, ...ARUBA_LIBRARY.filter((snippet) => !ids.has(snippet.id))]
}
