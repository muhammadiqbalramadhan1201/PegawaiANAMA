import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

const HISTORY_STATE_KEY = 'pegawaiManNav';
type HistoryNavMarker = 'dashboard' | 'subpage';

interface BackNavigationContextValue {
  overlayCount: number;
  register: (onClose: () => void) => () => void;
  closeAllOverlays: () => void;
  setDashboardHandler: (fn: () => void) => void;
  goToDashboard: () => void;
}

const BackNavigationContext = createContext<BackNavigationContextValue | null>(null);

export const BackNavigationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const overlaysRef = useRef<Map<symbol, () => void>>(new Map());
  const [overlayCount, setOverlayCount] = useState(0);
  const dashboardHandlerRef = useRef<() => void>(() => {});

  const register = useCallback((onClose: () => void) => {
    const token = Symbol('back_overlay');
    overlaysRef.current.set(token, onClose);
    setOverlayCount(overlaysRef.current.size);

    return () => {
      overlaysRef.current.delete(token);
      setOverlayCount(overlaysRef.current.size);
    };
  }, []);

  const closeAllOverlays = useCallback(() => {
    const callbacks = Array.from(overlaysRef.current.values());
    for (const cb of callbacks) {
      try {
        cb();
      } catch {
        // ignore individual cleanup errors
      }
    }
  }, []);

  const setDashboardHandler = useCallback((fn: () => void) => {
    dashboardHandlerRef.current = fn;
  }, []);

  const goToDashboard = useCallback(() => {
    closeAllOverlays();
    dashboardHandlerRef.current();
  }, [closeAllOverlays]);

  const value = useMemo<BackNavigationContextValue>(
    () => ({
      overlayCount,
      register,
      closeAllOverlays,
      setDashboardHandler,
      goToDashboard,
    }),
    [overlayCount, register, closeAllOverlays, setDashboardHandler, goToDashboard]
  );

  return <BackNavigationContext.Provider value={value}>{children}</BackNavigationContext.Provider>;
};

export function useBackNavigationContext() {
  const ctx = useContext(BackNavigationContext);
  if (!ctx) {
    throw new Error('useBackNavigationContext must be used inside BackNavigationProvider');
  }
  return ctx;
}

export function useAppBackNavigation() {
  const ctx = useContext(BackNavigationContext);
  return {
    goToDashboard: ctx ? ctx.goToDashboard : () => {},
    overlayCount: ctx ? ctx.overlayCount : 0,
  };
}

export function useRegisterBackOverlay(isOpen: boolean, onClose: () => void) {
  const ctx = useContext(BackNavigationContext);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!ctx || !isOpen) return;
    return ctx.register(() => onCloseRef.current());
  }, [ctx, isOpen]);
}

function getNavMarker(): HistoryNavMarker | undefined {
  try {
    const state = window.history.state as Record<string, unknown> | null;
    const val = state?.[HISTORY_STATE_KEY];
    if (val === 'dashboard' || val === 'subpage') return val;
  } catch {
    // ignore restricted history access
  }
  return undefined;
}

function buildStateWithMarker(marker: HistoryNavMarker): Record<string, unknown> {
  try {
    const current =
      window.history.state && typeof window.history.state === 'object'
        ? (window.history.state as Record<string, unknown>)
        : {};
    return { ...current, [HISTORY_STATE_KEY]: marker };
  } catch {
    return { [HISTORY_STATE_KEY]: marker };
  }
}

function currentUrl(): string {
  return window.location.pathname + window.location.search + window.location.hash;
}

/**
 * Triggers platform-native app exit when on Dashboard (Menu Awal).
 * Never calls forced window.close() in web browser / PWA browser mode.
 */
export function triggerPlatformExit(): void {
  const win = window as unknown as {
    Android?: { exitApp?: () => void };
    Capacitor?: { Plugins?: { App?: { exitApp?: () => void } } };
  };
  const nav = navigator as unknown as {
    app?: { exitApp?: () => void };
  };

  if (typeof win.Capacitor?.Plugins?.App?.exitApp === 'function') {
    win.Capacitor.Plugins.App.exitApp();
    return;
  }
  if (typeof win.Android?.exitApp === 'function') {
    win.Android.exitApp();
    return;
  }
  if (typeof nav.app?.exitApp === 'function') {
    nav.app.exitApp();
    return;
  }
  // In standard PWA / Web App browser mode, platform native Back at the root
  // history entry already exits/minimizes the standalone PWA or navigates back
  // out of the web app without forced window.close().
}

