/// <reference types="node" />

import { ConvexHttpClient } from 'convex/browser';
import { api } from '../convex/_generated/api.js';
import type {
  AnalyticsCountryItem,
  AnalyticsEvolutionPoint,
  AnalyticsPageItem,
  AnalyticsPeriod,
  AnalyticsReferrerItem,
  WebAnalyticsErrorResponse,
  WebAnalyticsSuccessResponse,
} from '../src/types/analytics.js';

const VERCEL_COUNT_URL =
  'https://api.vercel.com/v1/query/web-analytics/visits/count';
const VERCEL_AGGREGATE_URL =
  'https://api.vercel.com/v1/query/web-analytics/visits/aggregate';
const PRODUCTION_DOMAIN = 'dgloria.vercel.app';
const BUSINESS_TIMEZONE = 'America/Havana';
const ALLOWED_ROLES = new Set(['ADMIN_GENERAL', 'DUENO', 'DUENO_CAJERO']);

const CACHE_TTL_MS = 60_000;
const REFRESH_COOLDOWN_MS = 10_000;
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 30;

const BLOCKED_PATH_FRAGMENTS = [
  '/gestion',
  '/solicitud',
  '/estadisticas',
  '/admin',
  '/auth',
  '/login',
  '/api',
  '/dvc',
];

interface CacheEntry {
  expiresAt: number;
  createdAt: number;
  payload: WebAnalyticsSuccessResponse;
}

const analyticsCache = new Map<string, CacheEntry>();
const rateLimitMap = new Map<string, number[]>();

const regionNamesEs = (() => {
  try {
    return new Intl.DisplayNames(['es'], { type: 'region' });
  } catch {
    return null;
  }
})();

function jsonResponse(
  body: WebAnalyticsSuccessResponse | WebAnalyticsErrorResponse,
  status = 200,
  extraHeaders?: Record<string, string>
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store, private',
      ...extraHeaders,
    },
  });
}

function getEnv(name: string, envOverride?: Record<string, string | undefined>): string {
  const val = envOverride?.[name] ?? process.env[name];
  return typeof val === 'string' ? val.trim() : '';
}

function checkRateLimit(key: string): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const cutoff = now - RATE_LIMIT_WINDOW_MS;
  const timestamps = (rateLimitMap.get(key) || []).filter((t) => t > cutoff);

  if (timestamps.length >= RATE_LIMIT_MAX_REQUESTS) {
    const oldest = timestamps[0] || now;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + RATE_LIMIT_WINDOW_MS - now) / 1000));
    rateLimitMap.set(key, timestamps);
    return { allowed: false, retryAfterSec };
  }

  timestamps.push(now);
  rateLimitMap.set(key, timestamps);
  return { allowed: true, retryAfterSec: 0 };
}

function formatHavanaDateString(date: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: BUSINESS_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

function shiftCalendarDate(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d + deltaDays, 12, 0, 0));
  return utc.toISOString().slice(0, 10);
}

function getHavanaDayStartUtcIso(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const probeUtc = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));

  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: BUSINESS_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(probeUtc);

  const getPart = (type: string) =>
    Number(parts.find((p) => p.type === type)?.value || '0');

  const havanaAsUtc = Date.UTC(
    getPart('year'),
    getPart('month') - 1,
    getPart('day'),
    getPart('hour'),
    getPart('minute'),
    getPart('second')
  );
  const offsetMs = havanaAsUtc - probeUtc.getTime();
  const midnightUtcMs = Date.UTC(y, m - 1, d, 0, 0, 0, 0) - offsetMs;
  return new Date(midnightUtcMs).toISOString();
}

