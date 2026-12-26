import { Toaster } from 'sonner';
import { useTheme } from '@/context/ThemeContext';

export function AppToaster() {
  const { isDark } = useTheme();
  return (
    <Toaster
      theme={isDark ? 'dark' : 'light'}
      position="top-right"
      richColors
      closeButton
      toastOptions={{ classNames: { toast: 'rounded-xl! font-sans! shadow-[var(--shadow-lift)]!' } }}
    />
  );
}
