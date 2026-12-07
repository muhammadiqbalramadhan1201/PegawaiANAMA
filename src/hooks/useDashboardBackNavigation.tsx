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
  closeTopOverlay: () => boolean;
  closeAllOverlays: () => void;
  setDashboardHandler: (fn: () => void) => void;
  setStepBackHandler: (fn: () => void) => void;
  goBack: () => void;
  goToDashboard: () => void;
}

const BackNavigationContext = createContext<BackNavigationContextValue | null>(null);

export const BackNavigationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const overlaysRef = useRef<Map<symbol, () => void>>(new Map());
  const [overlayCount, setOverlayCount] = useState(0);
  const dashboardHandlerRef = useRef<() => void>(() => {});
  const stepBackHandlerRef = useRef<() => void>(() => {});

  const register = useCallback((onClose: () => void) => {
    const token = Symbol('back_overlay');
    overlaysRef.current.set(token, onClose);
    setOverlayCount(overlaysRef.current.size);

    return () => {
      overlaysRef.current.delete(token);
      setOverlayCount(overlaysRef.current.size);
    };
  }, []);

  const closeTopOverlay = useCallback((): boolean => {
    const entries = Array.from(overlaysRef.current.entries());
    if (entries.length === 0) return false;
    const [, topCallback] = entries[entries.length - 1];
    try {
      topCallback();
    } catch {
      // ignore individual cleanup errors
    }
    return true;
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

  const setStepBackHandler = useCallback((fn: () => void) => {
    stepBackHandlerRef.current = fn;
  }, []);

  const goBack = useCallback(() => {
    if (closeTopOverlay()) return;
    stepBackHandlerRef.current();
  }, [closeTopOverlay]);

  const goToDashboard = useCallback(() => {
    closeAllOverlays();
    dashboardHandlerRef.current();
  }, [closeAllOverlays]);

  const value = useMemo<BackNavigationContextValue>(
    () => ({
      overlayCount,
      register,
      closeTopOverlay,
      closeAllOverlays,
      setDashboardHandler,
      setStepBackHandler,
      goBack,
      goToDashboard,
    }),
    [
      overlayCount,
      register,
      closeTopOverlay,
      closeAllOverlays,
      setDashboardHandler,
      setStepBackHandler,
      goBack,
      goToDashboard,
    ]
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
    goBack: ctx ? ctx.goBack : () => {},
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
  onStepBack?: () => void;
  onReturnToDashboard: () => void;
}

/**
 * Synchronizes browser/Android back navigation with step-by-step history:
 * - Outside Dashboard (modals, subpages, menus): pressing Back closes only the
 *   topmost overlay or returns one step to the previous page, re-arming the
 *   sentinel while still outside Dashboard.
 * - On Dashboard: cleans up any leftover 'subpage' sentinel so pressing Back
 *   exits according to the host platform without looping or redirecting internally.
 */
export function useDashboardBackNavigation({
  isAtDashboard,
  onStepBack,
  onReturnToDashboard,
}: UseDashboardBackNavigationOptions) {
  const ctx = useContext(BackNavigationContext);
  const ctxRef = useRef(ctx);
  ctxRef.current = ctx;

  const isAtDashboardRef = useRef(isAtDashboard);
  const onStepBackRef = useRef(onStepBack);
  const onReturnRef = useRef(onReturnToDashboard);
  const ignoreNextPopRef = useRef(false);
  const ignoreTimerRef = useRef<number | null>(null);
  const [popCount, setPopCount] = useState(0);

  isAtDashboardRef.current = isAtDashboard;
  onStepBackRef.current = onStepBack;
  onReturnRef.current = onReturnToDashboard;

  // Register global popstate and optional native Android/Capacitor backbutton listeners
  useEffect(() => {
    const performOneStepBack = () => {
      if (ctxRef.current?.closeTopOverlay()) return;
      if (onStepBackRef.current) {
        onStepBackRef.current();
      } else {
        onReturnRef.current();
      }
    };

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
        performOneStepBack();
        setPopCount((c) => c + 1);
        return;
      }

      // Already at Dashboard: allow platform exit without internal redirection
      triggerPlatformExit();
    };

    const handleNativeBackEvent = (ev: Event) => {
      if (!isAtDashboardRef.current) {
        if (typeof ev.preventDefault === 'function') ev.preventDefault();
        performOneStepBack();
        setPopCount((c) => c + 1);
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

  // Synchronize history sentinel whenever Dashboard vs Non-Dashboard state or popCount changes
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
  }, [isAtDashboard, popCount]);
}