function getPeriodRange(period: AnalyticsPeriod): {
  periodLabel: string;
  since: string;
  until: string;
  countUntil: string;
  startDate: string;
  endDate: string;
} {
  const now = new Date();
  const todayStr = formatHavanaDateString(now);
  const nowIso = now.toISOString();
  // Vercel /visits/count truncates `until` down to 00:00:00.000Z UTC of the given day,
  // which omits all visits from the current UTC day unless `until` advances to next UTC midnight.
  const countUntil = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1, 0, 0, 0, 0)
  ).toISOString();

  if (period === 'today') {
    return {
      periodLabel: 'Hoy',
      since: getHavanaDayStartUtcIso(todayStr),
      until: nowIso,
      countUntil,
      startDate: todayStr,
      endDate: todayStr,
    };
  }

  if (period === '7d') {
    const startDate = shiftCalendarDate(todayStr, -6);
    return {
      periodLabel: 'Últimos 7 días',
      since: getHavanaDayStartUtcIso(startDate),
      until: nowIso,
      countUntil,
      startDate,
      endDate: todayStr,
    };
  }

  const startDate = shiftCalendarDate(todayStr, -29);
  return {
    periodLabel: 'Últimos 30 días',
    since: getHavanaDayStartUtcIso(startDate),
    until: nowIso,
    countUntil,
    startDate,
    endDate: todayStr,
  };
}

function buildVercelQueryUrl(
  baseUrl: string,
  config: { projectId: string; teamId?: string; teamSlug?: string },
  params: Record<string, string | number | undefined>
): string {
  const url = new URL(baseUrl);
  url.searchParams.set('projectId', config.projectId);
  if (config.teamId) {
    if (config.teamId.startsWith('team_')) {
      url.searchParams.set('teamId', config.teamId);
    } else {
      url.searchParams.set('slug', config.teamId);
    }
  } else if (config.teamSlug) {
    url.searchParams.set('slug', config.teamSlug);
  }

  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== '') {
      url.searchParams.set(k, String(v));
    }
  }

  return url.toString();
}

class VercelApiHttpError extends Error {
  status: number;
  bodyText: string;

  constructor(status: number, message: string, bodyText = '') {
    super(message);
    this.status = status;
    this.bodyText = bodyText;
  }
}

async function fetchVercelAnalyticsJson(url: string, token: string): Promise<any> {
  const response = await fetch(url, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
    },
    signal: AbortSignal.timeout(12_000),
  });

  const text = await response.text();
  let parsed: any = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = null;
  }

  if (!response.ok) {
    const apiMsg =
      parsed?.error?.message ||
      parsed?.message ||
      `Error HTTP ${response.status} al consultar Vercel Web Analytics.`;
    throw new VercelApiHttpError(response.status, apiMsg, text);
  }

  return parsed;
}

function toNumber(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

function extractCountMetrics(raw: any): { visitors: number; pageviews: number } {
  const payload =
    Array.isArray(raw?.data) && raw.data.length > 0
      ? raw.data[0]
      : raw?.data && typeof raw.data === 'object'
        ? raw.data
        : raw || {};

  return {
    visitors: toNumber(payload.visitors ?? payload.totalVisitors),
    pageviews: toNumber(
      payload.pageviews ?? payload.pageViews ?? payload.views ?? payload.totalPageviews
    ),
  };
}

function extractAggregateRows(raw: any): Array<Record<string, any>> {
  if (Array.isArray(raw?.data)) return raw.data;
  if (Array.isArray(raw)) return raw;
  return [];
}

function formatDayShortLabel(dateStr: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateStr);
  if (!match) return dateStr;
  return `${match[3]}/${match[2]}`;
}