interface UseDashboardBackNavigationOptions {
  isAtDashboard: boolean;
  onReturnToDashboard: () => void;
}

/**
 * Synchronizes browser/Android back navigation with Dashboard (Menu Awal):
 * - Outside Dashboard (any menu, subtab, form, modal, detail): keeps at most ONE
 *   history sentinel ('subpage') so pressing Back once returns directly to Dashboard.
 * - On Dashboard: cleans up any leftover 'subpage' sentinel so pressing Back exits
 *   according to the host platform without looping or redirecting internally.
 */
export function useDashboardBackNavigation({
  isAtDashboard,
  onReturnToDashboard,
}: UseDashboardBackNavigationOptions) {
  const isAtDashboardRef = useRef(isAtDashboard);
  const onReturnRef = useRef(onReturnToDashboard);
  const ignoreNextPopRef = useRef(false);
  const ignoreTimerRef = useRef<number | null>(null);

  isAtDashboardRef.current = isAtDashboard;
  onReturnRef.current = onReturnToDashboard;

  // Register global popstate and optional native Android/Capacitor backbutton listeners
  useEffect(() => {
    const handlePopState = () => {
      if (ignoreNextPopRef.current) {
        ignoreNextPopRef.current = false;
        if (ignoreTimerRef.current !== null) {
          window.clearTimeout(ignoreTimerRef.current);
          ignoreTimerRef.current = null;
        }
        if (!isAtDashboardRef.current && getNavMarker() !== 'subpage') {
          window.history.pushState(buildStateWithMarker('subpage'), '', currentUrl());
        }
        return;
      }

      if (!isAtDashboardRef.current) {
        if (getNavMarker() !== 'dashboard') {
          window.history.replaceState(buildStateWithMarker('dashboard'), '', currentUrl());
        }
        onReturnRef.current();
        return;
      }

      // Already at Dashboard: allow platform exit without internal redirection
      triggerPlatformExit();
    };

    const handleNativeBackEvent = (ev: Event) => {
      if (!isAtDashboardRef.current) {
        if (typeof ev.preventDefault === 'function') ev.preventDefault();
        onReturnRef.current();
        return;
      }
      triggerPlatformExit();
    };

    window.addEventListener('popstate', handlePopState);
    document.addEventListener('backbutton', handleNativeBackEvent);
    document.addEventListener('ionBackButton', handleNativeBackEvent);

    return () => {
      window.removeEventListener('popstate', handlePopState);
      document.removeEventListener('backbutton', handleNativeBackEvent);
      document.removeEventListener('ionBackButton', handleNativeBackEvent);
      if (ignoreTimerRef.current !== null) {
        window.clearTimeout(ignoreTimerRef.current);
        ignoreTimerRef.current = null;
      }
    };
  }, []);

  // Synchronize single history sentinel whenever Dashboard vs Non-Dashboard state changes
  useEffect(() => {
    const marker = getNavMarker();

    if (!isAtDashboard) {
      if (marker !== 'subpage') {
        if (marker !== 'dashboard') {
          window.history.replaceState(buildStateWithMarker('dashboard'), '', currentUrl());
        }
        window.history.pushState(buildStateWithMarker('subpage'), '', currentUrl());
      }
      return;
    }

    // Back at Dashboard: ensure no leftover 'subpage' sentinel remains
    if (marker === 'subpage') {
      ignoreNextPopRef.current = true;
      window.history.back();
      if (ignoreTimerRef.current !== null) {
        window.clearTimeout(ignoreTimerRef.current);
      }
      ignoreTimerRef.current = window.setTimeout(() => {
        ignoreNextPopRef.current = false;
        ignoreTimerRef.current = null;
      }, 400);
    } else if (marker !== 'dashboard') {
      window.history.replaceState(buildStateWithMarker('dashboard'), '', currentUrl());
    }
  }, [isAtDashboard]);
}
