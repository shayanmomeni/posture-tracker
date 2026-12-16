// Image helpers: resize, canvas, blobs.
import type { Pt } from './geometry'

export const MAX_SIDE = 1920

export function canvasToBlob(c: HTMLCanvasElement, quality = 0.85): Promise<Blob> {
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Could not save the photo'))), 'image/jpeg', quality))
}

/** Draw any image source into a canvas no bigger than MAX_SIDE. `mirror` flips it (front camera). */
export function toCanvas(src: CanvasImageSource, w: number, h: number, mirror = false): HTMLCanvasElement {
  const scale = Math.min(1, MAX_SIDE / Math.max(w, h))
  const c = document.createElement('canvas')
  c.width = Math.round(w * scale)
  c.height = Math.round(h * scale)
  const ctx = c.getContext('2d')!
  if (mirror) {
    ctx.translate(c.width, 0)
    ctx.scale(-1, 1)
  }
  ctx.drawImage(src, 0, 0, c.width, c.height)
  return c
}

/** Load a file or blob (e.g. from the iPhone camera) into a canvas. Respects photo rotation. */
export async function blobToCanvas(blob: Blob): Promise<HTMLCanvasElement> {
  try {
    const bmp = await createImageBitmap(blob, { imageOrientation: 'from-image' })
    const c = toCanvas(bmp, bmp.width, bmp.height)
    bmp.close()
    return c
  } catch {
    const url = URL.createObjectURL(blob)
    try {
      const img = new Image()
      img.src = url
      await img.decode()
      return toCanvas(img, img.naturalWidth, img.naturalHeight)
    } finally {
      URL.revokeObjectURL(url)
    }
  }
}

export const toPx = (pts: Pt[], w: number, h: number): Pt[] => pts.map((p) => ({ ...p, x: p.x * w, y: p.y * h }))

export type SaveResult = 'shared' | 'cancelled' | 'downloaded' | 'need-tap'

/**
 * Save or share a file. On the iPhone the share sheet is the most reliable way ("Save to Files").
 * iOS only opens the share sheet right after a tap. If the file took long to make,
 * the result is 'need-tap': show a button and call this again from that tap.
 */
export async function saveFile(blob: Blob, name: string, allowNeedTap = false): Promise<SaveResult> {
  const file = new File([blob], name, { type: blob.type })
  const isTouch = navigator.maxTouchPoints > 0
  if (isTouch && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] })
      return 'shared'
    } catch (e) {
      if ((e as Error).name === 'AbortError') return 'cancelled'
      if (allowNeedTap && (e as Error).name === 'NotAllowedError') return 'need-tap'
    }
  }
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 30_000)
  return 'downloaded'
}