function formatHourShortLabel(rawKey: string): string {
  const parsed = new Date(rawKey);
  if (!Number.isNaN(parsed.getTime())) {
    return new Intl.DateTimeFormat('es-ES', {
      timeZone: BUSINESS_TIMEZONE,
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).format(parsed);
  }
  const hourMatch = /(\d{1,2}):(\d{2})/.exec(rawKey);
  if (hourMatch) {
    return `${hourMatch[1].padStart(2, '0')}:${hourMatch[2]}`;
  }
  return rawKey;
}

function buildEvolutionSeries(
  rows: Array<Record<string, any>>,
  granularity: 'hour' | 'day',
  period: AnalyticsPeriod,
  startDate: string,
  endDate: string
): AnalyticsEvolutionPoint[] {
  if (granularity === 'hour') {
    return rows
      .map((row) => {
        const rawKey = String(
          row.hour ?? row.timestamp ?? row.date ?? row.key ?? ''
        ).trim();
        return {
          key: rawKey,
          label: formatHourShortLabel(rawKey),
          visitors: toNumber(row.visitors),
          pageviews: toNumber(row.pageviews ?? row.pageViews ?? row.views),
        };
      })
      .filter((item) => item.key.length > 0)
      .sort((a, b) => a.key.localeCompare(b.key));
  }

  const byDate = new Map<string, { visitors: number; pageviews: number }>();
  for (const row of rows) {
    const rawKey = String(
      row.day ?? row.timestamp ?? row.date ?? row.key ?? ''
    ).trim();
    if (!rawKey) continue;

    let dateKey = rawKey.slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) {
      const parsed = new Date(rawKey);
      if (!Number.isNaN(parsed.getTime())) {
        dateKey = formatHavanaDateString(parsed);
      }
    }

    const prev = byDate.get(dateKey) || { visitors: 0, pageviews: 0 };
    byDate.set(dateKey, {
      visitors: prev.visitors + toNumber(row.visitors),
      pageviews:
        prev.pageviews + toNumber(row.pageviews ?? row.pageViews ?? row.views),
    });
  }

  if (period === 'today') {
    const todayMetrics = byDate.get(startDate);
    if (!todayMetrics && byDate.size === 0) return [];
    const entries = Array.from(byDate.entries()).sort((a, b) =>
      a[0].localeCompare(b[0])
    );
    return entries.map(([dateKey, metrics]) => ({
      key: dateKey,
      label: formatDayShortLabel(dateKey),
      visitors: metrics.visitors,
      pageviews: metrics.pageviews,
    }));
  }

  const series: AnalyticsEvolutionPoint[] = [];
  let cursor = startDate;
  let guard = 0;
  while (cursor <= endDate && guard < 40) {
    const metrics = byDate.get(cursor) || { visitors: 0, pageviews: 0 };
    series.push({
      key: cursor,
      label: formatDayShortLabel(cursor),
      visitors: metrics.visitors,
      pageviews: metrics.pageviews,
    });
    cursor = shiftCalendarDate(cursor, 1);
    guard++;
  }

  return series;
}

function resolveCountryName(code: string): string {
  const clean = code.trim();
  if (!clean || clean.toLowerCase() === 'unknown' || clean === 'XX') {
    return 'Desconocido';
  }
  if (clean.toLowerCase() === 'others') {
    return 'Otros';
  }
  const upper = clean.toUpperCase();
  if (/^[A-Z]{2}$/.test(upper) && regionNamesEs) {
    try {
      return regionNamesEs.of(upper) || upper;
    } catch {
      return upper;
    }
  }
  return clean;
}

function buildCountriesList(
  rows: Array<Record<string, any>>,
  totalOverviewVisitors: number
): AnalyticsCountryItem[] {
  const items = rows.map((row) => {
    const code = String(row.country ?? row.key ?? '').trim() || 'XX';
    const visitors = toNumber(row.visitors);
    const pageviews = toNumber(row.pageviews ?? row.pageViews ?? row.views);
    return {
      countryCode: code.toUpperCase(),
      countryName: resolveCountryName(code),
      visitors,
      pageviews,
    };
  });

  const sumVisitors = items.reduce((acc, i) => acc + i.visitors, 0);
  const denominator = totalOverviewVisitors > 0 ? totalOverviewVisitors : sumVisitors;

  return items
    .map((item) => ({
      ...item,
      percentage:
        denominator > 0
          ? Math.round((item.visitors / denominator) * 1000) / 10
          : 0,
    }))
    .sort((a, b) => b.visitors - a.visitors || b.pageviews - a.pageviews);
}

function formatPageLabel(path: string): {
  label: string;
  isHome: boolean;
  isMenu: boolean;
} {
  const normalized = path.trim().toLowerCase().replace(/\/+$/, '') || '/';
  if (normalized === '/' || normalized === '/index.html') {
    return { label: 'Portada / Inicio', isHome: true, isMenu: false };
  }
  if (
    normalized === '/menu' ||
    normalized === '/menu.html' ||
    normalized === '/menu/index.html'
  ) {
    return { label: 'Carta Pública (/menu)', isHome: false, isMenu: true };
  }
  if (
    normalized === '/consulta' ||
    normalized === '/consulta.html' ||
    normalized === '/consulta/index.html'
  ) {
    return { label: 'Consulta de Reservaciones', isHome: false, isMenu: false };
  }
  return { label: path, isHome: false, isMenu: false };
}

