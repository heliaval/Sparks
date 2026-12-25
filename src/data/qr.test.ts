import jsQR from 'jsqr'
import qrcode from 'qrcode-generator'
import { expect, test } from 'vitest'
import { qrCode } from './qr'
import { encodeStrip } from './strip'
import { STRIPS } from './strip.fixture'
import type { QrCode } from '../contracts'

/** The code as a camera would see it: `width` pixels across with its quiet zone, turned, blurred by the pixels and a little grey. */
function photo(code: QrCode, width: number, turn = 0.06) {
  const cells = code.length + 8
  const side = Math.ceil(width * 1.5)
  const pixels = new Uint8ClampedArray(side * side * 4)
  const samples = 4
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      let light = 0
      for (let s = 0; s < samples * samples; s++) {
        const px = x + ((s % samples) + 0.5) / samples - side / 2
        const py = y + (Math.floor(s / samples) + 0.5) / samples - side / 2
        const column = ((px * Math.cos(turn) + py * Math.sin(turn)) / width + 0.5) * cells
        const row = ((py * Math.cos(turn) - px * Math.sin(turn)) / width + 0.5) * cells
        const paper = column >= 0 && row >= 0 && column < cells && row < cells
        light += paper && !code[Math.floor(row) - 4]?.[Math.floor(column) - 4] ? 1 : 0
      }
      pixels.set(Array(3).fill(40 + (light / samples ** 2) * 170).concat(255), (y * side + x) * 4)
    }
  }
  return jsQR(pixels, side, side, { inversionAttempts: 'dontInvert' })
}

// 56 letters before the strip, about as long as a free hosting address with a folder gets.
const links = Object.values(STRIPS).map((strip) => `https://sparkcatchers.github.io/spark-catchers/#/strip/${encodeStrip(strip)}`)

test('another decoder reads the strip links back, and the code is version 15 at most', () => {
  for (const link of links) {
    const code = qrCode(link)
    expect((code.length - 17) / 4).toBeLessThanOrEqual(15)
    // Three pixels a dot in the camera picture, then two and a half, as from further away.
    const seen = photo(code, 3 * (code.length + 8))
    expect(seen?.data).toBe(link)
    expect(photo(code, 2.5 * (code.length + 8))?.data).toBe(link)
  }
})

test('other texts work too', () => {
  for (const text of ['A', 'https://a.example/', '0123456789ABCDEFGHIJ', 'Grüße #/card/', `https://a.example/${'x'.repeat(300)}`]) {
    const code = qrCode(text)
    expect(photo(code, 5 * (code.length + 8))?.data).toBe(text)
  }
})

const drawn = (code: QrCode) => code.map((row) => row.map((dark) => (dark ? '#' : '.')).join('')).join('\n')

/** Tries the levels one after the other and lets the package find the size. */
function tried(head: string, tail: string): string {
  let best = ''
  let size = Infinity
  for (const level of ['M', 'Q', 'H'] as const) {
    const code = qrcode(0, level)
    if (head) code.addData(head, 'Byte')
    if (tail) code.addData(tail, 'Alphanumeric')
    code.make()
    if (code.getModuleCount() > size) break
    size = code.getModuleCount()
    best = drawn(Array.from({ length: size }, (_, row) => Array.from({ length: size }, (_, column) => code.isDark(row, column))))
  }
  return best
}

// The last length that fits at each level, from the smallest size to size 15 and a little past it, and one more.
const EDGES = [7, 11, 14, 20, 26, 32, 42, 60, 84, 106, 122, 152, 180, 213, 251, 287, 331, 362, 412, 450]

test('plain texts get the smallest size and the strongest level that fits', () => {
  for (const length of EDGES.flatMap((edge) => [edge, edge + 1])) expect(drawn(qrCode('a'.repeat(length))), `${length} letters`).toBe(tried('a'.repeat(length), ''))
})

test('strip links do too', () => {
  const head = 'https://a.example/#/strip/'
  for (let length = 16; length <= 560; length += 17) {
    const tail = '7Q'.repeat(length).slice(0, length)
    expect(drawn(qrCode(head + tail)), `${length} letters`).toBe(tried(head, tail))
  }
})
