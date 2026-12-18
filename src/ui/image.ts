// The original document never enters the workspace. Decode in an inert image
// context and store a bounded transparent bitmap under a data-only image CSP.
export async function symbolImage(file: File) {
  if (file.size > 1000000 || !['image/png', 'image/svg+xml'].includes(file.type)) throw Error()
  const data = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = reject
    reader.readAsDataURL(file)
  })
  const image = new Image()
  image.src = data
  await image.decode()
  const w = image.naturalWidth,
    h = image.naturalHeight
  if (!w || !h || w > 4096 || h > 4096) throw Error()
  const canvas = document.createElement('canvas')
  let x = 0, y = 0, sw = w, sh = h
  if (file.type === 'image/png') {
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!
    ctx.drawImage(image, 0, 0)
    const { data: rgba } = ctx.getImageData(0, 0, w, h)
    let left = w, right = -1, top = h, bottom = -1
    for (let row = 0; row < h; row++) {
      for (let col = 0; col < w; col++) {
        if (!rgba[4 * (row * w + col) + 3]) continue
        left = Math.min(left, col)
        right = Math.max(right, col)
        top = Math.min(top, row)
        bottom = Math.max(bottom, row)
      }
    }
    if (right < 0) throw Error()
    x = left
    y = top
    sw = right - left + 1
    sh = bottom - top + 1
  }
  const s = Math.min(file.type === 'image/png' ? 1 : Infinity, 512 / Math.max(sw, sh))
  canvas.width = Math.max(1, Math.round(sw * s))
  canvas.height = Math.max(1, Math.round(sh * s))
  const ctx = canvas.getContext('2d')!
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(image, x, y, sw, sh, 0, 0, canvas.width, canvas.height)
  // Store newly imported symbol artwork as luminance plus the original alpha.
  // The appearance color is assigned independently when the symbol is drawn.
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height)
  for (let i = 0; i < pixels.data.length; i += 4) {
    const shade = Math.round(
      0.2126 * pixels.data[i] + 0.7152 * pixels.data[i + 1] + 0.0722 * pixels.data[i + 2],
    )
    pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = shade
  }
  ctx.putImageData(pixels, 0, 0)
  return canvas.toDataURL('image/png')
}