function normalizePublicPath(rawPath: string): string {
  const trimmed = rawPath.trim() || '/';
  const lower = trimmed.toLowerCase();
  if (lower === '/' || lower === '/index.html') return '/';
  if (
    lower === '/menu' ||
    lower === '/menu/' ||
    lower === '/menu.html' ||
    lower === '/menu/index.html'
  ) {
    return '/menu';
  }
  if (
    lower === '/consulta' ||
    lower === '/consulta/' ||
    lower === '/consulta.html' ||
    lower === '/consulta/index.html'
  ) {
    return '/consulta';
  }
  return trimmed;
}

function buildPagesList(rows: Array<Record<string, any>>): AnalyticsPageItem[] {
  const merged = new Map<string, AnalyticsPageItem>();

  for (const row of rows) {
    const rawPath = String(row.requestPath ?? row.route ?? row.key ?? '/').trim() || '/';
    const lower = rawPath.toLowerCase();
    if (BLOCKED_PATH_FRAGMENTS.some((seg) => lower.includes(seg))) {
      continue;
    }

    const canonicalPath = normalizePublicPath(rawPath);
    const visitors = toNumber(row.visitors);
    const pageviews = toNumber(row.pageviews ?? row.pageViews ?? row.views);
    const meta = formatPageLabel(canonicalPath);

    const existing = merged.get(canonicalPath);
    if (existing) {
      existing.visitors = Math.max(existing.visitors, visitors);
      existing.pageviews += pageviews;
    } else {
      merged.set(canonicalPath, {
        path: canonicalPath,
        label: meta.label,
        visitors,
        pageviews,
        isHome: meta.isHome,
        isMenu: meta.isMenu,
      });
    }
  }

  return Array.from(merged.values())
    .filter((item) => item.visitors > 0 || item.pageviews > 0)
    .sort((a, b) => b.pageviews - a.pageviews || b.visitors - a.visitors);
}

function buildReferrersList(
  rows: Array<Record<string, any>>,
  totalOverviewVisitors: number
): AnalyticsReferrerItem[] {
  const items = rows.map((row) => {
    const rawHost = String(row.referrerHostname ?? row.key ?? '').trim();
    const isDirect =
      !rawHost ||
      rawHost.toLowerCase() === 'direct' ||
      rawHost.toLowerCase() === 'null' ||
      rawHost.toLowerCase() === 'none';

    return {
      hostname: isDirect ? 'direct' : rawHost,
      label: isDirect ? 'Tráfico directo / Sin referencia' : rawHost,
      visitors: toNumber(row.visitors),
      pageviews: toNumber(row.pageviews ?? row.pageViews ?? row.views),
      isDirect,
    };
  });

  const sumVisitors = items.reduce((acc, i) => acc + i.visitors, 0);
  const denominator = totalOverviewVisitors > 0 ? totalOverviewVisitors : sumVisitors;

  return items
    .map((item) => ({
      ...item,
      percentage:
        denominator > 0
          ? Math.round((item.visitors / denominator) * 1000) / 10
          : 0,
    }))
    .sort((a, b) => b.visitors - a.visitors || b.pageviews - a.pageviews);
}

