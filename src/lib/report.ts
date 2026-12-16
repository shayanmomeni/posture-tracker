// Draws the one-page weekly report as an image (to show my physio).
import type { SummaryLine } from './summary'
import { STATUS_COLOR } from './noise'

export interface ReportInput {
  title: string
  subtitle: string
  photos: { label: string; image: CanvasImageSource; w: number; h: number }[]
  posture: SummaryLine[]
  tests: SummaryLine[]
  extra: string[]
  footer: string
}

function wrap(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const out: string[] = []
  let line = ''
  for (const word of text.split(' ')) {
    const t = line ? line + ' ' + word : word
    if (ctx.measureText(t).width > maxW && line) {
      out.push(line)
      line = word
    } else line = t
  }
  if (line) out.push(line)
  return out
}

/** Print-friendly colours for a white page. */
const INK: Record<string, string> = { ...STATUS_COLOR, baseline: '#555', same: '#777', improved: '#0a7d55', worse: '#c0392b', 'pending-better': '#4c7a2a', 'pending-worse': '#a56a00' }

export function renderReport(r: ReportInput): HTMLCanvasElement {
  const W = 1240
  const M = 60
  const c = document.createElement('canvas')
  c.width = W
  c.height = 4000
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, W, c.height)
  let y = M + 40
  ctx.fillStyle = '#111'
  ctx.font = 'bold 46px -apple-system, Helvetica, Arial, sans-serif'
  ctx.fillText(r.title, M, y)
  y += 40
  ctx.font = '24px -apple-system, Helvetica, Arial, sans-serif'
  ctx.fillStyle = '#555'
  ctx.fillText(r.subtitle, M, y)
  y += 30

  if (r.photos.length) {
    const gap = 16
    const pw = Math.min(260, (W - 2 * M - gap * (r.photos.length - 1)) / r.photos.length)
    const ph = Math.max(...r.photos.map((p) => (pw * p.h) / p.w))
    r.photos.forEach((p, i) => {
      const x = M + i * (pw + gap)
      ctx.drawImage(p.image, x, y, pw, (pw * p.h) / p.w)
      ctx.fillStyle = '#333'
      ctx.font = '20px -apple-system, Helvetica, Arial, sans-serif'
      ctx.fillText(p.label, x, y + ph + 26)
    })
    y += ph + 50
  }

  const section = (title: string, lines: { text: string; color: string }[]) => {
    if (!lines.length) return
    y += 58
    ctx.fillStyle = '#111'
    ctx.font = 'bold 28px -apple-system, Helvetica, Arial, sans-serif'
    ctx.fillText(title, M, y)
    y += 12
    ctx.font = '22px -apple-system, Helvetica, Arial, sans-serif'
    for (const l of lines) {
      for (const [i, part] of wrap(ctx, l.text, W - 2 * M - 30).entries()) {
        y += 30
        if (i === 0) {
          ctx.fillStyle = l.color
          ctx.beginPath()
          ctx.arc(M + 8, y - 8, 6, 0, Math.PI * 2)
          ctx.fill()
        }
        ctx.fillStyle = '#222'
        ctx.fillText(part, M + 28, y)
      }
    }
  }
  section('Posture: baseline → latest', r.posture.map((l) => ({ text: l.text, color: INK[l.status] })))
  section('Movement tests and pain: first → latest', r.tests.map((l) => ({ text: l.text, color: INK[l.status] })))
  section('Notes', r.extra.map((t) => ({ text: t, color: '#777' })))

  y += 50
  ctx.fillStyle = '#777'
  ctx.font = '18px -apple-system, Helvetica, Arial, sans-serif'
  for (const part of wrap(ctx, r.footer, W - 2 * M)) {
    ctx.fillText(part, M, y)
    y += 24
  }
  y += M - 20

  const out = document.createElement('canvas')
  out.width = W
  out.height = Math.min(c.height, Math.ceil(y))
  out.getContext('2d')!.drawImage(c, 0, 0)
  return out
}
