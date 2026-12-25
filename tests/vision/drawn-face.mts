/** A drawn face with light and shadow, to try the face model without a person. */
export interface Drawn {
  /** How far each eye is open, 0 to 1. Left and right in the picture. */
  eyes: [number, number]
  /** Width of the mouth as a share of the calm one, how far the lips are apart (0 to 1), and how far its corners go up. */
  wide: number
  open: number
  lift: number
}
export const DRAWN = {
  straight: { eyes: [1, 1], wide: 1, open: 0, lift: 0 },
  smile: { eyes: [0.8, 0.8], wide: 1.4, open: 0, lift: 0.5 },
  laugh: { eyes: [0.5, 0.5], wide: 1.45, open: 0.7, lift: 0.5 },
  surprise: { eyes: [1.4, 1.4], wide: 0.75, open: 1, lift: 0 },
  wink: { eyes: [1, 0], wide: 1, open: 0, lift: 0 },
} satisfies Record<string, Drawn>

/** Draws the head around `x`, `y` with radius `r`, from the crown to the chin about 2.4 `r` high. */
export function drawFace(c: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, x: number, y: number, r: number, { eyes, wide, open, lift }: Drawn, skin: [number, number, number] = [205, 160, 132]): void {
  const tone = (k: number, a = 1) => `rgb(${skin.map((v) => Math.min(255, v * k)).join(' ')} / ${a})`
  const blob = (bx: number, by: number, rx: number, ry: number, color: string, clear: string) => {
    c.save()
    c.translate(bx, by)
    c.scale(rx, ry)
    const fill = c.createRadialGradient(0, 0, 0, 0, 0, 1)
    fill.addColorStop(0, color)
    fill.addColorStop(1, clear)
    c.fillStyle = fill
    c.fillRect(-1, -1, 2, 2)
    c.restore()
  }
  const soft = (bx: number, by: number, rx: number, ry: number, k: number, a: number) => blob(bx, by, rx, ry, tone(k, a), tone(k, 0))
  c.save()
  c.translate(x, y)
  c.scale(r, r)
  // Neck, hair, ears
  c.fillStyle = tone(0.72)
  c.fillRect(-0.42, 0.7, 0.84, 1)
  c.fillStyle = '#2e2420'
  c.beginPath()
  c.ellipse(0, -0.25, 0.98, 1.05, 0, 0, 7)
  c.fill()
  c.fillStyle = tone(0.85)
  for (const side of [-1, 1]) {
    c.beginPath()
    c.ellipse(side * 0.88, 0.1, 0.13, 0.24, 0, 0, 7)
    c.fill()
  }
  // The head is lit from the front
  const face = new Path2D()
  face.moveTo(-0.84, -0.2)
  face.bezierCurveTo(-0.84, -1, 0.84, -1, 0.84, -0.2)
  face.bezierCurveTo(0.84, 0.6, 0.5, 1.2, 0, 1.22)
  face.bezierCurveTo(-0.5, 1.2, -0.84, 0.6, -0.84, -0.2)
  const light = c.createRadialGradient(0, -0.05, 0.2, 0, 0.1, 1.2)
  light.addColorStop(0, tone(1.12))
  light.addColorStop(0.6, tone(1))
  light.addColorStop(1, tone(0.62))
  c.fillStyle = light
  c.fill(face)
  c.save()
  c.clip(face)
  // Sockets, cheeks, nose, chin
  for (const side of [-1, 1]) {
    soft(side * 0.36, -0.12, 0.32, 0.2, 0.68, 0.7)
    soft(side * 0.45, 0.35, 0.3, 0.24, 1.2, 0.6)
    soft(side * 0.17, 0.3, 0.1, 0.22, 0.65, 0.55)
  }
  soft(0, 0.12, 0.09, 0.45, 1.3, 0.9)
  soft(0, 0.36, 0.14, 0.12, 1.25, 0.8)
  soft(0, 0.48, 0.24, 0.07, 0.45, 0.8)
  soft(-0.08, 0.44, 0.05, 0.03, 0.2, 0.9)
  soft(0.08, 0.44, 0.05, 0.03, 0.2, 0.9)
  soft(0, 1.02, 0.25, 0.12, 1.15, 0.6)
  c.restore()
  for (const side of [-1, 1] as const) {
    const how = eyes[side < 0 ? 0 : 1]
    c.save()
    c.translate(side * 0.36, -0.1)
    const high = 0.085 * how
    const lids = new Path2D()
    lids.moveTo(-0.19, 0.01)
    lids.quadraticCurveTo(0, -high * 2.1, 0.19, 0.01)
    lids.quadraticCurveTo(0, high * 1.7, -0.19, 0.01)
    c.save()
    c.clip(lids)
    c.fillStyle = '#eee9e4'
    c.fillRect(-0.3, -0.3, 0.6, 0.6)
    c.fillStyle = '#4a3222'
    c.beginPath()
    c.arc(0, -0.01, 0.085, 0, 7)
    c.fill()
    c.fillStyle = '#0c0807'
    c.beginPath()
    c.arc(0, -0.01, 0.042, 0, 7)
    c.fill()
    c.fillStyle = '#fff'
    c.fillRect(0.015, -0.05, 0.025, 0.025)
    c.restore()
    c.strokeStyle = '#2a1a14'
    c.lineWidth = 0.035
    c.beginPath()
    c.moveTo(-0.2, 0.015)
    c.quadraticCurveTo(0, how ? -high * 2.1 : 0.06, 0.2, 0.015)
    c.stroke()
    c.strokeStyle = tone(0.6)
    c.lineWidth = 0.02
    c.beginPath()
    c.moveTo(-0.19, 0.02)
    c.quadraticCurveTo(0, how ? high * 1.7 : 0.075, 0.19, 0.02)
    c.stroke()
    c.beginPath()
    c.moveTo(-0.2, -0.07)
    c.quadraticCurveTo(0, -0.1 - high * 1.6, 0.2, -0.06)
    c.stroke()
    // Brow
    c.strokeStyle = '#33251f'
    c.lineWidth = 0.07
    c.lineCap = 'round'
    c.beginPath()
    c.moveTo(-0.2, -0.2 - 0.06 * how + (side < 0 ? 0.03 : 0))
    c.quadraticCurveTo(0, -0.29 - 0.06 * how, 0.2, -0.2 - 0.06 * how + (side > 0 ? 0.03 : 0))
    c.stroke()
    c.restore()
  }
  // Mouth: lips around a dark gap with teeth
  const [w, up, gap] = [0.27 * wide, 0.16 * lift, 0.34 * open]
  c.save()
  c.translate(0, 0.7)
  const lips = (inner: number) => {
    const path = new Path2D()
    path.moveTo(-w, -up)
    path.quadraticCurveTo(-w * 0.35, -inner * 0.75 - gap * 0.25 + up * 0.5, 0, -inner * 0.6 - gap * 0.25 + up * 0.5)
    path.quadraticCurveTo(w * 0.35, -inner * 0.75 - gap * 0.25 + up * 0.5, w, -up)
    path.quadraticCurveTo(0, (inner + gap) * 1.6 + up * 1.4, -w, -up)
    return path
  }
  c.fillStyle = `rgb(${skin[0] * 0.82} ${skin[1] * 0.52} ${skin[2] * 0.52})`
  c.fill(lips(0.1))
  if (open) {
    c.save()
    c.clip(lips(0.005))
    c.fillStyle = '#2a0d0e'
    c.fillRect(-1, -1, 2, 2)
    if (lift) {
      c.fillStyle = '#efeae2'
      c.fillRect(-w * 0.8, -0.3, w * 1.6, 0.3 + gap * 0.25)
    }
    c.restore()
  } else {
    c.strokeStyle = '#5a2a28'
    c.lineWidth = 0.025
    c.beginPath()
    c.moveTo(-w, -up)
    c.quadraticCurveTo(0, up * 1.4, w, -up)
    c.stroke()
  }
  c.restore()
  c.restore()
}
