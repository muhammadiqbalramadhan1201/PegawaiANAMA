declare const __APP_AUTO_VERSION__: string | undefined;

export function getClientAutoAppVersion(): string {
  if (typeof __APP_AUTO_VERSION__ === 'string' && __APP_AUTO_VERSION__.trim()) {
    return __APP_AUTO_VERSION__.trim();
  }
  return '2026.12.30';
}

export const AUTO_APP_VERSION = getClientAutoAppVersion();
