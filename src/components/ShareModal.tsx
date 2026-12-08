import { useEffect, useState } from 'react'
import { Download, Share2 } from 'lucide-react'
import { Modal, Spinner } from './ui'
import { downloadImage, renderShareCard, shareImage, type ShareCard } from '../lib/shareCard'

export type ShareOption = { key: string; label: string }

export type ShareRequest = {
  title: string
  filename: string
  text: string
  options: ShareOption[]
  build: (shown: Set<string>) => ShareCard
}

/** Preview a story card, choose which numbers appear, then share or save it. */
export function ShareModal({ request, onClose }: { request: ShareRequest | null; onClose: () => void }) {
  const [shown, setShown] = useState<Set<string>>(new Set())
  const [rendered, setImage] = useState<{ blob: Blob; url: string; shown: Set<string> } | null>(null)
  const image = rendered?.shown === shown ? rendered : null
  const [msg, setMsg] = useState('')

  useEffect(() => {
    setShown(new Set(request?.options.map((o) => o.key) || []))
    setMsg('')
  }, [request])

  useEffect(() => {
    if (!request) return
    let cancelled = false
    let url = ''
    setImage(null)
    renderShareCard(request.build(shown))
      .then((blob) => {
        if (cancelled) return
        url = URL.createObjectURL(blob)
        setImage({ blob, url, shown })
      })
      .catch((err) => {
        console.error(err)
        if (!cancelled) setMsg('Could not create the image.')
      })
    return () => {
      cancelled = true
      if (url) URL.revokeObjectURL(url)
    }
  }, [request, shown])

  const close = () => {
    setImage(null)
    onClose()
  }

  const toggle = (key: string) =>
    setShown((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })

  return (
    <Modal open={!!request} onClose={close} title={request?.title || 'Share'} maxWidth="max-w-sm">
      {request && (
        <div className="space-y-4">
          {image ? (
            <img src={image.url} alt="Story card preview" className="mx-auto max-h-[50vh] rounded-2xl shadow-lg" />
          ) : (
            <div className="grid h-64 place-items-center"><Spinner /></div>
          )}
          {request.options.length > 0 && (
            <div>
              <p className="mb-2 text-[10px] font-semibold uppercase tracking-[.12em] text-[#94a3b8]">Show on the card</p>
              <div className="flex flex-wrap gap-2">
                {request.options.map((o) => {
                  const on = shown.has(o.key)
                  return (
                    <button
                      key={o.key}
                      type="button"
                      aria-pressed={on}
                      onClick={() => toggle(o.key)}
                      className={`rounded-full border px-3 py-1.5 text-xs font-semibold ${
                        on ? 'border-[#28A9E8] bg-[#eef7fc] text-[#1787c4]' : 'border-[#d9e9f2] bg-white text-[#94a3b8]'
                      }`}
                    >
                      {o.label}
                    </button>
                  )
                })}
              </div>
            </div>
          )}
          <div className="grid grid-cols-2 gap-2">
            <button
              disabled={!image}
              onClick={async () => {
                if (!image) return
                const res = await shareImage(image.blob, request.filename, request.text)
                if (res === 'downloaded') setMsg('Image saved. Post it from your photos.')
                else if (res === 'shared') close()
              }}
              className="btn-primary py-3"
            >
              <Share2 className="size-4" />Share
            </button>
            <button disabled={!image} onClick={() => image && downloadImage(image.blob, request.filename)} className="btn-secondary py-3">
              <Download className="size-4" />Save image
            </button>
          </div>
          {msg && <p className="text-center text-xs text-[#64748b]">{msg}</p>}
          <p className="text-center text-[11px] text-[#94a3b8]">Body measurements, notes and photos are never added.</p>
        </div>
      )}
    </Modal>
  )
}
