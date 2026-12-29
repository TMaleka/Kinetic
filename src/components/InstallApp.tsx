import { useState } from 'react'
import { createPortal } from 'react-dom'
import { Download, MoreVertical, Share, SquarePlus } from 'lucide-react'
import { Modal } from './ui'
import { isInstalled, isIos, useInstallPrompt } from '../lib/pwa'

export function InstallAppModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const ios = isIos()
  const { canPrompt, install } = useInstallPrompt()
  const step = 'flex items-start gap-3 rounded-xl bg-[#eef7fc] p-4 text-sm text-[#0f2a3a]'
  const num = 'grid size-6 shrink-0 place-items-center rounded-full bg-[#28a9e8] text-xs font-bold text-white'

  return (
    <Modal open={open} onClose={onClose} title="Install KineTic">
      <p className="mb-4 text-sm text-[#475569]">
        Add KineTic to your home screen. It opens full screen like any other app, with no app store needed.
      </p>
      {isInstalled() ? (
        <p className={step}>KineTic is already installed on this device.</p>
      ) : ios ? (
        <div className="space-y-2">
          <p className={step}><span className={num}>1</span><span>Open this page in <b>Safari</b>.</span></p>
          <p className={step}><span className={num}>2</span><span>Tap <b>Share</b> <Share className="inline size-4 align-text-bottom text-[#1787c4]" /> at the bottom of the screen.</span></p>
          <p className={step}><span className={num}>3</span><span>Tap <b>Add to Home Screen</b> <SquarePlus className="inline size-4 align-text-bottom text-[#1787c4]" />, then <b>Add</b>.</span></p>
        </div>
      ) : canPrompt ? (
        <button
          onClick={async () => { if (await install()) onClose() }}
          className="btn-primary flex w-full items-center justify-center gap-2"
        >
          <Download className="size-4" />Install app
        </button>
      ) : (
        <div className="space-y-2">
          <p className={step}><span className={num}>1</span><span>Open this page in <b>Chrome</b>.</span></p>
          <p className={step}><span className={num}>2</span><span>Tap the menu <MoreVertical className="inline size-4 align-text-bottom text-[#1787c4]" /> at the top right.</span></p>
          <p className={step}><span className={num}>3</span><span>Tap <b>Install app</b> or <b>Add to Home screen</b>.</span></p>
        </div>
      )}
    </Modal>
  )
}

export function InstallAppLink({ className = '' }: { className?: string }) {
  const [open, setOpen] = useState(false)
  if (isInstalled()) return null
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={className}>Install the app</button>
      {createPortal(<InstallAppModal open={open} onClose={() => setOpen(false)} />, document.body)}
    </>
  )
}
