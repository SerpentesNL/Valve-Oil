import { uploadFile, useDirectory } from './files'
import { client } from './printer'
import { t } from '../i18n'

// The VO screen's Custom image screensaver: a picture the operator chooses here, cropped to the screen's shape and
// scaled to its size in the browser, and saved as a JPEG in Moonraker's config root, where installs and updates leave
// it. The VO screen reads it from there (rust/crates/vo-screen/src/data/saver.rs `IMAGE_FILE`).

export const IMAGE_FILE = 'vo_screensaver.jpg'
/** The VO screen's size. The Q2's 480x272 panel draws the same 800x480 screen scaled down. */
export const IMAGE_WIDTH = 800
export const IMAGE_HEIGHT = 480
/** The most the crop zooms in, as a multiple of the zoom that just covers the screen. */
export const MAX_ZOOM = 5
const JPEG_QUALITY = 0.9

export type Size = { width: number; height: number }
/** The middle of the crop, in the picture's pixels. */
export type Point = { x: number; y: number }
export type Crop = { x: number; y: number; width: number; height: number }

/** Picture pixels per frame pixel at `zoom`: at 1 the picture just covers a frame of `frame`'s size. */
export function cropScale(picture: Size, frame: Size, zoom: number): number {
  return Math.max(frame.width / picture.width, frame.height / picture.height) * Math.min(MAX_ZOOM, Math.max(1, zoom))
}

/** `center` moved as little as it takes for the crop to stay inside the picture. */
export function clampCenter(picture: Size, frame: Size, zoom: number, center: Point): Point {
  const s = cropScale(picture, frame, zoom)
  const halfW = frame.width / s / 2
  const halfH = frame.height / s / 2
  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
  return { x: clamp(center.x, halfW, picture.width - halfW), y: clamp(center.y, halfH, picture.height - halfH) }
}

/** The part of the picture a frame of `frame`'s size shows at `zoom` around `center`, in the picture's pixels. */
export function cropRect(picture: Size, frame: Size, zoom: number, center: Point): Crop {
  const s = cropScale(picture, frame, zoom)
  const c = clampCenter(picture, frame, zoom, center)
  const width = frame.width / s
  const height = frame.height / s
  return { x: c.x - width / 2, y: c.y - height / 2, width, height }
}

/** The crop of `picture` drawn at the screen's size over black, as a JPEG. */
export async function renderCrop(picture: CanvasImageSource, crop: Crop): Promise<Blob> {
  const canvas = document.createElement('canvas')
  canvas.width = IMAGE_WIDTH
  canvas.height = IMAGE_HEIGHT
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error(t('settings.touchscreen.image_crop.not_encoded'))
  // A transparent PNG shows black, as the screen around it is.
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, IMAGE_WIDTH, IMAGE_HEIGHT)
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(picture, crop.x, crop.y, crop.width, crop.height, 0, 0, IMAGE_WIDTH, IMAGE_HEIGHT)
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error(t('settings.touchscreen.image_crop.not_encoded')))), 'image/jpeg', JPEG_QUALITY))
}

/** Saves the cropped picture where the VO screen reads it. */
export async function saveScreensaverImage(jpeg: Blob): Promise<void> {
  await uploadFile(new File([jpeg], IMAGE_FILE, { type: 'image/jpeg' }), 'config', '')
}

/**
 * The saved picture's address, with its modified time so a new one isn't taken from the browser's cache: undefined
 * while the folder is read, null when there's none.
 */
export function useScreensaverImage(): string | null | undefined {
  const { dir, error } = useDirectory('config', '', { extended: false })
  if (error) return null
  if (!dir) return undefined
  const file = dir.files.find((f) => f.path === IMAGE_FILE)
  return file ? `${client.fileUrl('config', IMAGE_FILE)}?t=${file.modified}` : null
}
