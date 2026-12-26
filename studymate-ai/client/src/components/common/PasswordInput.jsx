import { forwardRef, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { cn } from '@/utils/cn';

export const PasswordInput = forwardRef(function PasswordInput({ className, ...props }, ref) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <Input ref={ref} type={show ? 'text' : 'password'} className={cn('pr-10', className)} {...props} />
      <button
        type="button"
        onClick={() => setShow((s) => !s)}
        className="text-muted-foreground hover:text-foreground absolute top-1/2 right-2 -translate-y-1/2 cursor-pointer rounded-md p-1.5"
        aria-label={show ? 'Hide password' : 'Show password'}
        aria-pressed={show}
      >
        {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
      </button>
    </div>
  );
});

/** Strength hint — the server enforces the real rule (8+ chars, a letter and a number). */
export function PasswordStrength({ value = '' }) {
  const checks = [value.length >= 8, /[A-Za-z]/.test(value) && /\d/.test(value), /[A-Z]/.test(value) && /[a-z]/.test(value), /[^A-Za-z0-9]/.test(value) || value.length >= 14];
  const score = value ? checks.filter(Boolean).length : 0;
  const labels = ['Too short', 'Weak', 'Fair', 'Good', 'Strong'];
  const colors = ['bg-muted', 'bg-destructive', 'bg-warning', 'bg-info', 'bg-success'];
  return (
    <div className="space-y-1" aria-live="polite">
      <div className="flex gap-1">
        {[1, 2, 3, 4].map((i) => (
          <span key={i} className={cn('h-1 flex-1 rounded-full transition-colors', i <= score ? colors[score] : 'bg-muted')} />
        ))}
      </div>
      {value && <p className="text-caption">Strength: {labels[score]}</p>}
    </div>
  );
}
