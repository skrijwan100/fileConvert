import { zip } from 'fflate'

export const imageExtensions = ['jpg', 'jpeg', 'png', 'webp', 'bmp', 'gif', 'avif']
const officeExtensions = ['doc', 'docx', 'odt', 'rtf', 'txt', 'xls', 'xlsx', 'ppt', 'pptx']
export const supportedExtensions = ['pdf', ...officeExtensions, ...imageExtensions]

// Keep the exported image in range when file managers count either 1,000 or 1,024 bytes per KB.
const MIN_BYTES = 102_400
const MAX_BYTES = 300_000
const A4_WIDTH_MM = 210
const A4_HEIGHT_MM = 297

function getExtension(name) {
  return name.includes('.') ? name.split('.').at(-1).toLowerCase() : ''
}

function outputBasename(name) {
  const cleaned = name.replace(/\.[^.]+$/, '').replace(/[<>:"/\\|?*]/g, '_')
  const safe = Array.from(cleaned, (character) => {
    const code = character.charCodeAt(0)
    return code < 32 || code === 127 ? '_' : character
  }).join('').slice(0, 180).toWellFormed().replace(/[. ]+$/, '') || 'image'
  return /^(con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i.test(safe) ? `_${safe}` : safe
}

export function fileKind(file) {
  const extension = getExtension(file.name)
  if (extension === 'pdf' || file.type === 'application/pdf') return 'pdf'
  if (officeExtensions.includes(extension)) return 'office'
  if (imageExtensions.includes(extension) || /^image\/(jpeg|png|webp|bmp|gif|avif)$/.test(file.type)) return 'image'
  return 'unsupported'
}

function makeCanvas(width, height) {
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(width))
  canvas.height = Math.max(1, Math.round(height))
  return canvas
}

function imageCanvas(source, width, height) {
  const canvas = makeCanvas(width, height)
  const context = canvas.getContext('2d', { alpha: false })
  context.fillStyle = '#fff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.imageSmoothingQuality = 'high'
  context.drawImage(source, 0, 0, canvas.width, canvas.height)
  return canvas
}

function encodeJpeg(canvas, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob?.type === 'image/jpeg') resolve(blob)
      else reject(new Error('Your browser could not create the JPG.'))
    }, 'image/jpeg', quality)
  })
}

async function meetMinimumSize(blob) {
  if (blob.size >= MIN_BYTES) return blob

  // Add valid JPEG application segments after existing headers to keep every pixel unchanged.
  const bytes = new Uint8Array(await blob.arrayBuffer())
  let offset = 2
  while (offset + 4 <= bytes.length && bytes[offset] === 0xff &&
    ((bytes[offset + 1] >= 0xe0 && bytes[offset + 1] <= 0xef) || bytes[offset + 1] === 0xfe)) {
    offset += 2 + (bytes[offset + 2] * 256 + bytes[offset + 3])
  }

  const segments = [blob.slice(0, offset)]
  let remaining = Math.max(4, MIN_BYTES - blob.size)
  while (remaining > 0) {
    const size = Math.max(4, Math.min(65_537, remaining))
    const segment = new Uint8Array(size)
    new DataView(segment.buffer).setUint16(2, size - 2)
    segment[0] = 0xff
    segment[1] = 0xef
    segments.push(segment)
    remaining -= size
  }
  return new Blob([...segments, blob.slice(offset)], { type: blob.type })
}

function scaledDimensions(canvas, scale) {
  return [Math.max(1, Math.floor(canvas.width * scale)), Math.max(1, Math.floor(canvas.height * scale))]
}

async function fitJpeg(source, { dimensionsAtScale = scaledDimensions, encode = encodeJpeg } = {}) {
  let canvas = source
  try {
    for (;;) {
      const highQuality = await encode(canvas, 0.98)
      if (highQuality.size <= MAX_BYTES) return meetMinimumSize(highQuality)

      const minimumQuality = 0.78
      let best = await encode(canvas, minimumQuality)
      if (best.size <= MAX_BYTES) {
        let low = minimumQuality
        let high = 0.98
        for (let attempt = 0; attempt < 6; attempt += 1) {
          const quality = (low + high) / 2
          const candidate = await encode(canvas, quality)
          if (candidate.size <= MAX_BYTES) {
            low = quality
            best = candidate
          } else {
            high = quality
          }
        }
        return meetMinimumSize(best)
      }

      const scale = Math.max(0.55, Math.min(0.88, 0.95 * Math.sqrt(MAX_BYTES / best.size)))
      const [width, height] = dimensionsAtScale(canvas, scale)
      if (width === canvas.width && height === canvas.height) break
      const next = imageCanvas(source, width, height)
      if (canvas !== source) canvas.width = canvas.height = 0
      canvas = next
    }
    throw new Error('This image could not be fitted to 100–300 KB.')
  } finally {
    if (canvas !== source) canvas.width = canvas.height = 0
  }
}

