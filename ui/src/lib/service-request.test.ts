import { afterEach, expect, it, vi } from 'vitest'
import { serviceRequest, statusLine, type ServiceErrors } from './service-request'

const errors: ServiceErrors = {
  unreachable: (message) => new Error(`unreachable: ${message}`),
  refused: (response, body) => new Error(`refused: ${String(body?.error ?? statusLine(response))}`),
  invalid: (response) => new Error(`invalid: ${response.status}`),
}
const answer = (body: string, status = 200, statusText = '') => vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(body, { status, statusText })))

afterEach(() => vi.unstubAllGlobals())

it('takes the JSON body, and makes each failure the service’s own error', async () => {
  answer('{"a":1}')
  expect(await serviceRequest('/api', '/x', 'status', errors)).toEqual({ a: 1 })
  answer('{"error":"busy"}', 409)
  await expect(serviceRequest('/api', '/x', 'status', errors)).rejects.toThrow('refused: busy')
  answer('<html>', 503, 'Service Unavailable')
  await expect(serviceRequest('/api', '/x', 'status', errors)).rejects.toThrow('refused: 503 Service Unavailable')
  answer('<html>')
  await expect(serviceRequest('/api', '/x', 'status', errors)).rejects.toThrow('invalid: 200')
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
  await expect(serviceRequest('/api', '/x', 'status', errors)).rejects.toThrow('unreachable: Failed to fetch')
})

it('throws an abort as it is', async () => {
  const abort = new DOMException('The operation was aborted.', 'AbortError')
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(abort))
  await expect(serviceRequest('/api', '/x', 'status', errors)).rejects.toBe(abort)
})

it('sends a POST its service’s header and a JSON body, and a token when there is one', async () => {
  answer('{}')
  await serviceRequest('/api', '/x', 'filaments', errors, { method: 'POST', token: 'abc' })
  const init = vi.mocked(fetch).mock.calls[0][1] as RequestInit
  expect(init.headers).toEqual({ Accept: 'application/json', Authorization: 'Bearer abc', 'X-Valve-Oil': 'filaments', 'Content-Type': 'application/json' })
  expect(init.body).toBe('{}')
})
