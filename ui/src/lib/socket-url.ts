/** A service's WebSocket address on Moonraker's origin `base`, with the one-shot token when Moonraker gives one. */
export function socketUrl(path: string, base: string, token: string) {
  const url = new URL(path, base)
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
  if (token) url.search = `?token=${encodeURIComponent(token)}`
  return url.toString()
}
