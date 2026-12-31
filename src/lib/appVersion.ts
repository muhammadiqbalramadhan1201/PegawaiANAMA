declare const __APP_AUTO_VERSION__: string | undefined;

export function getClientAutoAppVersion(): string {
  if (typeof __APP_AUTO_VERSION__ === 'string' && /^\d+\.\d+\.\d+$/.test(__APP_AUTO_VERSION__.trim())) {
    return __APP_AUTO_VERSION__.trim();
  }
  return '5.2.0';
}

export const AUTO_APP_VERSION = getClientAutoAppVersion();
