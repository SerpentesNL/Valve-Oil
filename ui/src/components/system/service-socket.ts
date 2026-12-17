import { client } from '../../state/printer'

/**
 * The WebSocket address of one of Valve Oil's services behind Moonraker, with a one-shot token that proves this session
 * when Moonraker requires logins. The services accept only same-origin connections, and Moonraker's origin is the page's
 * own on the printer.
 */
export async function serviceSocketUrl(path: string) {
  const token = await client.call<string>('access.oneshot_token').then((v) => v ?? '', () => '')
  const url = new URL(path, client.httpBase)
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
  if (token) url.search = `?token=${encodeURIComponent(token)}`
  return url.toString()
}
