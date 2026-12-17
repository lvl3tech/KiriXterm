/**
 * Answers a device's Username and Password prompts once each with the saved login,
 * for Telnet and serial consoles (SSH logs in by itself). It gives up after a while, or
 * after the password, so it never types into a later prompt by surprise.
 */
export function makeAutoLogin(login: { username?: string; password?: string }, send: (s: string) => void, timeoutMs = 45000) {
  let tail = ''
  let sentUser = false
  let done = !login.username && !login.password
  const started = Date.now()
  return {
    /** Feed decoded output from the device. */
    see(text: string) {
      if (done) return
      if (Date.now() - started > timeoutMs) {
        done = true
        return
      }
      tail = (tail + text).slice(-200)
      const line = tail.split(/\r?\n/).pop() ?? ''
      if (!sentUser && login.username && /(user\s*name|login(\s+as)?)\s*:\s*$/i.test(line)) {
        sentUser = true
        tail = ''
        send(login.username + '\r')
      } else if (login.password && /pass(word|code)\s*:\s*$/i.test(line)) {
        done = true
        tail = ''
        send(login.password + '\r')
      }
    },
    get finished() {
      return done
    }
  }
}
