import { client } from '../../state/printer'
import { socketUrl } from '../../lib/socket-url'

/**
 * The WebSocket address of one of Valve Oil's services behind Moonraker, with a one-shot token that proves this session
 * when Moonraker requires logins. The services accept only same-origin connections, and Moonraker's origin is the page's
 * own on the printer.
 */
export async function serviceSocketUrl(path: string) {
  const token = await client.call<string>('access.oneshot_token').then((v) => v ?? '', () => '')
  return socketUrl(path, client.httpBase, token)
}
