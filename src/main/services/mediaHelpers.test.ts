import { describe, expect, it } from 'vitest'
import { decodeVaultMediaPath, detectImageMime } from './mediaHelpers'

describe('mediaHelpers', () => {
  it('decodes percent-encoded atom:// paths and strips query/hash', () => {
    expect(
      decodeVaultMediaPath('atom://Library/My%20Video%20%E6%B5%8B%E8%AF%95.mp4?t=1#frag')
    ).toBe('Library/My Video 测试.mp4')
    expect(decodeVaultMediaPath('Assets/100% chart.png')).toBe('Assets/100% chart.png')
  })

  it('detects PNG, JPEG, WebP and GIF from magic bytes and extension fallback', () => {
    expect(
      detectImageMime('a.png', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    ).toBe('image/png')
    expect(detectImageMime('a.png', Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg')
    expect(detectImageMime('a.bin', Buffer.from('RIFF\x00\x00\x00\x00WEBP', 'latin1'))).toBe(
      'image/webp'
    )
    expect(detectImageMime('a.bin', Buffer.from('GIF89a'))).toBe('image/gif')
    expect(detectImageMime('photo.JPG', Buffer.alloc(0))).toBe('image/jpeg')
    expect(detectImageMime('pic.webp', Buffer.alloc(0))).toBe('image/webp')
  })
})