async function openImage(file) {
  try {
    return await createImageBitmap(file)
  } catch (error) {
    throw new Error(`Could not open “${file.name}”. Choose a readable image file.`, { cause: error })
  }
}

async function convertImage(file) {
  const image = await openImage(file)
  let canvas
  try {
    const scale = Math.min(1, 3600 / Math.max(image.width, image.height), Math.sqrt(8_000_000 / (image.width * image.height)))
    canvas = imageCanvas(image, image.width * scale, image.height * scale)
    return await fitJpeg(canvas)
  } finally {
    image.close()
    if (canvas) canvas.width = canvas.height = 0
  }
}

function a4Dimensions(canvas, scale) {
  const pixelsPerMm = Math.max(1, Math.floor(canvas.width * scale / A4_WIDTH_MM))
  return [A4_WIDTH_MM * pixelsPerMm, A4_HEIGHT_MM * pixelsPerMm]
}

async function encodeA4Jpeg(canvas, quality) {
  const blob = await encodeJpeg(canvas, quality)
  const header = new Uint8Array(await blob.slice(0, 20).arrayBuffer())
  const hasJfif = header[2] === 0xff && header[3] === 0xe0 &&
    String.fromCharCode(...header.subarray(6, 11)) === 'JFIF\0'
  const density = canvas.width / A4_WIDTH_MM * 10

  // JFIF density units of 2 express pixels per centimeter.
  const segment = hasJfif
    ? header.subarray(2)
    : new Uint8Array([0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 2, 2, 0, 0, 0, 0, 0, 0])
  const fields = new DataView(segment.buffer, segment.byteOffset, segment.byteLength)
  fields.setUint8(11, 2)
  fields.setUint16(12, density)
  fields.setUint16(14, density)
  return new Blob([header.subarray(0, 2), segment, blob.slice(hasJfif ? 20 : 2)], { type: blob.type })
}

function pictureLayout(images, size, horizontal) {
  const { width, height } = size
  const margin = width * 0.045
  const gap = width * 0.025
  const innerWidth = width - 2 * margin
  const innerHeight = height - 2 * margin
  const slotWidth = horizontal ? (innerWidth - gap) / 2 : innerWidth
  const slotHeight = horizontal ? innerHeight : (innerHeight - gap) / 2
  const pictures = images.map((image) => {
    const scale = Math.min(slotWidth / image.width, slotHeight / image.height)
    return { image, width: image.width * scale, height: image.height * scale }
  })
  const [first, second] = pictures
  const firstArea = first.width * first.height
  const secondArea = second.width * second.height
  // The harmonic mean favors layouts where both pictures have room.
  const score = 2 * firstArea * secondArea / (firstArea + secondArea)
  let offset = horizontal
    ? (width - first.width - second.width - gap) / 2
    : (height - first.height - second.height - gap) / 2
  const positions = pictures.map((picture) => {
    const x = horizontal ? offset : (width - picture.width) / 2
    const y = horizontal ? (height - picture.height) / 2 : offset
    offset += (horizontal ? picture.width : picture.height) + gap
    return { ...picture, x, y }
  })
  return { positions, score, arrangement: horizontal ? 'Side by side' : 'Top and bottom' }
}

export async function combinePictures(files) {
  if (files.length !== 2 || files.some((file) => fileKind(file) !== 'image')) {
    throw new Error('Choose exactly two supported pictures.')
  }

  const images = []
  let canvas
  try {
    for (const file of files) images.push(await openImage(file))
    canvas = makeCanvas(A4_WIDTH_MM * 12, A4_HEIGHT_MM * 12)
    const sideBySide = pictureLayout(images, canvas, true)
    const stacked = pictureLayout(images, canvas, false)
    const layout = sideBySide.score >= stacked.score ? sideBySide : stacked
    const context = canvas.getContext('2d', { alpha: false })
    context.fillStyle = '#fff'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.imageSmoothingQuality = 'high'
    for (const { image, x, y, width, height } of layout.positions) {
      context.drawImage(image, x, y, width, height)
    }

    const blob = await fitJpeg(canvas, { dimensionsAtScale: a4Dimensions, encode: encodeA4Jpeg })
    return { blob, arrangement: layout.arrangement }
  } finally {
    for (const image of images) image.close()
    if (canvas) canvas.width = canvas.height = 0
  }
}

