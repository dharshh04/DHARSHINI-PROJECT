import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { authApi } from '@/services';
import { setUnauthorizedHandler } from '@/services/api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState(null);
  const [status, setStatus] = useState('loading'); // loading | authenticated | anonymous

  const refresh = useCallback(async () => {
    try {
      const { user: u } = await authApi.me();
      setUser(u);
      setStatus('authenticated');
      return u;
    } catch {
      setUser(null);
      setStatus('anonymous');
      return null;
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  // Any 401 from the API (expired/revoked token) signs the student out.
  useEffect(() => {
    setUnauthorizedHandler((code) => {
      setUser((current) => {
        if (current) {
          toast.error(code === 'TOKEN_EXPIRED' ? 'Your session has expired. Please sign in again.' : 'Please sign in again.');
          queryClient.clear();
        }
        return null;
      });
      setStatus('anonymous');
    });
    return () => setUnauthorizedHandler(null);
  }, [queryClient]);

  const login = useCallback(async (values) => {
    const { user: u } = await authApi.login(values);
    setUser(u);
    setStatus('authenticated');
    return u;
  }, []);

  const register = useCallback(async (values) => {
    const { user: u } = await authApi.register(values);
    setUser(u);
    setStatus('authenticated');
    return u;
  }, []);

  const logout = useCallback(async () => {
    try {
      await authApi.logout();
    } finally {
      queryClient.clear();
      setUser(null);
      setStatus('anonymous');
    }
  }, [queryClient]);

  const value = useMemo(() => ({ user, status, setUser, refresh, login, register, logout }), [user, status, refresh, login, register, logout]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