export async function handleAnalyticsRequest(
  request: Request,
  envOverride?: Record<string, string | undefined>
): Promise<Response> {
  if (request.method !== 'POST') {
    return jsonResponse(
      {
        ok: false,
        code: 'INVALID_REQUEST',
        error: 'Método no permitido. Utiliza POST.',
      },
      405
    );
  }

  // 0. Validate same-origin when Origin header is present
  const origin = request.headers.get('origin');
  const host =
    request.headers.get('x-forwarded-host') || request.headers.get('host');
  if (origin && host) {
    try {
      const originHost = new URL(origin).host.toLowerCase();
      if (originHost !== host.toLowerCase()) {
        return jsonResponse(
          {
            ok: false,
            code: 'FORBIDDEN',
            error: 'Origen no autorizado para consultar estadísticas.',
          },
          403
        );
      }
    } catch {
      return jsonResponse(
        {
          ok: false,
          code: 'INVALID_REQUEST',
          error: 'Cabecera de origen inválida.',
        },
        403
      );
    }
  }

  // 1. Validate administrative authentication headers
  const authHeader = request.headers.get('authorization') || '';
  const bearerMatch = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
  const sessionToken = bearerMatch?.[1]?.trim() || '';
  const dvcCode = (
    request.headers.get('x-dvc-code') ||
    request.headers.get('x-device-code') ||
    ''
  )
    .trim()
    .toUpperCase();

  if (!sessionToken || !dvcCode) {
    return jsonResponse(
      {
        ok: false,
        code: 'UNAUTHORIZED',
        error: 'Acceso denegado: se requiere sesión administrativa e identificador DVC.',
      },
      401
    );
  }

  const rawConvexUrl =
    getEnv('CONVEX_URL', envOverride) ||
    getEnv('VITE_CONVEX_URL', envOverride) ||
    'https://unique-wolf-577.convex.cloud';
  const convexUrl = rawConvexUrl.replace(/\.convex\.site\/?$/i, '.convex.cloud');

  let sessionValidation: any;
  try {
    const convexClient = new ConvexHttpClient(convexUrl);
    sessionValidation = await convexClient.query(api.auth.validateWebSession, {
      token: sessionToken,
      dvcCode,
    });
  } catch (err: any) {
    return jsonResponse(
      {
        ok: false,
        code: 'UNAUTHORIZED',
        error: 'No se pudo validar la sesión administrativa en Convex.',
        details: err?.message,
      },
      401
    );
  }

  if (!sessionValidation?.isValid || !sessionValidation?.user) {
    return jsonResponse(
      {
        ok: false,
        code: 'FORBIDDEN',
        error:
          sessionValidation?.message ||
          'Sesión inválida, expirada o navegador no autorizado.',
      },
      403
    );
  }

  const userRole = String(sessionValidation.user.role || '').trim();
  if (!ALLOWED_ROLES.has(userRole)) {
    return jsonResponse(
      {
        ok: false,
        code: 'FORBIDDEN',
        error: 'Tu rol no tiene permisos para consultar las estadísticas.',
      },
      403
    );
  }

  // 2. Rate limiting per authenticated admin + device
  const rateLimitKey = `${dvcCode}:${sessionValidation.user.id || 'admin'}`;
  const rateCheck = checkRateLimit(rateLimitKey);
  if (!rateCheck.allowed) {
    return jsonResponse(
      {
        ok: false,
        code: 'RATE_LIMITED',
        error: 'Has realizado demasiadas consultas en poco tiempo. Espera unos segundos.',
      },
      429,
      { 'Retry-After': String(rateCheck.retryAfterSec) }
    );
  }

  // 3. Validate request body
  let body: { period?: unknown; refresh?: unknown } = {};
  try {
    body = (await request.json()) || {};
  } catch {
    return jsonResponse(
      {
        ok: false,
        code: 'INVALID_REQUEST',
        error: 'Cuerpo de solicitud JSON inválido.',
      },
      400
    );
  }

  const period = body.period;
  if (period !== 'today' && period !== '7d' && period !== '30d') {
    return jsonResponse(
      {
        ok: false,
        code: 'INVALID_REQUEST',
        error: 'Período inválido. Debe ser "today", "7d" o "30d".',
      },
      400
    );
  }
  const forceRefresh = body.refresh === true;

  // 4. Read server-only Vercel Web Analytics environment variables
  const vercelToken = getEnv('VERCEL_ANALYTICS_TOKEN', envOverride);
  const vercelProjectId = getEnv('VERCEL_PROJECT_ID', envOverride);
  const vercelTeamId = getEnv('VERCEL_TEAM_ID', envOverride);
  const vercelTeamSlug = getEnv('VERCEL_TEAM_SLUG', envOverride);

  const missingEnvVars: string[] = [];
  if (!vercelToken) missingEnvVars.push('VERCEL_ANALYTICS_TOKEN');
  if (!vercelProjectId) missingEnvVars.push('VERCEL_PROJECT_ID');

  if (missingEnvVars.length > 0) {
    return jsonResponse(
      {
        ok: false,
        code: 'MISSING_VERCEL_CONFIG',
        missingEnvVars,
        error:
          'Faltan variables de entorno en el servidor para conectar con la API oficial de Vercel Web Analytics.',
      },
      503
    );
  }

  // 5. Short TTL cache
  const cacheKey = `${vercelProjectId}:${vercelTeamId || vercelTeamSlug || 'personal'}:${period}`;
  const existingCache = analyticsCache.get(cacheKey);
  const nowMs = Date.now();
  if (existingCache) {
    const withinTtl = nowMs < existingCache.expiresAt;
    const withinCooldown = nowMs - existingCache.createdAt < REFRESH_COOLDOWN_MS;
    if ((withinTtl && !forceRefresh) || (forceRefresh && withinCooldown)) {
      return jsonResponse({
        ...existingCache.payload,
        cached: true,
      });
    }
  }

  const range = getPeriodRange(period);
  const vercelConfig = {
    projectId: vercelProjectId,
    teamId: vercelTeamId || undefined,
    teamSlug: vercelTeamSlug || undefined,
  };

  const prodFilter = "environment eq 'production'";
  const menuProdFilter =
    "environment eq 'production' and (requestPath eq '/menu' or requestPath eq '/menu/' or requestPath eq '/menu.html')";

  try {
    // 6. Query Vercel Web Analytics API in parallel (production only)
    const totalCountPromise = fetchVercelAnalyticsJson(
      buildVercelQueryUrl(VERCEL_COUNT_URL, vercelConfig, {
        since: range.since,
        until: range.countUntil,
        filter: prodFilter,
      }),
      vercelToken
    );

    const menuCountPromise = fetchVercelAnalyticsJson(
      buildVercelQueryUrl(VERCEL_COUNT_URL, vercelConfig, {
        since: range.since,
        until: range.countUntil,
        filter: menuProdFilter,
      }),
      vercelToken
    );

    const evolutionPromise = (async (): Promise<{
      granularity: 'hour' | 'day';
      rows: Array<Record<string, any>>;
    }> => {
      if (period === 'today') {
        try {
          const hourlyRaw = await fetchVercelAnalyticsJson(
            buildVercelQueryUrl(VERCEL_AGGREGATE_URL, vercelConfig, {
              since: range.since,
              until: range.until,
              filter: prodFilter,
              by: 'hour',
              limit: 24,
            }),
            vercelToken
          );
          const hourlyRows = extractAggregateRows(hourlyRaw);
          if (hourlyRows.length > 0) {
            return { granularity: 'hour', rows: hourlyRows };
          }
        } catch (err) {
          if (err instanceof VercelApiHttpError && (err.status === 401 || err.status === 403)) {
            throw err;
          }
          // Fall back cleanly to daily granularity if hourly is unavailable
        }
      }

      const dailyRaw = await fetchVercelAnalyticsJson(
        buildVercelQueryUrl(VERCEL_AGGREGATE_URL, vercelConfig, {
          since: range.since,
          until: range.until,
          filter: prodFilter,
          by: 'day',
          limit: 35,
        }),
        vercelToken
      );
      return {
        granularity: 'day',
        rows: extractAggregateRows(dailyRaw),
      };
    })();

    const countriesPromise = fetchVercelAnalyticsJson(
      buildVercelQueryUrl(VERCEL_AGGREGATE_URL, vercelConfig, {
        since: range.since,
        until: range.until,
        filter: prodFilter,
        by: 'country',
        limit: 50,
      }),
      vercelToken
    );

    const pagesPromise = fetchVercelAnalyticsJson(
      buildVercelQueryUrl(VERCEL_AGGREGATE_URL, vercelConfig, {
        since: range.since,
        until: range.until,
        filter: prodFilter,
        by: 'requestPath',
        limit: 30,
      }),
      vercelToken
    );

    const referrersPromise = fetchVercelAnalyticsJson(
      buildVercelQueryUrl(VERCEL_AGGREGATE_URL, vercelConfig, {
        since: range.since,
        until: range.until,
        filter: prodFilter,
        by: 'referrerHostname',
        limit: 20,
      }),
      vercelToken
    ).catch((err) => {
      if (err instanceof VercelApiHttpError && (err.status === 401 || err.status === 403)) {
        throw err;
      }
      return { data: [] };
    });

    const [
      totalCountRaw,
      menuCountRaw,
      evolutionResult,
      countriesRaw,
      pagesRaw,
      referrersRaw,
    ] = await Promise.all([
      totalCountPromise,
      menuCountPromise,
      evolutionPromise,
      countriesPromise,
      pagesPromise,
      referrersPromise,
    ]);

    const overview = extractCountMetrics(totalCountRaw);
    const menu = extractCountMetrics(menuCountRaw);
    const evolution = buildEvolutionSeries(
      evolutionResult.rows,
      evolutionResult.granularity,
      period,
      range.startDate,
      range.endDate
    );
    const countries = buildCountriesList(
      extractAggregateRows(countriesRaw),
      overview.visitors
    );
    const pages = buildPagesList(extractAggregateRows(pagesRaw));
    const referrers = buildReferrersList(
      extractAggregateRows(referrersRaw),
      overview.visitors
    );

    const payload: WebAnalyticsSuccessResponse = {
      ok: true,
      period,
      periodLabel: range.periodLabel,
      domain: PRODUCTION_DOMAIN,
      timeZone: BUSINESS_TIMEZONE,
      since: range.since,
      until: range.until,
      startDate: range.startDate,
      endDate: range.endDate,
      fetchedAt: Date.now(),
      cached: false,
      granularity: evolutionResult.granularity,
      overview,
      menu,
      evolution,
      countries,
      pages,
      referrers,
    };

    analyticsCache.set(cacheKey, {
      createdAt: nowMs,
      expiresAt: nowMs + CACHE_TTL_MS,
      payload,
    });

    return jsonResponse(payload);
  } catch (err: any) {
    if (err instanceof VercelApiHttpError) {
      if (err.status === 401 || err.status === 403) {
        return jsonResponse(
          {
            ok: false,
            code: 'VERCEL_AUTH_ERROR',
            error:
              'Vercel rechazó las credenciales o permisos al consultar Web Analytics. Verifica VERCEL_ANALYTICS_TOKEN, VERCEL_PROJECT_ID y VERCEL_TEAM_ID.',
            details: err.message,
          },
          502
        );
      }

      const lowerMsg = `${err.message} ${err.bodyText}`.toLowerCase();
      if (
        err.status === 404 ||
        lowerMsg.includes('not enabled') ||
        lowerMsg.includes('web_analytics_not_enabled') ||
        lowerMsg.includes('web analytics')
      ) {
        return jsonResponse(
          {
            ok: false,
            code: 'VERCEL_NOT_ENABLED',
            error:
              'Web Analytics aún no está habilitado en el proyecto de Vercel. Actívalo en Vercel Dashboard → Proyecto → pestaña Analytics → Enable y realiza un nuevo despliegue.',
            details: err.message,
          },
          502
        );
      }

      return jsonResponse(
        {
          ok: false,
          code: 'VERCEL_API_ERROR',
          error: 'No se pudieron obtener las estadísticas desde la API oficial de Vercel.',
          details: err.message,
        },
        502
      );
    }

    return jsonResponse(
      {
        ok: false,
        code: 'VERCEL_API_ERROR',
        error: 'Error de red o tiempo de espera agotado al consultar Vercel Web Analytics.',
        details: err?.message,
      },
      502
    );
  }
}

export async function POST(request: Request): Promise<Response> {
  return handleAnalyticsRequest(request);
}

export async function GET(): Promise<Response> {
  return jsonResponse(
    {
      ok: false,
      code: 'INVALID_REQUEST',
      error: 'Método no permitido. Utiliza POST.',
    },
    405
  );
}
