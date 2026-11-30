export type ShareCardData = {
  title: string
  dateLabel: string
  sets: number
  volume: number
  streak: number
  prs: number
}

const W = 1080
const H = 1920

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  const words = text.split(/\s+/)
  const lines: string[] = []
  let line = ''
  for (const word of words) {
    const next = line ? `${line} ${word}` : word
    if (ctx.measureText(next).width > maxWidth && line) {
      lines.push(line)
      line = word
    } else line = next
  }
  if (line) lines.push(line)
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines)
    kept[maxLines - 1] = kept[maxLines - 1].replace(/\s*\S*$/, '') + '…'
    return kept
  }
  return lines
}

// A 9:16 phone-wallpaper image for Instagram/WhatsApp stories.
export async function renderShareCard(d: ShareCardData): Promise<Blob> {
  await document.fonts?.ready
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')!
  const font = (weight: number, size: number) => `${weight} ${size}px Inter, -apple-system, 'Segoe UI', Roboto, sans-serif`

  const bg = ctx.createLinearGradient(0, 0, W, H)
  bg.addColorStop(0, '#0f2a3a')
  bg.addColorStop(0.55, '#075a38')
  bg.addColorStop(1, '#0b6b8f')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)

  const glow = (x: number, y: number, r: number, color: string) => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r)
    g.addColorStop(0, color)
    g.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = g
    ctx.fillRect(x - r, y - r, r * 2, r * 2)
  }
  glow(920, 260, 620, 'rgba(40,169,232,0.55)')
  glow(120, 1500, 700, 'rgba(104,214,232,0.35)')
  glow(980, 1750, 420, 'rgba(243,38,58,0.45)')

  // Speed stripes: the "K" motif from the logo, moving forward.
  ctx.save()
  ctx.translate(W / 2, H / 2)
  ctx.rotate(-Math.PI / 7)
  for (let i = -8; i <= 8; i++) {
    ctx.fillStyle = i % 3 === 0 ? 'rgba(243,38,58,0.16)' : 'rgba(255,255,255,0.05)'
    ctx.fillRect(-1400, i * 150, 2800, i % 3 === 0 ? 18 : 6)
  }
  ctx.restore()

  ctx.font = font(700, 76)
  ctx.textAlign = 'left'
  const brandX = W / 2 - ctx.measureText('kinetic.').width / 2
  ctx.fillStyle = '#ffffff'
  ctx.fillText('kinetic', brandX, 200)
  ctx.fillStyle = '#f3263a'
  ctx.fillText('.', brandX + ctx.measureText('kinetic').width, 200)
  ctx.textAlign = 'center'

  ctx.fillStyle = 'rgba(255,255,255,0.7)'
  ctx.font = font(600, 34)
  ctx.fillText(d.dateLabel.toUpperCase(), W / 2, 290)

  // Tick badge
  const cy = 620
  ctx.fillStyle = 'rgba(104,214,232,0.18)'
  ctx.beginPath()
  ctx.arc(W / 2, cy, 230, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#68d6e8'
  ctx.beginPath()
  ctx.arc(W / 2, cy, 170, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = '#0f2a3a'
  ctx.lineWidth = 34
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.beginPath()
  ctx.moveTo(W / 2 - 75, cy + 5)
  ctx.lineTo(W / 2 - 18, cy + 62)
  ctx.lineTo(W / 2 + 85, cy - 60)
  ctx.stroke()

  ctx.fillStyle = '#ffffff'
  ctx.font = font(800, 108)
  ctx.fillText('WORKOUT', W / 2, 1000)
  ctx.fillText('COMPLETE', W / 2, 1112)

  ctx.fillStyle = '#68d6e8'
  ctx.font = font(600, 50)
  wrap(ctx, d.title, W - 200, 2).forEach((line, i) => ctx.fillText(line, W / 2, 1210 + i * 62))

  const stats = [
    { value: String(d.sets), label: d.sets === 1 ? 'SET' : 'SETS' },
    d.volume > 0 ? { value: d.volume >= 10000 ? `${(d.volume / 1000).toFixed(1)}t` : `${d.volume.toLocaleString('en-ZA')}`, label: d.volume >= 10000 ? 'LIFTED' : 'KG LIFTED' } : null,
    { value: String(d.streak), label: 'DAY STREAK' },
    d.prs > 0 ? { value: String(d.prs), label: d.prs === 1 ? 'NEW PB' : 'NEW PBs' } : null,
  ].filter(Boolean) as { value: string; label: string }[]

  const gap = 30
  const boxW = stats.length > 3 ? 210 : 280
  const startX = W / 2 - (stats.length * boxW + (stats.length - 1) * gap) / 2
  stats.forEach((s, i) => {
    const x = startX + i * (boxW + gap)
    ctx.fillStyle = 'rgba(255,255,255,0.1)'
    roundRect(ctx, x, 1360, boxW, 220, 40)
    ctx.fill()
    ctx.fillStyle = '#ffffff'
    ctx.font = font(800, stats.length > 3 ? 68 : 84)
    ctx.fillText(s.value, x + boxW / 2, 1475)
    ctx.fillStyle = 'rgba(255,255,255,0.7)'
    ctx.font = font(700, stats.length > 3 ? 22 : 26)
    ctx.fillText(s.label, x + boxW / 2, 1532)
  })

  ctx.fillStyle = '#ffffff'
  ctx.font = font(700, 46)
  ctx.fillText('Every workout moves you forward.', W / 2, 1740)
  ctx.fillStyle = 'rgba(255,255,255,0.55)'
  ctx.font = font(500, 30)
  ctx.fillText('kinetic-flax-nine.vercel.app', W / 2, 1800)

  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not create image'))), 'image/png'))
}

export async function shareImage(blob: Blob, filename: string, text: string): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const file = new File([blob], filename, { type: 'image/png' })
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], text })
      return 'shared'
    } catch (err) {
      if ((err as Error).name === 'AbortError') return 'cancelled'
    }
  }
  downloadImage(blob, filename)
  return 'downloaded'
}

export function downloadImage(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
