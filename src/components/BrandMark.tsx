export function BrandMark({ size = 32, className = '' }: { size?: number; className?: string }) {
  return (
    <div
      className={`grid shrink-0 place-items-center bg-[#075a38] font-display font-bold leading-none text-white ${className}`}
      style={{ width: size, height: size, borderRadius: size * 0.34, fontSize: size * 0.55 }}
      aria-hidden="true"
    >
      K
    </div>
  )
}
