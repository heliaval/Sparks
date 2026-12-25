import qrcode from 'qrcode-generator'
import type { QrCode } from '../contracts'

const LEVELS = ['M', 'Q', 'H'] as const
/** Bytes that fit in the sizes 1 to 15, at each of the levels above. */
const ROOM = [
  [16, 13, 9],
  [28, 22, 16],
  [44, 34, 26],
  [64, 48, 36],
  [86, 62, 46],
  [108, 76, 60],
  [124, 88, 66],
  [154, 110, 86],
  [182, 132, 100],
  [216, 154, 122],
  [254, 180, 140],
  [290, 206, 158],
  [334, 244, 180],
  [365, 261, 197],
  [415, 295, 223],
] as const
/** From this size on the lengths inside the code take more room. */
const LONG = 10

/** The smallest code for a text with at least medium error correction, and as much more as fits in that size. */
export function qrCode(text: string): QrCode {
  // A long tail of digits and capital letters, such as a strip, takes 5.5 dots a letter instead of 8.
  const tail = /[0-9A-Z]{16,}$/.exec(text)?.[0] ?? ''
  // The package writes one byte for each letter, so the text is handed over as its bytes.
  const head = String.fromCharCode(...new TextEncoder().encode(text.slice(0, text.length - tail.length)))
  const make = (size: Parameters<typeof qrcode>[0], level: (typeof LEVELS)[number]) => {
    const code = qrcode(size, level)
    if (head) code.addData(head, 'Byte')
    if (tail) code.addData(tail, 'Alphanumeric')
    code.make()
    return code
  }
  // Worked out instead of tried: making a code to see whether the text fits can take a whole picture's time.
  const bits = (size: number) =>
    (head ? (size < LONG ? 12 : 20) + 8 * head.length : 0) + (tail ? (size < LONG ? 13 : 15) + 11 * (tail.length >> 1) + 6 * (tail.length % 2) : 0)
  const smallest = ROOM.findIndex(([most], i) => bits(i + 1) <= most * 8) + 1
  // Longer than any link of the game: the package finds the size.
  const code = smallest
    ? make(smallest as Parameters<typeof qrcode>[0], LEVELS[ROOM[smallest - 1]!.findLastIndex((bytes) => bits(smallest) <= bytes * 8)]!)
    : make(0, 'M')
  const size = code.getModuleCount()
  return Array.from({ length: size }, (_, row) => Array.from({ length: size }, (_, column) => code.isDark(row, column)))
}
