/**
 * Channels that still work while the app is locked: reading the lock itself, the host list the
 * cover sits over, window handoffs and version info. Everything else (passwords, export, import,
 * SFTP, backups, settings changes, opening sessions...) is refused until Windows Hello unlocks.
 */
export const OPEN_WHILE_LOCKED = new Set([
  'lock:state', 'lock:now', 'lock:unlock', 'lock:available',
  'app:version', 'app:systemInfo', 'updates:check', 'updates:last',
  'settings:get', 'hosts:list', 'hosts:effective', 'folders:list', 'folders:stats', 'credentials:list', 'credentials:usage',
  'trash:list', 'knownHosts:list', 'shells:list', 'serial:ports', 'extensions:list', 'backup:list',
  'window:detach', 'window:reattach', 'window:handoffInfo', 'session:adopt'
])
