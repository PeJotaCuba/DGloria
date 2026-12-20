import type { BeforeSendEvent } from '@vercel/analytics';

export const PRODUCTION_ANALYTICS_HOSTNAME = 'dgloria.vercel.app';

const BLOCKED_PATH_SEGMENTS = [
  '/gestion',
  '/solicitud',
  '/estadisticas',
  '/control',
  '/admin',
  '/auth',
  '/login',
  '/api',
  '/dvc',
];

const BLOCKED_QUERY_KEYS = [
  'opengestion',
  'token',
  'session',
  'sessiontoken',
  'dvc',
  'dvccode',
  'auth',
  'secret',
  'password',
  'pin',
  'admin',
  'key',
];

const SCRUB_QUERY_KEYS = [
  'code',
  'id',
  'reservationid',
  'trackingcode',
  'phone',
  'email',
  'emailorphone',
];

declare global {
  interface Window {
    __DG_ADMIN_PANEL_OPEN__?: boolean;
  }
}

export function setAnalyticsAdminPanelOpen(isOpen: boolean): void {
  if (typeof window !== 'undefined') {
    window.__DG_ADMIN_PANEL_OPEN__ = isOpen;
  }
}

/**
 * Normalizes public routes and excludes all private/admin paths, tokens,
 * access IDs, and non-production domains before sending events to Vercel.
 */
export function filterVercelAnalyticsEvent(
  event: BeforeSendEvent
): BeforeSendEvent | null {
  try {
    if (typeof window !== 'undefined' && window.__DG_ADMIN_PANEL_OPEN__) {
      return null;
    }

    const parsed = new URL(event.url);

    // Track only the official production domain
    if (parsed.hostname.toLowerCase() !== PRODUCTION_ANALYTICS_HOSTNAME) {
      return null;
    }

    const lowerPath = parsed.pathname.toLowerCase();

    // Block any private/administrative route
    if (
      BLOCKED_PATH_SEGMENTS.some(
        (segment) =>
          lowerPath === segment ||
          lowerPath.startsWith(`${segment}/`) ||
          lowerPath.includes(segment)
      )
    ) {
      return null;
    }

    // Block any URL containing access IDs, DVC codes, or tokens
    for (const [paramKey, paramValue] of parsed.searchParams.entries()) {
      const k = paramKey.toLowerCase();
      const v = paramValue.toLowerCase();
      if (
        BLOCKED_QUERY_KEYS.includes(k) ||
        v.includes('dvc-') ||
        v.includes('bearer ')
      ) {
        return null;
      }
    }

    if (parsed.hash) {
      const lowerHash = parsed.hash.toLowerCase();
      if (
        lowerHash.includes('token') ||
        lowerHash.includes('dvc-') ||
        lowerHash.includes('opengestion') ||
        lowerHash.includes('gestion') ||
        lowerHash.includes('solicitud') ||
        lowerHash.includes('estadisticas') ||
        lowerHash.includes('control') ||
        lowerHash.includes('admin')
      ) {
        return null;
      }
      parsed.hash = '';
    }

    // Consolidate canonical public paths (especially /menu and /consulta)
    if (
      lowerPath === '/menu' ||
      lowerPath === '/menu/' ||
      lowerPath === '/menu.html' ||
      lowerPath === '/menu/index.html'
    ) {
      parsed.pathname = '/menu';
    } else if (
      lowerPath === '/consulta' ||
      lowerPath === '/consulta/' ||
      lowerPath === '/consulta.html' ||
      lowerPath === '/consulta/index.html'
    ) {
      parsed.pathname = '/consulta';
    } else if (lowerPath === '/index.html') {
      parsed.pathname = '/';
    }

    // Scrub reservation lookup codes or personal contact details from query strings
    for (const key of Array.from(parsed.searchParams.keys())) {
      if (SCRUB_QUERY_KEYS.includes(key.toLowerCase())) {
        parsed.searchParams.delete(key);
      }
    }

    return {
      ...event,
      url: parsed.toString(),
    };
  } catch {
    return null;
  }
}
