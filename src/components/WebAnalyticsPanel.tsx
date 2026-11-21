import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  BookOpen,
  Calendar,
  Clock,
  Download,
  Eye,
  Globe,
  Info,
  Link2,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Users,
} from 'lucide-react';
import type {
  AnalyticsPeriod,
  WebAnalyticsErrorResponse,
  WebAnalyticsSuccessResponse,
} from '../types/analytics';
import { generateAnalyticsPdf } from '../utils/generateAnalyticsPdf';

interface WebAnalyticsPanelProps {
  sessionToken: string;
  dvcCode: string;
}

const PERIOD_OPTIONS: Array<{ id: AnalyticsPeriod; label: string }> = [
  { id: 'today', label: 'HOY' },
  { id: '7d', label: 'ÚLTIMOS 7 DÍAS' },
  { id: '30d', label: 'ÚLTIMOS 30 DÍAS' },
];

function formatDateEs(isoDate: string): string {
  const match = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return isoDate;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

export const WebAnalyticsPanel: React.FC<WebAnalyticsPanelProps> = ({
  sessionToken,
  dvcCode,
}) => {
  const [period, setPeriod] = useState<AnalyticsPeriod>('7d');
  const [data, setData] = useState<WebAnalyticsSuccessResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [errorInfo, setErrorInfo] = useState<Partial<WebAnalyticsErrorResponse> | null>(
    null
  );
  const [exportingPdf, setExportingPdf] = useState<boolean>(false);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const loadAnalytics = useCallback(
    async (targetPeriod: AnalyticsPeriod, isManualRefresh = false) => {
      if (isManualRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setErrorInfo(null);

      try {
        const response = await fetch('/api/analytics', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${sessionToken}`,
            'X-DVC-Code': dvcCode,
            Accept: 'application/json',
          },
          body: JSON.stringify({
            period: targetPeriod,
            refresh: isManualRefresh,
          }),
        });

        const contentType = response.headers.get('content-type') || '';
        if (!contentType.includes('application/json')) {
          throw new Error(
            'El endpoint /api/analytics no está disponible en este entorno local. Despliega en Vercel para consultar datos reales.'
          );
        }

        const json = await response.json();
        if (!response.ok || !json?.ok) {
          setErrorInfo({
            ok: false,
            error:
              json?.error ||
              `No se pudieron cargar las estadísticas (HTTP ${response.status}).`,
            code: json?.code,
            missingEnvVars: Array.isArray(json?.missingEnvVars)
              ? json.missingEnvVars
              : undefined,
            details: json?.details,
          });
          setData(null);
          return;
        }

        setData(json as WebAnalyticsSuccessResponse);
        setHoveredIdx(null);
      } catch (err: any) {
        setErrorInfo({
          ok: false,
          error:
            err?.message ||
            'Error de red al consultar las estadísticas de Vercel.',
        });
        setData(null);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [sessionToken, dvcCode]
  );

  useEffect(() => {
    loadAnalytics(period, false);
  }, [period, loadAnalytics]);

  const handleDownloadPdf = async () => {
    if (!data || exportingPdf) return;
    setExportingPdf(true);
    try {
      await generateAnalyticsPdf(data);
    } finally {
      setExportingPdf(false);
    }
  };

  const chartMax = useMemo(() => {
    if (!data || data.evolution.length === 0) return 10;
    return Math.max(
      1,
      ...data.evolution.flatMap((pt) => [pt.pageviews, pt.visitors])
    );
  }, [data]);

  const activePoint =
    hoveredIdx !== null && data?.evolution[hoveredIdx]
      ? data.evolution[hoveredIdx]
      : null;

  const lastUpdateTime = data
    ? new Date(data.fetchedAt).toLocaleTimeString('es-ES', {
        timeZone: data.timeZone || 'America/Havana',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })
    : null;

  const periodRangeDisplay = data
    ? data.startDate === data.endDate
      ? formatDateEs(data.startDate)
      : `${formatDateEs(data.startDate)} — ${formatDateEs(data.endDate)}`
    : null;

  return (
    <div className="space-y-6">
      {/* Encabezado del panel de estadísticas + Controles */}
      <div className="glass-panel-dark rounded-2xl p-5 sm:p-6 border border-[#E9E2D6]/15 flex flex-col gap-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <BarChart3 className="w-5 h-5 text-[#E3B87C]" />
              <h2 className="font-serif text-xl sm:text-2xl font-bold text-[#FFFBF2]">
                Estadísticas Web
              </h2>
              <span className="px-2.5 py-0.5 rounded bg-[#9B1B30]/25 border border-[#9B1B30]/40 text-[10px] font-semibold uppercase tracking-wider text-[#E3B87C]">
                dgloria.vercel.app
              </span>
            </div>
            <p className="text-xs text-[#E9E2D6]/70">
              Métricas oficiales de Vercel Web Analytics para páginas públicas (portada, carta digital y consulta). Rutas privadas excluidas.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => loadAnalytics(period, true)}
              disabled={loading || refreshing}
              className="px-3.5 py-2 rounded-lg border border-[#E9E2D6]/20 bg-[#1A1A1A] hover:bg-[#252525] disabled:opacity-50 text-xs font-medium text-[#E9E2D6] transition-colors flex items-center gap-1.5"
              title="Actualizar métricas"
            >
              <RefreshCw
                size={14}
                className={refreshing ? 'animate-spin text-[#E3B87C]' : ''}
              />
              <span>Actualizar</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={!data || loading || exportingPdf}
              className="px-4 py-2 rounded-lg bg-[#9B1B30] hover:bg-[#801426] disabled:opacity-45 text-xs font-semibold uppercase tracking-wider text-[#FFFBF2] transition-colors flex items-center gap-2 shadow-sm"
            >
              {exportingPdf ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <Download size={14} />
              )}
              <span>DESCARGAR INFORME PDF</span>
            </button>
          </div>
        </div>

        {/* Filtros de Período y Rango Analizado */}
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 pt-3 border-t border-[#E9E2D6]/10">
          <div className="inline-flex flex-wrap items-center gap-1.5 bg-[#121212] p-1 rounded-lg border border-[#E9E2D6]/15 self-start">
            {PERIOD_OPTIONS.map((opt) => {
              const active = period === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setPeriod(opt.id)}
                  className={`px-3.5 py-1.5 rounded-md text-xs font-semibold uppercase tracking-wider transition-colors ${
                    active
                      ? 'bg-[#9B1B30] text-[#FFFBF2] shadow-sm'
                      : 'text-[#E9E2D6]/70 hover:text-[#FFFBF2]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs text-[#E9E2D6]/75">
            {periodRangeDisplay && (
              <div className="flex items-center gap-1.5">
                <Calendar size={13} className="text-[#E3B87C]" />
                <span>
                  Período:{' '}
                  <strong className="text-[#FFFBF2] font-semibold">
                    {periodRangeDisplay}
                  </strong>
                </span>
              </div>
            )}
            {lastUpdateTime && (
              <div className="flex items-center gap-1.5">
                <Clock size={13} className="text-[#E3B87C]" />
                <span>
                  Última actualización:{' '}
                  <strong className="text-[#FFFBF2] font-semibold">
                    {lastUpdateTime}
                  </strong>
                </span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Estado de carga */}
      {loading && (
        <div className="glass-panel-dark rounded-2xl p-12 border border-[#E9E2D6]/15 flex flex-col items-center justify-center gap-3 text-center">
          <Loader2 className="w-8 h-8 text-[#E3B87C] animate-spin" />
          <p className="text-sm text-[#E9E2D6]/80">
            Consultando métricas reales en la API oficial de Vercel Web Analytics...
          </p>
        </div>
      )}

      {/* Estado de error / falta de configuración */}
      {!loading && errorInfo && (
        <div className="rounded-2xl p-6 border border-amber-500/35 bg-amber-950/25 space-y-3">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
            <div className="space-y-1.5">
              <h3 className="font-serif text-base font-bold text-[#FFFBF2]">
                {errorInfo.code === 'MISSING_VERCEL_CONFIG'
                  ? 'Configuración pendiente en el servidor'
                  : errorInfo.code === 'VERCEL_NOT_ENABLED'
                    ? 'Web Analytics desactivado en Vercel'
                    : 'No se pudieron obtener las estadísticas'}
              </h3>
              <p className="text-xs text-[#E9E2D6]/85 leading-relaxed">
                {errorInfo.error}
              </p>
              {errorInfo.missingEnvVars && errorInfo.missingEnvVars.length > 0 && (
                <div className="pt-2 space-y-1.5 text-xs text-amber-200/90">
                  <p className="font-semibold">
                    Variables de entorno requeridas en el proyecto de Vercel:
                  </p>
                  <ul className="list-disc list-inside font-mono text-[11px] space-y-0.5 text-amber-100">
                    {errorInfo.missingEnvVars.map((v) => (
                      <li key={v}>{v}</li>
                    ))}
                  </ul>
                  <p className="text-[11px] text-[#E9E2D6]/70 pt-1">
                    Configura también <code className="text-[#E3B87C]">VERCEL_TEAM_ID</code> si el proyecto pertenece a un equipo y verifica que Web Analytics esté activado en el panel de Vercel.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Dashboard principal cuando hay datos reales */}
      {!loading && !errorInfo && data && (
        <>
          {/* 4 Tarjetas KPI Principales */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="glass-panel-dark rounded-2xl p-5 border border-[#E9E2D6]/15 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#E3B87C]">
                  Visitantes
                </span>
                <Users size={16} className="text-[#E3B87C]" />
              </div>
              <p className="font-serif text-3xl font-bold text-[#FFFBF2]">
                {data.overview.visitors.toLocaleString('es-ES')}
              </p>
              <p className="text-[11px] text-[#E9E2D6]/65">
                Métrica anónima de Vercel para el período seleccionado.
              </p>
            </div>

            <div className="glass-panel-dark rounded-2xl p-5 border border-[#E9E2D6]/15 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#E3B87C]">
                  Visitas / Páginas Vistas
                </span>
                <Eye size={16} className="text-[#9B1B30]" />
              </div>
              <p className="font-serif text-3xl font-bold text-[#FFFBF2]">
                {data.overview.pageviews.toLocaleString('es-ES')}
              </p>
              <p className="text-[11px] text-[#E9E2D6]/65">
                Visualizaciones totales registradas de páginas públicas.
              </p>
            </div>

            <div className="glass-panel-dark rounded-2xl p-5 border border-[#9B1B30]/40 bg-[#9B1B30]/10 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#E3B87C]">
                  Visitantes del Menú
                </span>
                <BookOpen size={16} className="text-[#E3B87C]" />
              </div>
              <p className="font-serif text-3xl font-bold text-[#FFFBF2]">
                {data.menu.visitors.toLocaleString('es-ES')}
              </p>
              <p className="text-[11px] text-[#E9E2D6]/70">
                Visitantes que accedieron a la carta pública <code className="text-[#E3B87C]">/menu</code>.
              </p>
            </div>

            <div className="glass-panel-dark rounded-2xl p-5 border border-[#9B1B30]/40 bg-[#9B1B30]/10 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#E3B87C]">
                  Visitas al Menú
                </span>
                <Activity size={16} className="text-[#9B1B30]" />
              </div>
              <p className="font-serif text-3xl font-bold text-[#FFFBF2]">
                {data.menu.pageviews.toLocaleString('es-ES')}
              </p>
              <p className="text-[11px] text-[#E9E2D6]/70">
                Visualizaciones totales de la carta en <code className="text-[#E3B87C]">/menu</code>.
              </p>
            </div>
          </div>

          {/* Nota explicativa de privacidad y métrica diaria */}
          <div className="rounded-xl px-4 py-3 bg-[#1A1A1A] border border-[#E3B87C]/25 flex items-start gap-3 text-xs text-[#E9E2D6]/80">
            <Info size={16} className="text-[#E3B87C] shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              <strong className="text-[#FFFBF2]">Privacidad y criterio de medición:</strong>{' '}
              El identificador anónimo de visitante de Vercel se renueva diariamente, por lo que los datos no representan personas identificadas ni permiten seguir individualmente a una misma persona entre distintos días. «Visitantes» contabiliza identificadores diarios únicos; «Visitas / Páginas vistas» contabiliza todas las visualizaciones de página.
            </p>
          </div>

          {/* A. Evolución de Visitas */}
          <div className="glass-panel-dark rounded-2xl p-5 sm:p-6 border border-[#E9E2D6]/15 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div>
                <h3 className="font-serif text-lg font-bold text-[#FFFBF2]">
                  Evolución de Visitas
                </h3>
                <p className="text-xs text-[#E9E2D6]/65">
                  {data.granularity === 'hour'
                    ? 'Desglose por intervalo horario disponible en Vercel Web Analytics para hoy.'
                    : data.period === 'today'
                      ? 'Total diario registrado por la API de Vercel para la fecha actual.'
                      : `Agrupación diaria de visitantes y páginas vistas (${data.periodLabel}).`}
                </p>
              </div>
              <div className="flex items-center gap-4 text-xs">
                <span className="inline-flex items-center gap-1.5 text-[#E9E2D6]/85">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[#9B1B30]" />
                  Páginas vistas
                </span>
                <span className="inline-flex items-center gap-1.5 text-[#E9E2D6]/85">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[#E3B87C]" />
                  Visitantes
                </span>
              </div>
            </div>

            {data.evolution.length === 0 ? (
              <div className="py-10 text-center text-xs text-[#8A8380] border border-dashed border-[#E9E2D6]/15 rounded-xl">
                Aún no hay registros de visitas en el período seleccionado.
              </div>
            ) : (
              <div className="space-y-3">
                {/* Tooltip superior informativo cuando hay barra seleccionada */}
                <div className="h-7 flex items-center justify-between text-xs px-3 rounded-lg bg-[#121212] border border-[#E9E2D6]/10">
                  {activePoint ? (
                    <>
                      <span className="font-semibold text-[#FFFBF2]">
                        {activePoint.label}
                      </span>
                      <div className="flex items-center gap-4">
                        <span className="text-[#E9E2D6]">
                          Páginas vistas:{' '}
                          <strong className="text-[#FFFBF2]">
                            {activePoint.pageviews.toLocaleString('es-ES')}
                          </strong>
                        </span>
                        <span className="text-[#E3B87C]">
                          Visitantes:{' '}
                          <strong>
                            {activePoint.visitors.toLocaleString('es-ES')}
                          </strong>
                        </span>
                      </div>
                    </>
                  ) : (
                    <span className="text-[#8A8380]">
                      Pasa el cursor o toca una columna para ver el detalle exacto.
                    </span>
                  )}
                </div>

                <div className="w-full overflow-x-auto">
                  <svg
                    viewBox="0 0 760 230"
                    className="w-full min-w-[500px] h-56 select-none"
                    role="img"
                    aria-label="Gráfico de evolución de visitas y visitantes"
                  >
                    {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
                      const yPos = 190 - ratio * 165;
                      const tickValue = Math.round(chartMax * ratio);
                      return (
                        <g key={ratio}>
                          <line
                            x1={44}
                            y1={yPos}
                            x2={746}
                            y2={yPos}
                            stroke="rgba(233, 226, 214, 0.1)"
                            strokeDasharray={ratio === 0 ? undefined : '3 3'}
                          />
                          <text
                            x={38}
                            y={yPos + 4}
                            textAnchor="end"
                            fill="rgba(233, 226, 214, 0.55)"
                            fontSize="10"
                          >
                            {tickValue}
                          </text>
                        </g>
                      );
                    })}

                    {data.evolution.map((pt, idx) => {
                      const count = data.evolution.length;
                      const plotW = 702;
                      const slotW = plotW / count;
                      const barW = Math.min(18, Math.max(4, (slotW * 0.68) / 2));
                      const centerX = 44 + idx * slotW + slotW / 2;

                      const pvHeight = (pt.pageviews / chartMax) * 165;
                      const visHeight = (pt.visitors / chartMax) * 165;
                      const isHovered = hoveredIdx === idx;
                      const labelStep =
                        count > 16 ? Math.ceil(count / 10) : count > 10 ? 2 : 1;

                      return (
                        <g
                          key={pt.key}
                          onMouseEnter={() => setHoveredIdx(idx)}
                          onMouseLeave={() => setHoveredIdx(null)}
                          onClick={() => setHoveredIdx(idx)}
                          className="cursor-pointer"
                        >
                          {isHovered && (
                            <rect
                              x={44 + idx * slotW}
                              y={20}
                              width={slotW}
                              height={170}
                              fill="rgba(227, 184, 124, 0.08)"
                              rx={4}
                            />
                          )}
                          <rect
                            x={centerX - barW - 1}
                            y={190 - pvHeight}
                            width={barW}
                            height={Math.max(pvHeight, pt.pageviews > 0 ? 2 : 0)}
                            fill="#9B1B30"
                            rx={2}
                          />
                          <rect
                            x={centerX + 1}
                            y={190 - visHeight}
                            width={barW}
                            height={Math.max(visHeight, pt.visitors > 0 ? 2 : 0)}
                            fill="#E3B87C"
                            rx={2}
                          />
                          {(idx % labelStep === 0 || idx === count - 1) && (
                            <text
                              x={centerX}
                              y={210}
                              textAnchor="middle"
                              fill={
                                isHovered
                                  ? '#FFFBF2'
                                  : 'rgba(233, 226, 214, 0.65)'
                              }
                              fontSize="10"
                              fontWeight={isHovered ? '600' : '400'}
                            >
                              {pt.label}
                            </text>
                          )}
                        </g>
                      );
                    })}
                  </svg>
                </div>
              </div>
            )}
          </div>

          {/* Grid de 3 bloques detallados: Países, Páginas Más Visitadas y Procedencia del Tráfico */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* B. Procedencia por Países */}
            <div className="glass-panel-dark rounded-2xl p-5 border border-[#E9E2D6]/15 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Globe size={16} className="text-[#E3B87C]" />
                  <h3 className="font-serif text-base font-bold text-[#FFFBF2]">
                    Procedencia por Países
                  </h3>
                </div>
                <span className="text-[11px] text-[#8A8380]">Visitantes (%)</span>
              </div>

              {data.countries.length === 0 ? (
                <p className="text-xs text-[#8A8380] py-6 text-center">
                  Sin datos geográficos disponibles en este período.
                </p>
              ) : (
                <div className="space-y-3">
                  {data.countries.slice(0, 10).map((c) => (
                    <div key={c.countryCode} className="space-y-1">
                      <div className="flex items-center justify-between text-xs gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="px-1.5 py-0.5 rounded bg-[#121212] border border-[#E9E2D6]/15 font-mono text-[10px] text-[#E3B87C] shrink-0">
                            {c.countryCode}
                          </span>
                          <span className="text-[#FFFBF2] truncate">
                            {c.countryName}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0 tabular-nums">
                          <span className="font-semibold text-[#FFFBF2]">
                            {c.visitors.toLocaleString('es-ES')}
                          </span>
                          <span className="text-[11px] text-[#E3B87C] w-12 text-right">
                            {c.percentage.toFixed(1)}%
                          </span>
                        </div>
                      </div>
                      <div className="h-1.5 rounded-full bg-[#121212] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-[#9B1B30] to-[#E3B87C]"
                          style={{
                            width: `${Math.min(100, Math.max(2, c.percentage))}%`,
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* C. Páginas Más Visitadas */}
            <div className="glass-panel-dark rounded-2xl p-5 border border-[#E9E2D6]/15 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <ShieldCheck size={16} className="text-[#E3B87C]" />
                  <h3 className="font-serif text-base font-bold text-[#FFFBF2]">
                    Páginas Más Visitadas
                  </h3>
                </div>
                <span className="text-[11px] text-[#8A8380]">Vistas / Visit.</span>
              </div>

              {data.pages.length === 0 ? (
                <p className="text-xs text-[#8A8380] py-6 text-center">
                  Sin rutas públicas registradas en este período.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {data.pages.slice(0, 10).map((page) => {
                    const isHighlight = page.isHome || page.isMenu;
                    return (
                      <div
                        key={page.path}
                        className={`p-3 rounded-xl border flex items-center justify-between gap-3 ${
                          isHighlight
                            ? 'bg-[#9B1B30]/15 border-[#9B1B30]/45'
                            : 'bg-[#121212]/70 border-[#E9E2D6]/10'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-semibold text-[#FFFBF2] truncate">
                              {page.label}
                            </span>
                            {isHighlight && (
                              <span className="px-1.5 py-0.5 rounded bg-[#E3B87C]/20 text-[#E3B87C] text-[9px] font-bold uppercase tracking-wider shrink-0">
                                Destacada
                              </span>
                            )}
                          </div>
                          <span className="block text-[11px] font-mono text-[#8A8380] truncate">
                            {page.path}
                          </span>
                        </div>
                        <div className="text-right shrink-0 tabular-nums">
                          <span className="block text-xs font-bold text-[#FFFBF2]">
                            {page.pageviews.toLocaleString('es-ES')} vistas
                          </span>
                          <span className="block text-[11px] text-[#E3B87C]">
                            {page.visitors.toLocaleString('es-ES')} visitantes
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* D. Procedencia del Tráfico (Referrers) */}
            <div className="glass-panel-dark rounded-2xl p-5 border border-[#E9E2D6]/15 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Link2 size={16} className="text-[#E3B87C]" />
                  <h3 className="font-serif text-base font-bold text-[#FFFBF2]">
                    Procedencia del Tráfico
                  </h3>
                </div>
                <span className="text-[11px] text-[#8A8380]">Referencias</span>
              </div>

              {data.referrers.length === 0 ? (
                <div className="py-6 px-3 text-center rounded-xl bg-[#121212]/70 border border-[#E9E2D6]/10 space-y-1">
                  <p className="text-xs text-[#E9E2D6]/80">
                    Sin dominios de referencia externos en este período.
                  </p>
                  <p className="text-[11px] text-[#8A8380]">
                    Los accesos directos o enlaces sin cabecera Referer no muestran dominio externo.
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {data.referrers.slice(0, 10).map((ref) => (
                    <div
                      key={ref.hostname}
                      className="p-3 rounded-xl bg-[#121212]/70 border border-[#E9E2D6]/10 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <span className="block text-xs font-medium text-[#FFFBF2] truncate">
                          {ref.label}
                        </span>
                        {!ref.isDirect && (
                          <span className="block text-[11px] font-mono text-[#8A8380] truncate">
                            {ref.hostname}
                          </span>
                        )}
                      </div>
                      <div className="text-right shrink-0 tabular-nums">
                        <span className="block text-xs font-bold text-[#FFFBF2]">
                          {ref.visitors.toLocaleString('es-ES')} visit.
                        </span>
                        <span className="block text-[11px] text-[#E9E2D6]/65">
                          {ref.pageviews.toLocaleString('es-ES')} vistas
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
};