async function officeToPdf(file, onProgress) {
  if (typeof WebAssembly.Suspending !== 'function') {
    throw new Error('Office conversion needs a browser with WebAssembly JSPI support, such as current Chrome or Edge.')
  }
  onProgress('Reading document layout…')
  const assets = new URL(`${import.meta.env.BASE_URL}converter-assets/office/`, window.location.href)
  const { convert } = await import(/* @vite-ignore */ new URL('libreoffice.js', assets).href)
  try {
    const [pdf] = await convert(
      [{ name: `document.${getExtension(file.name)}`, bytes: await file.arrayBuffer() }],
      'pdf',
      { version: '0.2.0', timeoutMs: 120_000 },
    )
    return pdf.bytes
  } catch (error) {
    if (error.message === 'LibreOffice timed out') {
      throw new Error('The document conversion timed out. Try again or save the document as a PDF first.', { cause: error })
    }
    throw new Error('This document could not be opened. Check that it is valid and password-free.', { cause: error })
  }
}

async function renderPdf(data, onProgress) {
  const [{ getDocument, GlobalWorkerOptions }, { default: workerUrl }] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ])
  GlobalWorkerOptions.workerSrc = workerUrl
  const assets = new URL(`${import.meta.env.BASE_URL}converter-assets/pdf/`, window.location.href).href
  const task = getDocument({
    data,
    cMapUrl: `${assets}cmaps/`,
    standardFontDataUrl: `${assets}standard_fonts/`,
    wasmUrl: `${assets}wasm/`,
    iccUrl: `${assets}iccs/`,
    enableXfa: true,
  })

  try {
    const pdf = await task.promise
    if (pdf.isPureXfa) throw new Error('This dynamic PDF form must be saved as a standard PDF first.')
    if (!pdf.numPages) throw new Error('This document has no pages to convert.')
    const images = []
    for (let index = 1; index <= pdf.numPages; index += 1) {
      onProgress(`Rendering page ${index} of ${pdf.numPages}…`)
      const page = await pdf.getPage(index)
      const original = page.getViewport({ scale: 1 })
      const viewport = page.getViewport({ scale: 2350 / Math.max(original.width, original.height) })
      const canvas = makeCanvas(viewport.width, viewport.height)
      try {
        await page.render({ canvas, viewport, background: '#fff', intent: 'print' }).promise
        images.push(await fitJpeg(canvas))
      } finally {
        page.cleanup()
        canvas.width = canvas.height = 0
      }
    }
    return images
  } catch (error) {
    if (error.name === 'PasswordException') throw new Error('Remove the PDF password and try again.', { cause: error })
    if (error.name === 'InvalidPDFException') throw new Error('This PDF is invalid or damaged.', { cause: error })
    throw error
  } finally {
    await task.destroy()
  }
}

export async function convertFile(file, onProgress) {
  const kind = fileKind(file)
  if (kind === 'unsupported') throw new Error('This file format is unsupported.')
  if (!file.size) throw new Error('This file is empty.')

  const blobs = kind === 'image'
    ? [await convertImage(file)]
    : await renderPdf(kind === 'pdf' ? await file.arrayBuffer() : await officeToPdf(file, onProgress), onProgress)
  const basename = outputBasename(file.name)
  const digits = String(blobs.length).length

  return blobs.map((blob, index) => ({
    name: `${basename}${blobs.length > 1 ? `-page-${String(index + 1).padStart(digits, '0')}` : ''}.jpg`,
    blob,
  }))
}

export async function downloadImages(images) {
  const entries = Object.create(null)
  const usedNames = new Set()

  for (const { name, blob } of images) {
    if (blob.size < MIN_BYTES || blob.size > MAX_BYTES) {
      throw new Error('An image is outside the required size range.')
    }
    let entryName = name
    let suffix = 2
    while (usedNames.has(entryName.toLowerCase())) {
      entryName = `${name.slice(0, -4)} (${suffix}).jpg`
      suffix += 1
    }
    usedNames.add(entryName.toLowerCase())
    entries[entryName] = new Uint8Array(await blob.arrayBuffer())
  }

  const archive = await new Promise((resolve, reject) => {
    zip(entries, { level: 0 }, (error, bytes) => error ? reject(error) : resolve(bytes))
  })
  downloadBlob(new Blob([archive], { type: 'application/zip' }), 'fileframe-images.zip')
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 30_000)
}
