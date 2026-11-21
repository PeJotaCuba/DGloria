export type AnalyticsPeriod = 'today' | '7d' | '30d';

export interface AnalyticsOverviewMetrics {
  visitors: number;
  pageviews: number;
}

export interface AnalyticsEvolutionPoint {
  key: string;
  label: string;
  visitors: number;
  pageviews: number;
}

export interface AnalyticsCountryItem {
  countryCode: string;
  countryName: string;
  visitors: number;
  pageviews: number;
  percentage: number;
}

export interface AnalyticsPageItem {
  path: string;
  label: string;
  visitors: number;
  pageviews: number;
  isHome: boolean;
  isMenu: boolean;
}

export interface AnalyticsReferrerItem {
  hostname: string;
  label: string;
  visitors: number;
  pageviews: number;
  percentage: number;
  isDirect: boolean;
}

export interface WebAnalyticsSuccessResponse {
  ok: true;
  period: AnalyticsPeriod;
  periodLabel: string;
  domain: string;
  timeZone: string;
  since: string;
  until: string;
  startDate: string;
  endDate: string;
  fetchedAt: number;
  cached: boolean;
  granularity: 'hour' | 'day';
  overview: AnalyticsOverviewMetrics;
  menu: AnalyticsOverviewMetrics;
  evolution: AnalyticsEvolutionPoint[];
  countries: AnalyticsCountryItem[];
  pages: AnalyticsPageItem[];
  referrers: AnalyticsReferrerItem[];
}

export interface WebAnalyticsErrorResponse {
  ok: false;
  code:
    | 'UNAUTHORIZED'
    | 'FORBIDDEN'
    | 'RATE_LIMITED'
    | 'INVALID_REQUEST'
    | 'MISSING_VERCEL_CONFIG'
    | 'VERCEL_AUTH_ERROR'
    | 'VERCEL_NOT_ENABLED'
    | 'VERCEL_API_ERROR';
  error: string;
  missingEnvVars?: string[];
  details?: string;
}

export type WebAnalyticsApiResponse =
  | WebAnalyticsSuccessResponse
  | WebAnalyticsErrorResponse;
