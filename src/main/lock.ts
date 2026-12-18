import { BrowserWindow, powerMonitor } from 'electron'
import { execFile } from 'node:child_process'
import type { Settings } from '@shared/types'

/**
 * App lock: after a set idle time, or when Windows locks, every KiriXshell window is covered and
 * secrets stay sealed until Windows Hello (face, fingerprint or PIN) confirms it's you.
 * Sessions stay connected underneath.
 */
let locked = false
let timer: NodeJS.Timeout | undefined
let settings: () => Settings

// WinRT from Windows PowerShell 5.1: await UserConsentVerifier through AsTask.
const PS_PRELUDE = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1' })[0]
function Await($op, [Type]$t) { $task = $asTask.MakeGenericMethod($t).Invoke($null, @($op)); $task.Wait(-1) | Out-Null; $task.Result }
$null = [Windows.Security.Credentials.UI.UserConsentVerifier, Windows.Security.Credentials.UI, ContentType = WindowsRuntime]
`
const PS_CHECK = PS_PRELUDE + `Await ([Windows.Security.Credentials.UI.UserConsentVerifier]::CheckAvailabilityAsync()) ([Windows.Security.Credentials.UI.UserConsentVerifierAvailability])`
const PS_VERIFY =
  PS_PRELUDE + `Await ([Windows.Security.Credentials.UI.UserConsentVerifier]::RequestVerificationAsync('Unlock KiriXshell')) ([Windows.Security.Credentials.UI.UserConsentVerificationResult])`

function powershell(script: string, timeoutMs: number): Promise<string> {
  return new Promise((resolve, reject) =>
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script],
      { windowsHide: true, timeout: timeoutMs },
      (err, stdout) => (err ? reject(err) : resolve(String(stdout).trim()))
    )
  )
}

/** Test builds on Linux have no Windows Hello; KX_FAKE_HELLO stands in for it there. */
const fake = () => process.platform !== 'win32' && process.env.KX_FAKE_HELLO

const REASONS: Record<string, string> = {
  DeviceNotPresent: 'This PC has no Windows Hello device.',
  NotConfiguredForUser: 'Windows Hello isn’t set up for your account. Add a PIN, face or fingerprint in Windows Settings › Accounts › Sign-in options.',
  DisabledByPolicy: 'Windows Hello is turned off by your organization.',
  DeviceBusy: 'Windows Hello is busy. Try again.',
  RetriesExhausted: 'Too many tries. Try again in a moment.',
  Canceled: 'Unlock was canceled.'
}

export const lock = {
  init(getSettings: () => Settings) {
    settings = getSettings
    powerMonitor.on('lock-screen', () => settings().lockWithWindows && lock.lockNow())
    lock.apply()
  },

  /** Starts or stops the idle check after a settings change. */
  apply() {
    clearInterval(timer)
    timer = undefined
    const mins = settings().idleLockMinutes
    if (mins > 0)
      timer = setInterval(() => {
        if (!locked && powerMonitor.getSystemIdleTime() >= mins * 60) lock.lockNow()
      }, 15_000)
  },

  get locked() {
    return locked
  },

  lockNow() {
    if (locked) return
    locked = true
    broadcast()
  },

  /** Whether Windows Hello can be used; a reason when it can't. */
  async available(): Promise<{ ok: boolean; reason?: string }> {
    if (fake()) return { ok: true }
    if (process.platform !== 'win32') return { ok: false, reason: 'Windows Hello is only on Windows.' }
    try {
      const r = await powershell(PS_CHECK, 15_000)
      return r === 'Available' ? { ok: true } : { ok: false, reason: REASONS[r] ?? `Windows Hello isn’t available (${r}).` }
    } catch {
      return { ok: false, reason: 'Couldn’t ask Windows whether Windows Hello is set up.' }
    }
  },

  /** Shows the Windows Hello prompt; unlocks on success. */
  async unlock(): Promise<{ ok: boolean; reason?: string }> {
    if (!locked) return { ok: true }
    let r: string
    if (fake()) r = process.env.KX_FAKE_HELLO === 'fail' ? 'Canceled' : 'Verified'
    else {
      try {
        r = await powershell(PS_VERIFY, 120_000)
      } catch {
        return { ok: false, reason: 'Windows Hello didn’t answer. Try again.' }
      }
    }
    if (r !== 'Verified') return { ok: false, reason: REASONS[r] ?? `Not unlocked (${r}).` }
    locked = false
    broadcast()
    return { ok: true }
  },

  /** Throws while locked, for handlers that reveal or use secrets. */
  guard() {
    if (locked) throw new Error('KiriXshell is locked. Unlock it with Windows Hello first.')
  }
}

function broadcast() {
  for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send('lock:changed', locked)
}
