import { Checkbox as CB, Progress as PR, Switch as SW, Tabs as TB, Select as SL, Slider as SD, Avatar as AV } from 'radix-ui';
import { Check, ChevronDown } from 'lucide-react';
import { cn } from '@/utils/cn';

// ── Switch ──
export function Switch({ className, ...props }) {
  return (
    <SW.Root
      className={cn(
        'peer data-[state=checked]:bg-primary data-[state=unchecked]:bg-input focus-visible:ring-ring/50 inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors outline-none focus-visible:ring-[3px] disabled:cursor-not-allowed disabled:opacity-50',
        className
      )}
      {...props}
    >
      <SW.Thumb className="pointer-events-none block size-5 rounded-full bg-white shadow-sm transition-transform data-[state=checked]:translate-x-5 data-[state=unchecked]:translate-x-0" />
    </SW.Root>
  );
}

// ── Checkbox ──
export function Checkbox({ className, ...props }) {
  return (
    <CB.Root
      className={cn(
        'peer border-input data-[state=checked]:bg-primary data-[state=checked]:border-primary data-[state=checked]:text-primary-foreground focus-visible:ring-ring/50 size-[18px] shrink-0 cursor-pointer rounded-[5px] border bg-card shadow-xs transition-colors outline-none focus-visible:ring-[3px] disabled:cursor-not-allowed disabled:opacity-50',
        className
      )}
      {...props}
    >
      <CB.Indicator className="flex items-center justify-center">
        <Check className="size-3.5" strokeWidth={3} />
      </CB.Indicator>
    </CB.Root>
  );
}

// ── Progress ──
export function Progress({ value = 0, className, indicatorClassName, indicatorStyle, label }) {
  const v = Math.max(0, Math.min(100, Number(value) || 0));
  return (
    <PR.Root value={v} aria-label={label} className={cn('bg-muted relative h-2 w-full overflow-hidden rounded-full', className)}>
      <PR.Indicator className={cn('bg-primary h-full rounded-full transition-[width] duration-500 ease-out', indicatorClassName)} style={{ width: `${v}%`, ...indicatorStyle }} />
    </PR.Root>
  );
}

// ── Tabs ──
export const Tabs = TB.Root;
export function TabsList({ className, ...props }) {
  return <TB.List className={cn('bg-muted text-muted-foreground inline-flex h-10 max-w-full items-center gap-1 overflow-x-auto rounded-xl p-1 scrollbar-thin', className)} {...props} />;
}
export function TabsTrigger({ className, ...props }) {
  return (
    <TB.Trigger
      className={cn(
        'data-[state=active]:bg-card data-[state=active]:text-foreground focus-visible:ring-ring/50 inline-flex h-full cursor-pointer items-center justify-center gap-1.5 rounded-lg px-3 text-sm font-medium whitespace-nowrap transition-all outline-none focus-visible:ring-[3px] data-[state=active]:shadow-sm [&_svg]:size-4',
        className
      )}
      {...props}
    />
  );
}
export function TabsContent({ className, ...props }) {
  return <TB.Content className={cn('mt-5 outline-none', className)} {...props} />;
}

