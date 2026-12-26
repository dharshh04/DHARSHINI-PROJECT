import { useCallback, useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { notificationsApi, subjectsApi, userApi } from '@/services';
import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/context/ThemeContext';
import { getErrorMessage } from '@/services/api';

export function useLocalStorage(key, initial) {
  const [value, setValue] = useState(() => {
    try {
      const raw = localStorage.getItem(key);
      return raw === null ? initial : JSON.parse(raw);
    } catch {
      return initial;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* storage full / private mode */
    }
  }, [key, value]);
  return [value, setValue];
}

export function useMediaQuery(query) {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const m = window.matchMedia(query);
    const on = (e) => setMatches(e.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, [query]);
  return matches;
}

export function useDebounce(value, delay = 300) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), delay);
    return () => clearTimeout(t);
  }, [value, delay]);
  return v;
}

export function useDocumentTitle(title) {
  useEffect(() => {
    document.title = title ? `${title} · StudyMate AI` : 'StudyMate AI';
  }, [title]);
}

/** Ticks every `ms` so countdowns and "now" markers stay fresh. */
export function useNow(ms = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

export function useUnreadCount() {
  return useQuery({
    queryKey: ['notifications', 'unread'],
    queryFn: notificationsApi.unreadCount,
    refetchInterval: 60_000,
    select: (d) => d.count,
  });
}

export function useSubjects(options = {}) {
  return useQuery({ queryKey: ['subjects'], queryFn: () => subjectsApi.list(), ...options });
}

/**
 * Mutation wrapper with consistent toasts: success toast only after the server
 * confirms, error toast with the server's message otherwise. Invalidates keys on success.
 */
export function useApiMutation(fn, { success, error: errorText, invalidate = [], onSuccess, onError } = {}) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: async (data, vars, ctx) => {
      await Promise.all(invalidate.map((key) => qc.invalidateQueries({ queryKey: Array.isArray(key) ? key : [key] })));
      const msg = typeof success === 'function' ? success(data, vars) : success;
      if (msg) toast.success(msg);
      onSuccess?.(data, vars, ctx);
    },
    onError: (err, vars, ctx) => {
      if (errorText !== false) toast.error(getErrorMessage(err, errorText));
      onError?.(err, vars, ctx);
    },
  });
}

/** Keyboard shortcut (e.g. mod+k). */
export function useHotkey(combo, handler) {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => {
    const [mod, key] = combo.split('+');
    const on = (e) => {
      if (mod === 'mod' && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === key) {
        e.preventDefault();
        ref.current(e);
      }
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [combo]);
}

export function useToggle(initial = false) {
  const [v, setV] = useState(initial);
  const toggle = useCallback(() => setV((x) => !x), []);
  return [v, toggle, setV];
}

/** Theme choice: applied at once on this device and saved to the account. */
export function useThemePreference() {
  const { theme, setTheme } = useTheme();
  const { user, setUser } = useAuth();
  const choose = useCallback(
    async (t) => {
      setTheme(t);
      if (!user || user.preferences?.theme === t) return true;
      try {
        const { user: u } = await userApi.updatePreferences({ theme: t });
        setUser(u);
        return true;
      } catch (err) {
        toast.error(getErrorMessage(err, 'The theme changed on this device but could not be saved to your account.'));
        return false;
      }
    },
    [setTheme, user, setUser]
  );
  return { theme, setTheme: choose };
}

/** Apply the account's saved theme after sign-in (and when it changes on another device). */
export function useAccountThemeSync() {
  const { setTheme } = useTheme();
  const { user } = useAuth();
  const saved = user?.preferences?.theme;
  useEffect(() => {
    if (saved) setTheme(saved);
  }, [user?.id, saved, setTheme]);
}
