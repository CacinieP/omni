import { lookup } from 'node:dns/promises'
import { isIP } from 'node:net'

/**
 * SSRF & protocol guard for web clipping (`media:clip-url`).
 * Only public http(s) URLs are allowed; loopback, private, link-local, CGNAT
 * and special-use addresses are rejected both syntactically and after DNS lookup.
 */

const BLOCKED_HOSTNAMES = new Set(['localhost', 'localhost.localdomain', '0.0.0.0'])

function parseIpv4Octets(ip: string): [number, number, number, number] | null {
  const parts = ip.split('.')
  if (parts.length !== 4) return null
  const nums = parts.map((p) => (/^\d+$/.test(p) ? Number(p) : -1))
  if (nums.some((n) => n < 0 || n > 255)) return null
  return nums as [number, number, number, number]
}

function isBlockedIpv4(ip: string): boolean {
  const o = parseIpv4Octets(ip)
  if (!o) return true
  const [a, b] = o
  if (a === 0) return true // 0.0.0.0/8 "this network"
  if (a === 10) return true // 10.0.0.0/8 RFC1918
  if (a === 100 && b >= 64 && b <= 127) return true // 100.64.0.0/10 CGNAT
  if (a === 127) return true // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true // 169.254.0.0/16 link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true // 172.16.0.0/12 RFC1918
  if (a === 192 && b === 168) return true // 192.168.0.0/16 RFC1918
  if (a === 192 && b === 0 && o[2] === 0) return true // 192.0.0.0/24 IETF protocol assignments
  if (a === 198 && (b === 18 || b === 19)) return true // 198.18.0.0/15 benchmarking
  if (a >= 224) return true // multicast / reserved / broadcast
  return false
}

export function isBlockedIp(rawIp: string): boolean {
  const ip = rawIp
    .trim()
    .replace(/^\[|\]$/g, '')
    .split('%')[0]
    .toLowerCase()
  const version = isIP(ip)
  if (version === 4) return isBlockedIpv4(ip)
  if (version === 6) {
    if (ip === '::' || ip === '::1') return true
    // IPv4-mapped IPv6 (::ffff:127.0.0.1 or ::ffff:7f00:1)
    const mappedV4 = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(ip)
    if (mappedV4) return isBlockedIpv4(mappedV4[1])
    const mappedHex = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(ip)
    if (mappedHex) {
      const hi = parseInt(mappedHex[1], 16)
      const lo = parseInt(mappedHex[2], 16)
      return isBlockedIpv4(`${hi >> 8}.${hi & 0xff}.${lo >> 8}.${lo & 0xff}`)
    }
    // Unique local (fc00::/7), link-local (fe80::/10), multicast (ff00::/8)
    const firstGroup = parseInt(ip.split(':')[0] || '0', 16)
    if ((firstGroup & 0xfe00) === 0xfc00) return true // fc00::/7
    if ((firstGroup & 0xffc0) === 0xfe80) return true // fe80::/10
    if ((firstGroup & 0xff00) === 0xff00) return true // ff00::/8
    return false
  }
  return false
}

export function assertSafeClipUrl(rawUrl: string): URL {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    throw new Error('URL is required')
  }
  let parsed: URL
  try {
    parsed = new URL(rawUrl.trim())
  } catch {
    throw new Error('Invalid URL')
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(
      `Unsupported URL protocol: ${parsed.protocol} (only http and https are allowed)`
    )
  }
  if (parsed.username || parsed.password) {
    throw new Error('URLs containing embedded credentials are not allowed')
  }
  const host = parsed.hostname.toLowerCase().replace(/\.$/, '')
  if (
    !host ||
    BLOCKED_HOSTNAMES.has(host) ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    throw new Error('Refusing to clip local or internal host')
  }
  const bare = host.replace(/^\[|\]$/g, '')
  if (isIP(bare) && isBlockedIp(bare)) {
    throw new Error('Refusing to clip private or loopback IP address')
  }
  return parsed
}

export type ResolveHost = (hostname: string) => Promise<{ address: string }[]>

export async function assertSafeClipTarget(
  rawUrl: string,
  resolveHost: ResolveHost = (hostname) => lookup(hostname, { all: true })
): Promise<URL> {
  const parsed = assertSafeClipUrl(rawUrl)
  const bare = parsed.hostname.replace(/^\[|\]$/g, '')
  if (isIP(bare)) return parsed
  const records = await resolveHost(bare)
  if (records.length === 0) {
    throw new Error('Could not resolve host')
  }
  for (const record of records) {
    if (isBlockedIp(record.address)) {
      throw new Error('Refusing to clip host resolving to a private or loopback IP address')
    }
  }
  return parsed
}
