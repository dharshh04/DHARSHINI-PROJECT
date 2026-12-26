import { cn } from '@/utils/cn';

export function LogoMark({ className }) {
  return (
    <span className={cn('from-primary to-violet relative flex size-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br shadow-sm', className)}>
      <svg viewBox="0 0 24 24" className="size-5 text-white" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M12 3 2 8l10 5 10-5-10-5Z" />
        <path d="M6 10.5v4.8c0 1.2 2.7 2.7 6 2.7s6-1.5 6-2.7v-4.8" />
        <path d="M22 8v5" />
      </svg>
      <span className="bg-cyan ring-sidebar absolute -top-0.5 -right-0.5 size-2.5 rounded-full ring-2" />
    </span>
  );
}

export function Logo({ collapsed = false, inverse = false, className }) {
  return (
    <span className={cn('flex items-center gap-2.5', className)}>
      <LogoMark className={inverse ? 'from-white/25 to-white/10 ring-1 ring-white/30' : undefined} />
      {!collapsed && (
        <span className={cn('font-display text-[1.05rem] leading-none font-bold tracking-tight', inverse && 'text-white')}>
          StudyMate <span className={inverse ? 'text-cyan-200' : 'from-primary to-violet bg-gradient-to-r bg-clip-text text-transparent'}>AI</span>
        </span>
      )}
    </span>
  );
}
