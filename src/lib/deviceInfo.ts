interface NavigatorUADataHighEntropyValues {
  architecture?: string;
  bitness?: string;
  mobile?: boolean;
  model?: string;
  platform?: string;
  platformVersion?: string;
  uaFullVersion?: string;
}

interface NavigatorUAData {
  brands?: Array<{ brand: string; version: string }>;
  mobile?: boolean;
  platform?: string;
  getHighEntropyValues?: (hints: string[]) => Promise<NavigatorUADataHighEntropyValues>;
}

const GENERIC_UA_TOKENS = new Set([
  'k',
  'wv',
  'u',
  'linux',
  'android',
  'mobile',
  'en',
  'id',
  'en-us',
  'en-gb',
  'id-id',
  'arm',
  'arm64',
  'aarch64',
  'x86',
  'x86_64',
  'zh-cn',
  'zh-tw',
]);

const MODEL_PATTERN =
  /\b(SM-[A-Z0-9]+|CPH\d{4}|RMX\d{4}|M\d{4}[A-Z0-9]+|2[1-9]\d{2}[A-Z0-9]{4,8}|V\d{4}[A-Z0-9]*|TECNO\s+[A-Z0-9-]+|Infinix\s+[A-Z0-9-]+|vivo\s+[A-Z0-9-]+|OPPO\s+[A-Z0-9-]+|Pixel\s+[0-9][A-Za-z0-9\s-]{0,12}|Redmi\s+[A-Za-z0-9\s+]{1,16}|POCO\s+[A-Za-z0-9\s+]{1,16}|itel\s+[A-Z0-9-]+|Realme\s+[A-Za-z0-9\s+]{1,14})\b/i;

function isUsableModel(raw: string | undefined | null): raw is string {
  if (!raw) return false;
  const cleaned = raw.trim().replace(/^["']+|["']+$/g, '');
  if (!cleaned || cleaned.length < 2) return false;
  const lower = cleaned.toLowerCase();
  if (GENERIC_UA_TOKENS.has(lower)) return false;
  if (/^[a-z]{2}[-_][a-z]{2}$/i.test(cleaned)) return false;
  if (/^android\s*\d/i.test(cleaned)) return false;
  return true;
}

function formatPlatformVersion(raw: string | undefined | null): string {
  if (!raw) return '';
  const cleaned = raw.trim().replace(/^["']+|["']+$/g, '');
  if (!cleaned) return '';
  const parts = cleaned.split('.').map((p) => p.trim());
  const major = parts[0];
  const minor = parts[1];
  if (!major || major === '0' || !/^\d+$/.test(major)) return '';
  if (minor && minor !== '0' && /^\d+$/.test(minor)) {
    return `${major}.${minor}`;
  }
  return major;
}

function extractAndroidModelFromUa(ua: string): string {
  const buildMatch = ua.match(/Android\s+[\d.]*[^;)]*;\s*([^;)]+?)\s*(?:Build\/|\))/i);
  if (buildMatch && buildMatch[1]) {
    const segments = buildMatch[1]
      .split(';')
      .map((s) => s.trim())
      .filter(Boolean);
    for (let i = segments.length - 1; i >= 0; i -= 1) {
      if (isUsableModel(segments[i])) return segments[i];
    }
  }
  const parenMatch = ua.match(/Android\s+[\d.]*;\s*([^)]+)\)/i);
  if (parenMatch && parenMatch[1]) {
    const segments = parenMatch[1]
      .split(';')
      .map((s) => s.trim())
      .filter(Boolean);
    for (let i = segments.length - 1; i >= 0; i -= 1) {
      const candidate = segments[i].replace(/\s+Build\/.*$/i, '').trim();
      if (isUsableModel(candidate)) return candidate;
    }
  }
  const codeMatch = ua.match(MODEL_PATTERN);
  if (codeMatch && codeMatch[1] && isUsableModel(codeMatch[1])) {
    return codeMatch[1].trim();
  }
  return '';
}

function detectBrowserLabel(ua: string): string {
  if (/;\s*wv\)/i.test(ua)) return 'WebView';
  if (/SamsungBrowser/i.test(ua)) return 'Samsung Internet';
  if (/EdgA\//i.test(ua)) return 'Edge';
  if (/OPR\/|Opera/i.test(ua)) return 'Opera';
  if (/Firefox\//i.test(ua)) return 'Firefox';
  if (/MiuiBrowser/i.test(ua)) return 'Mi Browser';
  if (/HeyTapBrowser|ColorOS/i.test(ua)) return 'OPPO Browser';
  if (/VivoBrowser/i.test(ua)) return 'Vivo Browser';
  if (/Chrome\//i.test(ua)) return 'Chrome';
  return '';
}

async function getHighEntropyHints(): Promise<NavigatorUADataHighEntropyValues | null> {
  if (typeof navigator === 'undefined') return null;
  const navWithUad = navigator as Navigator & { userAgentData?: NavigatorUAData };
  const uad = navWithUad.userAgentData;
  if (!uad?.getHighEntropyValues) return null;

  try {
    const timeout = new Promise<null>((resolve) => {
      setTimeout(() => resolve(null), 800);
    });
    const hints = await Promise.race([
      uad.getHighEntropyValues(['model', 'platform', 'platformVersion', 'mobile']),
      timeout,
    ]);
    return hints;
  } catch {
    return null;
  }
}

export async function collectClientDeviceInfo(): Promise<string> {
  if (typeof navigator === 'undefined') return '';
  const ua = String(navigator.userAgent || '').trim();
  const hints = await getHighEntropyHints();

  const hintPlatform = String(hints?.platform || '').trim();
  const hintModel = isUsableModel(hints?.model) ? hints!.model!.trim() : '';
  const hintVersion = formatPlatformVersion(hints?.platformVersion);

  const isAndroid = /Android/i.test(hintPlatform) || /Android/i.test(ua);
  if (isAndroid) {
    const uaVersionMatch = ua.match(/Android\s+([\d.]+)/i);
    const androidVer = hintVersion || (uaVersionMatch ? formatPlatformVersion(uaVersionMatch[1]) : '');
    const model = hintModel || extractAndroidModelFromUa(ua);
    const osLabel = androidVer ? `Android ${androidVer}` : 'Android';
    if (model) {
      return `${model} (${osLabel})`.slice(0, 260);
    }
    const browser = detectBrowserLabel(ua);
    return (browser ? `${osLabel} (${browser})` : osLabel).slice(0, 260);
  }

  if (/iPhone/i.test(ua)) {
    const iosMatch = ua.match(/OS\s+([\d_]+)/i);
    return iosMatch ? `iPhone (iOS ${iosMatch[1].replace(/_/g, '.')})` : 'iPhone';
  }
  if (/iPad/i.test(ua)) {
    const iosMatch = ua.match(/OS\s+([\d_]+)/i);
    return iosMatch ? `iPad (iOS ${iosMatch[1].replace(/_/g, '.')})` : 'iPad';
  }

  if (hintModel) {
    const plat = hintPlatform ? ` (${hintPlatform}${hintVersion ? ` ${hintVersion}` : ''})` : '';
    return `${hintModel}${plat}`.slice(0, 260);
  }

  if (/Windows/i.test(hintPlatform) || /Windows NT/i.test(ua)) return 'Komputer Windows';
  if (/macOS/i.test(hintPlatform) || /Macintosh|Mac OS X/i.test(ua)) return 'Komputer Mac';
  if (/Linux/i.test(hintPlatform) || /Linux/i.test(ua)) return 'Perangkat Linux';

  return ua.slice(0, 260);
}