// ── Select ──
export function Select({ value, onValueChange, placeholder = 'Select…', options, className, disabled, id, 'aria-label': ariaLabel, allowNone, noneLabel = 'None' }) {
  const NONE = '__none__';
  return (
    <SL.Root value={value === null || value === undefined || value === '' ? (allowNone ? NONE : undefined) : String(value)} onValueChange={(v) => onValueChange(v === NONE ? null : v)} disabled={disabled}>
      <SL.Trigger
        id={id}
        aria-label={ariaLabel}
        className={cn(
          'border-input bg-card focus-visible:border-ring focus-visible:ring-ring/30 data-[placeholder]:text-muted-foreground/70 flex h-10 w-full cursor-pointer items-center justify-between gap-2 rounded-xl border px-3.5 text-sm shadow-xs outline-none focus-visible:ring-[3px] disabled:cursor-not-allowed disabled:opacity-50 [&>span]:truncate',
          className
        )}
      >
        <SL.Value placeholder={placeholder} />
        <SL.Icon>
          <ChevronDown className="text-muted-foreground size-4" />
        </SL.Icon>
      </SL.Trigger>
      <SL.Portal>
        <SL.Content position="popper" sideOffset={6} className="bg-popover text-popover-foreground animate-in fade-in-0 zoom-in-95 z-50 max-h-72 min-w-[var(--radix-select-trigger-width)] overflow-hidden rounded-xl border shadow-[var(--shadow-lift)]">
          <SL.Viewport className="p-1.5">
            {allowNone && <SelectItem value={NONE}>{noneLabel}</SelectItem>}
            {options.map((o) => (
              <SelectItem key={o.value} value={String(o.value)}>
                {o.color && <span className="size-2.5 rounded-full" style={{ background: o.color }} />}
                {o.label}
              </SelectItem>
            ))}
          </SL.Viewport>
        </SL.Content>
      </SL.Portal>
    </SL.Root>
  );
}

function SelectItem({ children, ...props }) {
  return (
    <SL.Item className="focus:bg-muted relative flex w-full cursor-pointer items-center gap-2 rounded-lg py-2 pr-8 pl-2.5 text-sm outline-none select-none data-[disabled]:opacity-50" {...props}>
      <SL.ItemText>
        <span className="flex items-center gap-2">{children}</span>
      </SL.ItemText>
      <span className="absolute right-2.5 flex size-4 items-center justify-center">
        <SL.ItemIndicator>
          <Check className="text-primary size-4" />
        </SL.ItemIndicator>
      </span>
    </SL.Item>
  );
}

// ── Slider ──
export function Slider({ className, ...props }) {
  return (
    <SD.Root className={cn('relative flex w-full touch-none items-center select-none data-[disabled]:opacity-50', className)} {...props}>
      <SD.Track className="bg-muted relative h-1.5 w-full grow overflow-hidden rounded-full">
        <SD.Range className="bg-primary absolute h-full" />
      </SD.Track>
      <SD.Thumb className="border-primary focus-visible:ring-ring/50 block size-4 cursor-grab rounded-full border-2 bg-white shadow-sm transition-shadow outline-none focus-visible:ring-4" aria-label="Value" />
    </SD.Root>
  );
}

// ── Avatar ──
export function Avatar({ className, name, src }) {
  const initials = (name || 'S')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join('');
  return (
    <AV.Root className={cn('relative flex size-9 shrink-0 overflow-hidden rounded-full', className)}>
      {src && <AV.Image src={src} alt={name} className="aspect-square size-full" />}
      <AV.Fallback className="from-primary to-violet flex size-full items-center justify-center bg-gradient-to-br text-xs font-semibold text-white">{initials}</AV.Fallback>
    </AV.Root>
  );
}

// ── Skeleton & separator ──
export function Skeleton({ className, ...props }) {
  return <div className={cn('bg-muted animate-pulse rounded-lg', className)} {...props} />;
}
export function Separator({ className, vertical = false }) {
  return <div role="separator" className={cn('bg-border shrink-0', vertical ? 'h-full w-px' : 'h-px w-full', className)} />;
}

/** Segmented control (radio group) */
export function Segmented({ value, onChange, options, className, size = 'default', 'aria-label': ariaLabel }) {
  return (
    <div role="radiogroup" aria-label={ariaLabel} className={cn('bg-muted inline-flex max-w-full flex-wrap gap-1 rounded-xl p-1', className)}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(o.value)}
            className={cn(
              'focus-visible:ring-ring/50 cursor-pointer rounded-lg font-medium transition-all outline-none focus-visible:ring-[3px]',
              size === 'sm' ? 'px-2.5 py-1 text-xs' : 'px-3 py-1.5 text-sm',
              active ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
