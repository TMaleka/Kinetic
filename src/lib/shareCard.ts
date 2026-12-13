export type ShareStat = { value: string; label: string }

export type DayMark = 'done' | 'missed' | 'planned' | 'rest'

/** What goes on a story card. Never put body measurements, notes or photos in here. */
export type ShareCard =
  | { kind: 'workout'; title: string; dateLabel: string; stats: ShareStat[] }
  | { kind: 'pb'; exercise: string; dateLabel: string; now: string; before?: string; gain?: string }
  | { kind: 'week'; rangeLabel: string; done: number; planned: number; days: DayMark[]; stats: ShareStat[] }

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

const font = (weight: number, size: number) => `${weight} ${size}px Inter, -apple-system, 'Segoe UI', Roboto, sans-serif`

function background(ctx: CanvasRenderingContext2D) {
  const bg = ctx.createLinearGradient(0, 0, W, H)
  bg.addColorStop(0, '#0f2a3a')
  bg.addColorStop(0.55, '#0e4f78')
  bg.addColorStop(1, '#1787c4')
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
  glow(980, 1750, 420, 'rgba(40,169,232,0.45)')

  // Speed stripes: the "K" motif from the logo, moving forward.
  ctx.save()
  ctx.translate(W / 2, H / 2)
  ctx.rotate(-Math.PI / 7)
  for (let i = -8; i <= 8; i++) {
    ctx.fillStyle = i % 3 === 0 ? 'rgba(104,214,232,0.16)' : 'rgba(255,255,255,0.05)'
    ctx.fillRect(-1400, i * 150, 2800, i % 3 === 0 ? 18 : 6)
  }
  ctx.restore()
}

function brand(ctx: CanvasRenderingContext2D, label: string) {
  ctx.font = font(800, 80)
  ctx.textAlign = 'left'
  const brandX = W / 2 - ctx.measureText('KineTic.').width / 2
  ctx.fillStyle = '#ffffff'
  ctx.fillText('KineTic', brandX, 200)
  ctx.fillStyle = '#f3263a'
  ctx.fillText('.', brandX + ctx.measureText('KineTic').width, 200)
  ctx.textAlign = 'center'
  ctx.fillStyle = 'rgba(255,255,255,0.7)'
  ctx.font = font(600, 34)
  ctx.fillText(label.toUpperCase(), W / 2, 290)
}

function footer(ctx: CanvasRenderingContext2D) {
  ctx.fillStyle = '#ffffff'
  ctx.font = font(700, 46)
  ctx.fillText('Every workout moves you forward.', W / 2, 1740)
  ctx.fillStyle = 'rgba(255,255,255,0.55)'
  ctx.font = font(500, 30)
  ctx.fillText('kinetic-flax-nine.vercel.app', W / 2, 1800)
}

