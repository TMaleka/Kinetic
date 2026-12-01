import { type ReactNode } from 'react'
import { useLocation } from 'react-router-dom'
import { AppHeader } from '../components/AppHeader'

export function ClientLayout({ children }: { children: ReactNode }) {
  const { pathname } = useLocation()
  if (pathname === '/app') {
    return (
      <div className="min-h-screen bg-[#f7fbfd]">
        <AppHeader role="client" />
        <main>{children}</main>
      </div>
    )
  }
  return (
    <div className="min-h-screen bg-[#f7fbfd]">
      <AppHeader role="client" />
      <main className="px-5 py-6 lg:px-10 lg:py-10">
        <div className="mx-auto max-w-[1120px]">{children}</div>
      </main>
    </div>
  )
}
