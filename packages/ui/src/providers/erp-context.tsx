'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { AppCode, AuthenticatedContext } from '@multi-store-retail-erp/types';
import { ToastViewport, type ToastMessage } from '../components/toast-viewport';
import { apiFetch } from '../lib/api-client';

export type { ToastMessage, ToastVariant } from '../components/toast-viewport';

export interface WorkspaceSelection {
  locationId: string | null;
  registerId: string | null;
}

interface ErpContextValue {
  user: AuthenticatedContext | null;
  loading: boolean;
  error: string | null;
  darkMode: boolean;
  toggleDarkMode: () => void;
  selection: WorkspaceSelection;
  setSelection: (next: Partial<WorkspaceSelection>) => void;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  toasts: ToastMessage[];
  pushToast: (toast: Omit<ToastMessage, 'id'>) => void;
  dismissToast: (id: string) => void;
  currentApp: AppCode;
}

const ErpContext = createContext<ErpContextValue | null>(null);

export function ErpProvider({
  children,
  currentApp,
}: {
  children: React.ReactNode;
  currentApp: AppCode;
}) {
  const [user, setUser] = useState<AuthenticatedContext | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [darkMode, setDarkMode] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [selection, setSelectionState] = useState<WorkspaceSelection>({
    locationId: null,
    registerId: null,
  });

  const pushToast = useCallback((toast: Omit<ToastMessage, 'id'>) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    // Keep newest first and cap queue to 5 notifications to keep viewport uncluttered
    setToasts((prev) => [{ ...toast, id }, ...prev].slice(0, 5));
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const setSelection = useCallback((next: Partial<WorkspaceSelection>) => {
    setSelectionState((prev) => ({ ...prev, ...next }));
  }, []);

  const toggleDarkMode = useCallback(() => {
    setDarkMode((prev) => {
      const next = !prev;
      if (typeof document !== 'undefined') {
        document.documentElement.classList.toggle('dark', next);
      }
      return next;
    });
  }, []);

  const loadProfile = useCallback(async (rethrow: boolean) => {
    const token =
      typeof window !== 'undefined' ? window.sessionStorage.getItem('erp_access_token') : null;
    if (!token) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      setLoading(true);
      const profile = await apiFetch<AuthenticatedContext>('/auth/me');
      setUser(profile);
      setError(null);
      setSelectionState((prev) => ({
        locationId: prev.locationId ?? profile.locationIds[0] ?? null,
        registerId: prev.registerId ?? profile.registerIds[0] ?? null,
      }));
    } catch (err) {
      setUser(null);
      setError(err instanceof Error ? err.message : 'Authentication failed');
      if (typeof window !== 'undefined') {
        window.sessionStorage.removeItem('erp_access_token');
        window.sessionStorage.removeItem('erp_refresh_token');
      }
      if (rethrow) {
        throw err;
      }
    } finally {
      setLoading(false);
    }
  }, []);

  const refreshProfile = useCallback(async () => {
    await loadProfile(false);
  }, [loadProfile]);

  useEffect(() => {
    void refreshProfile();
  }, [refreshProfile]);

  const login = useCallback(
    async (email: string, password: string) => {
      const res = await apiFetch<{ accessToken: string; refreshToken?: string }>('/auth/login', {
        method: 'POST',
        body: { email, password },
      });
      if (typeof window !== 'undefined') {
        window.sessionStorage.setItem('erp_access_token', res.accessToken);
        if (res.refreshToken) {
          window.sessionStorage.setItem('erp_refresh_token', res.refreshToken);
        }
      }
      await loadProfile(true);
      pushToast({ title: 'Signed in', description: `Welcome back (${email})`, variant: 'success' });
    },
    [loadProfile, pushToast],
  );

  const logout = useCallback(async () => {
    try {
      await apiFetch('/auth/logout', { method: 'POST' });
    } catch {
      // Clear local session regardless of network state
    } finally {
      if (typeof window !== 'undefined') {
        window.sessionStorage.removeItem('erp_access_token');
        window.sessionStorage.removeItem('erp_refresh_token');
      }
      setUser(null);
      setSelectionState({ locationId: null, registerId: null });
      pushToast({
        title: 'Signed out',
        description: 'Your session was closed securely.',
        variant: 'info',
      });
    }
  }, [pushToast]);

  return (
    <ErpContext.Provider
      value={{
        user,
        loading,
        error,
        darkMode,
        toggleDarkMode,
        selection,
        setSelection,
        login,
        logout,
        refreshProfile,
        toasts,
        pushToast,
        dismissToast,
        currentApp,
      }}
    >
      {children}
      <ToastViewport toasts={toasts} onDismiss={dismissToast} />
    </ErpContext.Provider>
  );
}

export function useErp(): ErpContextValue {
  const ctx = useContext(ErpContext);
  if (!ctx) throw new Error('useErp must be used inside ErpProvider');
  return ctx;
}
