import { type ReactNode } from 'react'
import { AppHeader } from '../components/AppHeader'

export function TrainerLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen bg-[#f7fbfd]">
      <AppHeader role="trainer" />
      <main className="px-5 py-6 lg:px-10 lg:py-10">
        <div className="mx-auto max-w-[1120px]">{children}</div>
      </main>
    </div>
  )
}