function badge(ctx: CanvasRenderingContext2D, cy: number) {
  ctx.fillStyle = 'rgba(104,214,232,0.18)'
  ctx.beginPath()
  ctx.arc(W / 2, cy, 230, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#68d6e8'
  ctx.beginPath()
  ctx.arc(W / 2, cy, 170, 0, Math.PI * 2)
  ctx.fill()
}

function tick(ctx: CanvasRenderingContext2D, cy: number) {
  ctx.strokeStyle = '#0f2a3a'
  ctx.lineWidth = 34
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.beginPath()
  ctx.moveTo(W / 2 - 75, cy + 5)
  ctx.lineTo(W / 2 - 18, cy + 62)
  ctx.lineTo(W / 2 + 85, cy - 60)
  ctx.stroke()
}

function statTiles(ctx: CanvasRenderingContext2D, stats: ShareStat[], y: number) {
  if (!stats.length) return
  const gap = 30
  const boxW = stats.length > 3 ? 210 : 280
  const startX = W / 2 - (stats.length * boxW + (stats.length - 1) * gap) / 2
  stats.forEach((s, i) => {
    const x = startX + i * (boxW + gap)
    ctx.fillStyle = 'rgba(255,255,255,0.1)'
    roundRect(ctx, x, y, boxW, 220, 40)
    ctx.fill()
    ctx.fillStyle = '#ffffff'
    ctx.font = font(800, stats.length > 3 ? 68 : 84)
    ctx.fillText(s.value, x + boxW / 2, y + 115)
    ctx.fillStyle = 'rgba(255,255,255,0.7)'
    ctx.font = font(700, stats.length > 3 ? 22 : 26)
    ctx.fillText(s.label, x + boxW / 2, y + 172)
  })
}

function drawWorkout(ctx: CanvasRenderingContext2D, d: Extract<ShareCard, { kind: 'workout' }>) {
  brand(ctx, d.dateLabel)
  badge(ctx, 620)
  tick(ctx, 620)
  ctx.fillStyle = '#ffffff'
  ctx.font = font(800, 108)
  ctx.fillText('WORKOUT', W / 2, 1000)
  ctx.fillText('COMPLETE', W / 2, 1112)
  ctx.fillStyle = '#68d6e8'
  ctx.font = font(600, 50)
  wrap(ctx, d.title, W - 200, 2).forEach((line, i) => ctx.fillText(line, W / 2, 1210 + i * 62))
  statTiles(ctx, d.stats, 1360)
}

function drawPB(ctx: CanvasRenderingContext2D, d: Extract<ShareCard, { kind: 'pb' }>) {
  brand(ctx, d.dateLabel)
  badge(ctx, 600)
  ctx.fillStyle = '#0f2a3a'
  ctx.font = font(900, 150)
  ctx.fillText('PB', W / 2, 652)
  ctx.fillStyle = '#ffffff'
  ctx.font = font(800, 108)
  ctx.fillText('NEW PERSONAL', W / 2, 980)
  ctx.fillText('BEST', W / 2, 1092)
  ctx.fillStyle = '#68d6e8'
  ctx.font = font(600, 54)
  wrap(ctx, d.exercise, W - 200, 2).forEach((line, i) => ctx.fillText(line, W / 2, 1200 + i * 64))
  ctx.fillStyle = '#ffffff'
  ctx.font = font(800, 140)
  ctx.fillText(d.now, W / 2, 1420)
  let y = 1500
  if (d.before) {
    ctx.fillStyle = 'rgba(255,255,255,0.7)'
    ctx.font = font(600, 42)
    ctx.fillText(`Up from ${d.before}`, W / 2, y)
    y += 50
  }
  if (d.gain) {
    ctx.font = font(800, 48)
    const w = ctx.measureText(d.gain).width + 80
    ctx.fillStyle = '#28a9e8'
    roundRect(ctx, W / 2 - w / 2, y, w, 86, 43)
    ctx.fill()
    ctx.fillStyle = '#ffffff'
    ctx.fillText(d.gain, W / 2, y + 60)
  }
}

function drawWeek(ctx: CanvasRenderingContext2D, d: Extract<ShareCard, { kind: 'week' }>) {
  brand(ctx, d.rangeLabel)
  ctx.fillStyle = '#ffffff'
  ctx.font = font(800, 108)
  ctx.fillText('MY WEEK', W / 2, 500)
  ctx.font = font(900, 300)
  ctx.fillText(`${d.done}/${d.planned}`, W / 2, 830)
  ctx.fillStyle = '#68d6e8'
  ctx.font = font(700, 48)
  ctx.fillText(d.planned === 1 ? 'WORKOUT DONE' : 'WORKOUTS DONE', W / 2, 920)

  const letters = ['M', 'T', 'W', 'T', 'F', 'S', 'S']
  const r = 52
  const gap = 132
  const x0 = W / 2 - gap * 3
  d.days.forEach((m, i) => {
    const x = x0 + i * gap
    const y = 1120
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    if (m === 'done') {
      ctx.fillStyle = '#68d6e8'
      ctx.fill()
      ctx.save()
      ctx.strokeStyle = '#0f2a3a'
      ctx.lineWidth = 12
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      ctx.beginPath()
      ctx.moveTo(x - 22, y + 2)
      ctx.lineTo(x - 6, y + 18)
      ctx.lineTo(x + 24, y - 16)
      ctx.stroke()
      ctx.restore()
    } else if (m === 'rest') {
      ctx.fillStyle = 'rgba(255,255,255,0.06)'
      ctx.fill()
    } else {
      ctx.strokeStyle = 'rgba(255,255,255,0.55)'
      ctx.lineWidth = 6
      ctx.stroke()
    }
    ctx.fillStyle = 'rgba(255,255,255,0.7)'
    ctx.font = font(700, 30)
    ctx.fillText(letters[i], x, y + r + 50)
  })
  statTiles(ctx, d.stats, 1340)
}

// A 9:16 phone-wallpaper image for Instagram/WhatsApp stories.
export async function renderShareCard(d: ShareCard): Promise<Blob> {
  await document.fonts?.ready
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')!
  background(ctx)
  if (d.kind === 'workout') drawWorkout(ctx, d)
  else if (d.kind === 'pb') drawPB(ctx, d)
  else drawWeek(ctx, d)
  footer(ctx)
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not create image'))), 'image/png'))
}

/** "1,240" kg, or "12.4t" once it gets big. */
export function volumeStat(volume: number): ShareStat {
  return volume >= 10000
    ? { value: `${(volume / 1000).toFixed(1)}t`, label: 'LIFTED' }
    : { value: Math.round(volume).toLocaleString('en-ZA'), label: 'KG LIFTED' }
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

const longDate = (iso: string | number) =>
  new Date(typeof iso === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso}T12:00:00` : iso).toLocaleDateString('en-ZA', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  })

export function workoutShare(w: { title: string; when: string | number; sets: number; volume: number; streak: number; prs: number }) {
  return {
    title: 'Share your workout',
    filename: `kinetic-workout-${new Date().toISOString().slice(0, 10)}.png`,
    text: 'Workout done with KineTic. Every workout moves you forward.',
    options: [
      { key: 'sets', label: 'Sets' },
      ...(w.volume > 0 ? [{ key: 'volume', label: 'Kg lifted' }] : []),
      ...(w.streak > 0 ? [{ key: 'streak', label: 'Streak' }] : []),
      ...(w.prs > 0 ? [{ key: 'prs', label: 'New PBs' }] : []),
    ],
    build: (shown: Set<string>): ShareCard => ({
      kind: 'workout',
      title: w.title,
      dateLabel: longDate(w.when),
      stats: [
        shown.has('sets') && { value: String(w.sets), label: w.sets === 1 ? 'SET' : 'SETS' },
        shown.has('volume') && w.volume > 0 && volumeStat(w.volume),
        shown.has('streak') && w.streak > 0 && { value: String(w.streak), label: 'DAY STREAK' },
        shown.has('prs') && w.prs > 0 && { value: String(w.prs), label: w.prs === 1 ? 'NEW PB' : 'NEW PBs' },
      ].filter(Boolean) as ShareStat[],
    }),
  }
}

export function pbShare(p: { exercise: string; date: string; now: string; before: string; gain: string }) {
  return {
    title: 'Share your personal best',
    filename: `kinetic-pb-${p.date}.png`,
    text: `New personal best on ${p.exercise} with KineTic. Every workout moves you forward.`,
    options: [
      { key: 'before', label: 'Previous best' },
      { key: 'gain', label: 'Improvement' },
    ],
    build: (shown: Set<string>): ShareCard => ({
      kind: 'pb',
      exercise: p.exercise,
      dateLabel: longDate(p.date),
      now: p.now,
      before: shown.has('before') ? p.before : undefined,
      gain: shown.has('gain') ? p.gain : undefined,
    }),
  }
}

export function weekShare(w: { rangeLabel: string; weekStart: string; done: number; planned: number; percent: number | null; days: DayMark[]; sets: number; volume: number; prs: number }) {
  return {
    title: 'Share your week',
    filename: `kinetic-week-${w.weekStart}.png`,
    text: `${w.done} of ${w.planned} workouts done (${w.rangeLabel}) with KineTic. Every workout moves you forward.`,
    options: [
      ...(w.percent !== null ? [{ key: 'percent', label: 'Consistency' }] : []),
      { key: 'sets', label: 'Sets' },
      ...(w.volume > 0 ? [{ key: 'volume', label: 'Kg lifted' }] : []),
      ...(w.prs > 0 ? [{ key: 'prs', label: 'PBs' }] : []),
    ],
    build: (shown: Set<string>): ShareCard => ({
      kind: 'week',
      rangeLabel: w.rangeLabel,
      done: w.done,
      planned: w.planned,
      days: w.days,
      stats: [
        shown.has('percent') && w.percent !== null && { value: `${w.percent}%`, label: 'CONSISTENCY' },
        shown.has('sets') && { value: String(w.sets), label: w.sets === 1 ? 'SET' : 'SETS' },
        shown.has('volume') && w.volume > 0 && volumeStat(w.volume),
        shown.has('prs') && w.prs > 0 && { value: String(w.prs), label: w.prs === 1 ? 'PB' : 'PBs' },
      ].filter(Boolean) as ShareStat[],
    }),
  }
}
