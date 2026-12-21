import { describe, expect, it } from 'vitest'
import { assertSafeClipTarget, assertSafeClipUrl, isBlockedIp } from './clipUrlGuard'

describe('clipUrlGuard', () => {
  it('accepts public http/https URLs', () => {
    expect(assertSafeClipUrl('https://example.com/article').href).toBe(
      'https://example.com/article'
    )
    expect(assertSafeClipUrl('http://93.184.216.34/page').href).toBe('http://93.184.216.34/page')
  })

  it('rejects non-http(s) schemes and embedded credentials', () => {
    expect(() => assertSafeClipUrl('file:///etc/passwd')).toThrow(/protocol/i)
    expect(() => assertSafeClipUrl('atom://Settings.json')).toThrow(/protocol/i)
    expect(() => assertSafeClipUrl('javascript:alert(1)')).toThrow(/protocol/i)
    expect(() => assertSafeClipUrl('data:text/html,<h1>hi</h1>')).toThrow(/protocol/i)
    expect(() => assertSafeClipUrl('https://user:pass@example.com')).toThrow(/credentials/i)
  })

  it('rejects localhost, private, link-local, metadata, and IPv6 local addresses', () => {
    for (const url of [
      'http://localhost:3000',
      'http://app.localhost/test',
      'http://printer.local',
      'http://127.0.0.1:8080',
      'http://127.1/admin',
      'http://10.0.0.1',
      'http://172.16.5.1',
      'http://192.168.1.1',
      'http://169.254.169.254/latest/meta-data/',
      'http://[::1]:8000',
      'http://[::ffff:127.0.0.1]/'
    ]) {
      expect(() => assertSafeClipUrl(url)).toThrow()
    }
  })

  it('detects blocked IPv6 ranges', () => {
    expect(isBlockedIp('::1')).toBe(true)
    expect(isBlockedIp('fc00::1')).toBe(true)
    expect(isBlockedIp('fe80::1')).toBe(true)
    expect(isBlockedIp('::ffff:7f00:1')).toBe(true)
    expect(isBlockedIp('2606:2800:220:1:248:1893:25c8:1946')).toBe(false)
  })

  it('rejects hostnames that resolve via DNS to private/loopback IPs', async () => {
    await expect(
      assertSafeClipTarget('https://rebind.example/page', async () => [{ address: '127.0.0.1' }])
    ).rejects.toThrow(/private or loopback/i)
    await expect(
      assertSafeClipTarget('https://rebind.example/page', async () => [
        { address: '93.184.216.34' },
        { address: '169.254.169.254' }
      ])
    ).rejects.toThrow(/private or loopback/i)
    await expect(
      assertSafeClipTarget('https://example.com/page', async () => [{ address: '93.184.216.34' }])
    ).resolves.toMatchObject({ hostname: 'example.com' })
  })
})
