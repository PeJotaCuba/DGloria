import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Search,
} from 'lucide-react';
import type {
  PaymentRequestRecord,
  RestaurantOrderRecord,
  RestaurantPaymentRecord,
  ShopProductRecord,
  ShopSaleRecord,
  ShopShiftRecord,
} from '../../lib/convexControlRefs';
import {
  computeActiveOrdersSummary,
  computeRestaurantPaymentsBreakdown,
  computeShopSalesBreakdown,
  formatCup,
  formatQty,
  formatTimeHavana,
  getShopProductUnitPriceCup,
  normalizeTextKey,
  parseFlexibleDateStr,
  resolveItemClassification,
  safeNumber,
  StationResolverContext,
  translateOrderStatus,
} from '../../utils/controlMetrics';

export type LiveScopeMode = 'overview' | 'bar' | 'tienda';

interface ControlLiveOverviewProps {
  scope: LiveScopeMode;
  onNavigateScope: (next: LiveScopeMode | 'history_bar' | 'history_tienda') => void;
  // Bar-Terraza live data
  barShiftStatus: any;
  barOrders: RestaurantOrderRecord[] | undefined;
  barPayments: RestaurantPaymentRecord[] | undefined;
  barPaymentRequests: PaymentRequestRecord[] | undefined;
  stationResolver: StationResolverContext;
  // Tienda live data
  shopShiftStatus: any;
  activeShopShift: ShopShiftRecord | null | undefined;
  todayShopSales: ShopSaleRecord[] | undefined;
  todayShopDateStr: string;
  shopProducts: ShopProductRecord[] | undefined;
  usdToCupRate: number;
}

export const ControlLiveOverview: React.FC<ControlLiveOverviewProps> = ({
  scope,
  onNavigateScope,
  barShiftStatus,
  barOrders,
  barPayments,
  barPaymentRequests,
  stationResolver,
  shopShiftStatus,
  activeShopShift,
  todayShopSales,
  todayShopDateStr,
  shopProducts,
  usdToCupRate,
}) => {
  const [barStationFilter, setBarStationFilter] = useState<'ALL' | 'BAR' | 'COCINA'>('ALL');
  const [barOrderFilter, setBarOrderFilter] = useState<'ACTIVE' | 'ALL' | 'PAID'>('ACTIVE');
  const [barSearch, setBarSearch] = useState('');
  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null);
  const [expandedSaleId, setExpandedSaleId] = useState<string | null>(null);
  const [shopProductSearch, setShopProductSearch] = useState('');
  const [stockFilter, setStockFilter] = useState<'LOW' | 'OUT' | 'ALL'>('LOW');

  const safeOrders = barOrders || [];
  const safePayments = barPayments || [];
  const safeRequests = barPaymentRequests || [];
  const safeSales = todayShopSales || [];
  const safeProducts = shopProducts || [];

  const barBreakdown = useMemo(
    () => computeRestaurantPaymentsBreakdown(safePayments, safeOrders, stationResolver),
    [safePayments, safeOrders, stationResolver]
  );

  const activeOrdersSummary = useMemo(
    () => computeActiveOrdersSummary(safeOrders, stationResolver),
    [safeOrders, stationResolver]
  );

  const shopBreakdown = useMemo(
    () => computeShopSalesBreakdown(safeSales),
    [safeSales]
  );

  const combinedTodayRevenue =
    barBreakdown.totalCollectedCup + shopBreakdown.totalSalesCup;
  const combinedCashCup = barBreakdown.cashCup + shopBreakdown.cashCup;
  const combinedTransferCup =
    barBreakdown.transferCup + shopBreakdown.transferCup;

  const barShareBase =
    barBreakdown.barCollectedCup + barBreakdown.kitchenCollectedCup;
  const barPercent =
    barShareBase > 0
      ? Math.round((barBreakdown.barCollectedCup / barShareBase) * 100)
      : 0;
  const kitchenPercent = barShareBase > 0 ? 100 - barPercent : 0;

  const mergedBarSoldProducts = useMemo(() => {
    if (barStationFilter === 'BAR') return barBreakdown.barProducts;
    if (barStationFilter === 'COCINA') return barBreakdown.kitchenProducts;
    return [...barBreakdown.barProducts, ...barBreakdown.kitchenProducts].sort(
      (a, b) => b.totalCup - a.totalCup || b.quantity - a.quantity
    );
  }, [barBreakdown, barStationFilter]);

  const filteredOrders = useMemo(() => {
    const q = barSearch.trim().toLowerCase();
    return safeOrders
      .filter((order) => {
        const st = normalizeTextKey(order.status);
        if (barOrderFilter === 'ACTIVE' && (st === 'PAGADO' || st === 'CANCELADO')) {
          return false;
        }
        if (barOrderFilter === 'PAID' && st !== 'PAGADO') {
          return false;
        }
        if (!q) return true;
        const matchOrder =
          String(order.orderNumber).includes(q) ||
          (order.tableName || '').toLowerCase().includes(q) ||
          (order.waiterName || '').toLowerCase().includes(q) ||
          (order.items || []).some((i) =>
            (i.itemName || '').toLowerCase().includes(q)
          );
        return matchOrder;
      })
      .sort((a, b) => b.createdAt - a.createdAt);
  }, [safeOrders, barOrderFilter, barSearch]);

  const inventoryStats = useMemo(() => {
    let activeCount = 0;
    let outOfStockCount = 0;
    let lowStockCount = 0;
    let totalInventoryValueCup = 0;

    for (const p of safeProducts) {
      if (!p.active) continue;
      activeCount++;
      const stock = safeNumber(p.currentStock);
      const min = safeNumber(p.minStockThreshold);
      if (stock <= 0) outOfStockCount++;
      else if (stock <= min) lowStockCount++;
      totalInventoryValueCup += stock * getShopProductUnitPriceCup(p, usdToCupRate);
    }

    return { activeCount, outOfStockCount, lowStockCount, totalInventoryValueCup };
  }, [safeProducts, usdToCupRate]);

  const filteredInventoryProducts = useMemo(() => {
    const q = shopProductSearch.trim().toLowerCase();
    return safeProducts
      .filter((p) => {
        if (!p.active) return false;
        const stock = safeNumber(p.currentStock);
        const min = safeNumber(p.minStockThreshold);
        if (stockFilter === 'OUT' && stock > 0) return false;
        if (stockFilter === 'LOW' && stock > min) return false;
        if (!q) return true;
        return (
          (p.name || '').toLowerCase().includes(q) ||
          (p.code || '').toLowerCase().includes(q) ||
          (p.category || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => safeNumber(a.currentStock) - safeNumber(b.currentStock));
  }, [safeProducts, shopProductSearch, stockFilter]);

  const barShiftOpen = Boolean(barShiftStatus?.isActive && barShiftStatus?.activeShift);
  const shopShiftOpen = Boolean(
    shopShiftStatus?.isShiftActive || activeShopShift?.isActive
  );
  const activeBarDateDisplay = parseFlexibleDateStr(
    barShiftStatus?.activeShift?.shiftDateStr ||
      barShiftStatus?.operationalDateStr ||
      todayShopDateStr
  ).display;
  const todayShopDateDisplay = parseFlexibleDateStr(todayShopDateStr).display;

  const isLoadingBar =
    barShiftStatus === undefined ||
    barOrders === undefined ||
    barPayments === undefined;
  const isLoadingShop =
    shopShiftStatus === undefined || todayShopSales === undefined;

  const showBarColumn = scope === 'overview' || scope === 'bar';
  const showTiendaColumn = scope === 'overview' || scope === 'tienda';

  return (
    <div className="space-y-6">
      {/* ======================================================
          1. PANEL EJECUTIVO DE INGRESOS DEL DÍA (EN TIEMPO REAL)
      ====================================================== */}
      <section className="rounded-xl border border-[#E9E2D6]/15 bg-[#181818] overflow-hidden">
        <div className="p-5 sm:p-6 lg:p-7 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Bloque Principal: Ingreso Total Consolidado del Día */}
          <div className="lg:col-span-5 space-y-2">
            <p className="text-xs font-medium text-[#E3B87C]">
              Ingresos totales en vivo · {todayShopDateDisplay}
            </p>
            {isLoadingBar && isLoadingShop ? (
              <div className="h-12 w-56 rounded-lg bg-[#252525] animate-pulse" />
            ) : (
              <p className="font-serif text-4xl sm:text-5xl font-bold text-[#FFFBF2] tabular-nums tracking-tight leading-none">
                {formatCup(combinedTodayRevenue)}
              </p>
            )}
            <div className="pt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#E9E2D6]/75 tabular-nums">
              <span>
                Efectivo:{' '}
                <strong className="text-[#FFFBF2] font-semibold">
                  {formatCup(combinedCashCup)}
                </strong>
              </span>
              <span aria-hidden="true" className="text-[#E9E2D6]/30">·</span>
              <span>
                Transferencia:{' '}
                <strong className="text-[#FFFBF2] font-semibold">
                  {formatCup(combinedTransferCup)}
                </strong>
              </span>
              {usdToCupRate > 0 && (
                <>
                  <span aria-hidden="true" className="text-[#E9E2D6]/30">·</span>
                  <span>
                    Tasa USD:{' '}
                    <strong className="text-[#E3B87C] font-semibold">
                      {formatCup(usdToCupRate)}
                    </strong>
                  </span>
                </>
              )}
            </div>
          </div>

          {/* Desglose Principal: Bar-Terraza vs Tienda */}
          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4 lg:border-l lg:border-[#E9E2D6]/12 lg:pl-6">
            {/* Bar-Terraza Resumen */}
            <div className="space-y-2">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-xs font-semibold text-[#FFFBF2]">
                  Bar-Terraza (Jornada actual)
                </span>
                <span
                  className={`text-[11px] font-medium ${
                    barShiftOpen ? 'text-emerald-400' : 'text-[#8A8380]'
                  }`}
                >
                  {barShiftOpen ? 'Jornada abierta' : 'Jornada cerrada'}
                </span>
              </div>
              <p className="font-serif text-2xl sm:text-3xl font-bold text-[#FFFBF2] tabular-nums">
                {formatCup(barBreakdown.totalCollectedCup)}
              </p>
              <div className="text-xs text-[#E9E2D6]/75 space-y-1 tabular-nums">
                <div className="flex items-center justify-between gap-2">
                  <span>Cocina cobrado</span>
                  <strong className="text-[#FFFBF2] font-medium">
                    {formatCup(barBreakdown.kitchenCollectedCup)}
                  </strong>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span>Barra / Bar cobrado</span>
                  <strong className="text-[#E3B87C] font-medium">
                    {formatCup(barBreakdown.barCollectedCup)}
                  </strong>
                </div>
                <div className="flex items-center justify-between gap-2 text-[#E9E2D6]/60">
                  <span>En curso sin cobrar ({activeOrdersSummary.activeCount})</span>
                  <span>{formatCup(activeOrdersSummary.activeUnpaidCup)}</span>
                </div>
              </div>
            </div>

            {/* Tienda Resumen */}
            <div className="space-y-2 sm:border-l sm:border-[#E9E2D6]/10 sm:pl-4">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-xs font-semibold text-[#FFFBF2]">
                  Tienda POS (Hoy)
                </span>
                <span
                  className={`text-[11px] font-medium ${
                    shopShiftOpen ? 'text-emerald-400' : 'text-[#8A8380]'
                  }`}
                >
                  {shopShiftOpen ? 'Turno activo' : 'Turno cerrado'}
                </span>
              </div>
              <p className="font-serif text-2xl sm:text-3xl font-bold text-[#FFFBF2] tabular-nums">
                {formatCup(shopBreakdown.totalSalesCup)}
              </p>
              <div className="text-xs text-[#E9E2D6]/75 space-y-1 tabular-nums">
                <div className="flex items-center justify-between gap-2">
                  <span>Operaciones / Unidades</span>
                  <strong className="text-[#FFFBF2] font-medium">
                    {shopBreakdown.operationsCount} · {formatQty(shopBreakdown.totalUnitsSold)} u.
                  </strong>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span>Efectivo / Transf.</span>
                  <strong className="text-[#FFFBF2] font-medium">
                    {formatCup(shopBreakdown.cashCup)} / {formatCup(shopBreakdown.transferCup)}
                  </strong>
                </div>
                <div className="flex items-center justify-between gap-2 text-[#E9E2D6]/60">
                  <span>Stock bajo / Agotados</span>
                  <span
                    className={
                      inventoryStats.outOfStockCount > 0 ? 'text-amber-400' : ''
                    }
                  >
                    {inventoryStats.lowStockCount} bajo · {inventoryStats.outOfStockCount} sin stock
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ======================================================
          2. ÁREA OPERATIVA EN VIVO: BAR-TERRAZA & TIENDA
      ====================================================== */}
      <div
        className={
          scope === 'overview'
            ? 'grid grid-cols-1 xl:grid-cols-2 gap-6 items-start'
            : 'space-y-6'
        }
      >
        {/* ================= BAR-TERRAZA EN TIEMPO REAL ================= */}
        {showBarColumn && (
          <section className="rounded-xl border border-[#E9E2D6]/15 bg-[#181818] divide-y divide-[#E9E2D6]/10">
            {/* Header Bar-Terraza */}
            <div className="p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="min-w-0">
                <h3 className="font-serif text-lg font-bold text-[#FFFBF2]">
                  Bar-Terraza en tiempo real
                </h3>
                <p className="text-xs text-[#E9E2D6]/65 mt-0.5">
                  Jornada {activeBarDateDisplay} · {barShiftStatus?.displayStatus || (barShiftOpen ? 'Activa' : 'Cerrada')}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {scope === 'overview' && (
                  <button
                    type="button"
                    onClick={() => onNavigateScope('bar')}
                    className="px-3 py-1.5 rounded-lg border border-[#E9E2D6]/20 hover:bg-[#242424] text-xs font-medium text-[#FFFBF2] transition-colors whitespace-nowrap shrink-0"
                  >
                    Ampliar Bar
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onNavigateScope('history_bar')}
                  className="px-3 py-1.5 rounded-lg bg-[#9B1B30]/20 hover:bg-[#9B1B30]/35 border border-[#9B1B30]/40 text-xs font-medium text-[#E3B87C] transition-colors whitespace-nowrap shrink-0"
                >
                  Ver histórico
                </button>
              </div>
            </div>

            {/* Desglose Barra vs Cocina + Barra proporcional */}
            <div className="p-5 space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 tabular-nums">
                <div>
                  <p className="text-[11px] text-[#8A8380]">Cobrado Cocina</p>
                  <p className="text-lg font-bold text-[#FFFBF2] mt-0.5">
                    {formatCup(barBreakdown.kitchenCollectedCup)}
                  </p>
                  <p className="text-[11px] text-[#E9E2D6]/60">
                    {kitchenPercent}% del cobro
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-[#8A8380]">Cobrado Barra</p>
                  <p className="text-lg font-bold text-[#E3B87C] mt-0.5">
                    {formatCup(barBreakdown.barCollectedCup)}
                  </p>
                  <p className="text-[11px] text-[#E9E2D6]/60">
                    {barPercent}% del cobro
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-[#8A8380]">Comandas activas</p>
                  <p className="text-lg font-bold text-[#FFFBF2] mt-0.5">
                    {activeOrdersSummary.activeCount}
                  </p>
                  <p className="text-[11px] text-[#E9E2D6]/60">
                    {formatCup(activeOrdersSummary.activeUnpaidCup)} por cobrar
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-[#8A8380]">Cobros confirmados</p>
                  <p className="text-lg font-bold text-emerald-400 mt-0.5">
                    {barBreakdown.paymentsCount}
                  </p>
                  <p className="text-[11px] text-[#E9E2D6]/60">
                    {safeRequests.length} solicitudes en caja
                  </p>
                </div>
              </div>

              {/* Barra proporcional Cocina vs Barra */}
              <div className="space-y-1.5">
                <div className="h-2 rounded-full bg-[#121212] overflow-hidden flex">
                  {barShareBase > 0 ? (
                    <>
                      <div
                        className="h-full bg-[#9B1B30]"
                        style={{ width: `${kitchenPercent}%` }}
                      />
                      <div
                        className="h-full bg-[#E3B87C]"
                        style={{ width: `${barPercent}%` }}
                      />
                    </>
                  ) : (
                    <div className="h-full w-full bg-[#262626]" />
                  )}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#E9E2D6]/65 tabular-nums">
                  <span>
                    Cocina: {formatCup(barBreakdown.kitchenCollectedCup)} · En curso:{' '}
                    {formatCup(activeOrdersSummary.activeKitchenCup)}
                  </span>
                  <span>
                    Barra: {formatCup(barBreakdown.barCollectedCup)}
                    {barBreakdown.cantinaCollectedCup > 0
                      ? ` (Cantina: ${formatCup(barBreakdown.cantinaCollectedCup)})`
                      : ''}{' '}
                    · En curso: {formatCup(activeOrdersSummary.activeBarCup)}
                  </span>
                </div>
                {(barBreakdown.directBarCup > 0 || barBreakdown.directKitchenCup > 0) && (
                  <p className="text-[11px] text-[#E3B87C]/80 tabular-nums">
                    Ventas directas en caja incluidas: Barra {formatCup(barBreakdown.directBarCup)} · Cocina{' '}
                    {formatCup(barBreakdown.directKitchenCup)}
                  </p>
                )}
              </div>
            </div>

            {/* Productos Cobrados hoy divididos en Barra y Cocina */}
            <div className="p-5 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <h4 className="text-sm font-semibold text-[#FFFBF2]">
                  Productos cobrados hoy ({mergedBarSoldProducts.length})
                </h4>
                <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#121212] border border-[#E9E2D6]/12 self-start">
                  {(
                    [
                      { id: 'ALL', label: 'Todos' },
                      { id: 'COCINA', label: `Cocina (${barBreakdown.kitchenProducts.length})` },
                      { id: 'BAR', label: `Barra (${barBreakdown.barProducts.length})` },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setBarStationFilter(tab.id)}
                      className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                        barStationFilter === tab.id
                          ? 'bg-[#9B1B30] text-[#FFFBF2]'
                          : 'text-[#E9E2D6]/70 hover:text-[#FFFBF2]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              {isLoadingBar ? (
                <div className="space-y-2">
                  {[0, 1, 2].map((i) => (
                    <div key={i} className="h-9 rounded bg-[#242424] animate-pulse" />
                  ))}
                </div>
              ) : mergedBarSoldProducts.length === 0 ? (
                <p className="text-xs text-[#8A8380] py-4">
                  Todavía no hay productos cobrados en esta estación durante la jornada actual.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[#E9E2D6]/12 text-[11px] text-[#8A8380]">
                        <th className="py-2 pr-3 font-medium">Producto</th>
                        <th className="py-2 px-2 font-medium">Área</th>
                        <th className="py-2 px-2 text-right font-medium">Cant.</th>
                        <th className="py-2 pl-2 text-right font-medium">Ingreso</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E9E2D6]/8 text-xs">
                      {mergedBarSoldProducts
                        .slice(0, scope === 'overview' ? 10 : 50)
                        .map((item) => (
                          <tr key={item.key} className="hover:bg-[#222222]/60">
                            <td className="py-2.5 pr-3 text-[#FFFBF2] font-medium">
                              {item.name}
                              {item.isCantina && (
                                <span className="ml-2 text-[11px] font-normal text-[#E3B87C]">
                                  · Cantina
                                </span>
                              )}
                            </td>
                            <td className="py-2.5 px-2 text-[#E9E2D6]/75 whitespace-nowrap">
                              {item.station === 'BAR' ? 'Barra' : 'Cocina'}
                            </td>
                            <td className="py-2.5 px-2 text-right text-[#E9E2D6] tabular-nums">
                              {formatQty(item.quantity)}
                            </td>
                            <td className="py-2.5 pl-2 text-right font-semibold text-[#FFFBF2] tabular-nums whitespace-nowrap">
                              {formatCup(item.totalCup)}
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Órdenes / Comandas en Tiempo Real */}
            <div className="p-5 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <h4 className="text-sm font-semibold text-[#FFFBF2]">
                  Comandas de la jornada ({filteredOrders.length})
                </h4>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#121212] border border-[#E9E2D6]/12">
                    {(
                      [
                        { id: 'ACTIVE', label: 'Activas' },
                        { id: 'PAID', label: 'Pagadas' },
                        { id: 'ALL', label: 'Todas' },
                      ] as const
                    ).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setBarOrderFilter(f.id)}
                        className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                          barOrderFilter === f.id
                            ? 'bg-[#9B1B30] text-[#FFFBF2]'
                            : 'text-[#E9E2D6]/70 hover:text-[#FFFBF2]'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {scope === 'bar' && (
                <div className="relative">
                  <Search
                    size={14}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-[#8A8380]"
                  />
                  <input
                    type="text"
                    value={barSearch}
                    onChange={(e) => setBarSearch(e.target.value)}
                    placeholder="Buscar por mesa, número de orden, dependiente o plato..."
                    className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#121212] border border-[#E9E2D6]/15 text-xs text-[#FFFBF2] placeholder-[#8A8380] focus:outline-none focus:border-[#E3B87C]"
                  />
                </div>
              )}

              {isLoadingBar ? (
                <div className="space-y-2">
                  {[0, 1].map((i) => (
                    <div key={i} className="h-12 rounded bg-[#242424] animate-pulse" />
                  ))}
                </div>
              ) : filteredOrders.length === 0 ? (
                <p className="text-xs text-[#8A8380] py-4">
                  No hay comandas en esta vista para la jornada actual.
                </p>
              ) : (
                <div className="divide-y divide-[#E9E2D6]/10">
                  {filteredOrders
                    .slice(0, scope === 'overview' ? 8 : 60)
                    .map((order) => {
                      const statusMeta = translateOrderStatus(order.status);
                      const isExpanded = expandedOrderId === order.id;
                      const toneClass =
                        statusMeta.tone === 'emerald'
                          ? 'text-emerald-400'
                          : statusMeta.tone === 'amber'
                            ? 'text-amber-400'
                            : statusMeta.tone === 'rose'
                              ? 'text-rose-400'
                              : 'text-[#E9E2D6]/80';

                      return (
                        <div key={order.id} className="py-3">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedOrderId(isExpanded ? null : order.id)
                            }
                            className="w-full text-left flex items-center justify-between gap-3 hover:opacity-90 transition-opacity"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              {isExpanded ? (
                                <ChevronDown size={14} className="text-[#E3B87C] shrink-0" />
                              ) : (
                                <ChevronRight size={14} className="text-[#8A8380] shrink-0" />
                              )}
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                                  <span className="font-semibold text-[#FFFBF2] tabular-nums">
                                    #{order.orderNumber}
                                  </span>
                                  <span className="text-[#FFFBF2] font-medium">
                                    {order.tableName}
                                  </span>
                                  <span aria-hidden="true" className="text-[#E9E2D6]/30">·</span>
                                  <span className={`font-medium ${toneClass}`}>
                                    {statusMeta.label}
                                  </span>
                                </div>
                                <p className="text-[11px] text-[#8A8380] truncate">
                                  {order.waiterName} · {formatTimeHavana(order.createdAt)} ·{' '}
                                  {(order.items || []).length} líneas
                                </p>
                              </div>
                            </div>
                            <span className="text-sm font-bold text-[#FFFBF2] tabular-nums shrink-0">
                              {formatCup(order.totalCup)}
                            </span>
                          </button>

                          {isExpanded && (
                            <div className="mt-2.5 ml-5 pl-3 border-l border-[#E9E2D6]/15 space-y-1.5">
                              {(order.items || []).map((it, idx) => {
                                const cls = resolveItemClassification(it, stationResolver);
                                return (
                                  <div
                                    key={it.id || `${order.id}-${idx}`}
                                    className="flex items-center justify-between gap-2 text-xs"
                                  >
                                    <div className="min-w-0 text-[#E9E2D6]/85">
                                      <span className="font-mono text-[#E3B87C] mr-1.5 tabular-nums">
                                        {formatQty(it.quantity)}×
                                      </span>
                                      <span>{it.itemName}</span>
                                      <span className="text-[11px] text-[#8A8380] ml-2">
                                        {cls.station === 'BAR' ? 'Barra' : 'Cocina'}
                                      </span>
                                    </div>
                                    <span className="text-[#FFFBF2] font-medium tabular-nums shrink-0">
                                      {formatCup(it.subtotalCup)}
                                    </span>
                                  </div>
                                );
                              })}
                              {order.generalNotes && (
                                <p className="text-[11px] text-[#8A8380] pt-1">
                                  Nota: {order.generalNotes}
                                </p>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                </div>
              )}
            </div>

            {/* Últimos cobros confirmados en Caja (solo en vista ampliada o cuando hay pagos) */}
            {(scope === 'bar' || safePayments.length > 0) && (
              <div className="p-5 space-y-3">
                <h4 className="text-sm font-semibold text-[#FFFBF2]">
                  Pagos confirmados en jornada ({safePayments.length})
                </h4>
                {safePayments.length === 0 ? (
                  <p className="text-xs text-[#8A8380]">
                    Aún no se han confirmado pagos en la jornada actual.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-[#E9E2D6]/12 text-[11px] text-[#8A8380]">
                          <th className="py-2 pr-3 font-medium">Hora</th>
                          <th className="py-2 px-2 font-medium">Mesa / Tipo</th>
                          <th className="py-2 px-2 font-medium">Método</th>
                          <th className="py-2 px-2 font-medium">Cajero</th>
                          <th className="py-2 pl-2 text-right font-medium">Importe</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E9E2D6]/8 text-xs">
                        {[...safePayments]
                          .sort((a, b) => b.timestamp - a.timestamp)
                          .slice(0, scope === 'overview' ? 6 : 50)
                          .map((pay) => (
                            <tr key={pay.id} className="hover:bg-[#222222]/60">
                              <td className="py-2 pr-3 text-[#8A8380] tabular-nums whitespace-nowrap">
                                {formatTimeHavana(pay.timestamp)}
                              </td>
                              <td className="py-2 px-2 text-[#FFFBF2]">
                                {pay.tableName || 'Venta directa'}
                                {pay.orderNumber ? ` · #${pay.orderNumber}` : ''}
                                {pay.type === 'DIRECT_BAR_SALE' && (
                                  <span className="ml-1.5 text-[11px] text-[#E3B87C]">
                                    (Directa Barra)
                                  </span>
                                )}
                                {pay.type === 'DIRECT_KITCHEN_SALE' && (
                                  <span className="ml-1.5 text-[11px] text-[#E3B87C]">
                                    (Directa Cocina)
                                  </span>
                                )}
                              </td>
                              <td className="py-2 px-2 text-[#E9E2D6]/80 whitespace-nowrap">
                                {pay.method || 'EFECTIVO'}
                              </td>
                              <td className="py-2 px-2 text-[#E9E2D6]/75 truncate max-w-[140px]">
                                {pay.cashierUserName || '—'}
                              </td>
                              <td className="py-2 pl-2 text-right font-semibold text-emerald-400 tabular-nums whitespace-nowrap">
                                {formatCup(pay.amount)}
                              </td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </section>
        )}

        {/* ================= TIENDA EN TIEMPO REAL ================= */}
        {showTiendaColumn && (
          <section className="rounded-xl border border-[#E9E2D6]/15 bg-[#181818] divide-y divide-[#E9E2D6]/10">
            {/* Header Tienda */}
            <div className="p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="min-w-0">
                <h3 className="font-serif text-lg font-bold text-[#FFFBF2]">
                  Tienda en tiempo real
                </h3>
                <p className="text-xs text-[#E9E2D6]/65 mt-0.5">
                  {shopShiftOpen && activeShopShift
                    ? `Turno abierto · ${activeShopShift.openedByUserName || 'Dependiente'} · desde ${formatTimeHavana(activeShopShift.openedAt)}`
                    : `Sin turno activo ahora · Mostrando ventas registradas hoy (${todayShopDateDisplay})`}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {scope === 'overview' && (
                  <button
                    type="button"
                    onClick={() => onNavigateScope('tienda')}
                    className="px-3 py-1.5 rounded-lg border border-[#E9E2D6]/20 hover:bg-[#242424] text-xs font-medium text-[#FFFBF2] transition-colors whitespace-nowrap shrink-0"
                  >
                    Ampliar Tienda
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onNavigateScope('history_tienda')}
                  className="px-3 py-1.5 rounded-lg bg-[#9B1B30]/20 hover:bg-[#9B1B30]/35 border border-[#9B1B30]/40 text-xs font-medium text-[#E3B87C] transition-colors whitespace-nowrap shrink-0"
                >
                  Ver histórico
                </button>
              </div>
            </div>

            {/* KPIs Tienda Hoy */}
            <div className="p-5 grid grid-cols-2 sm:grid-cols-4 gap-4 tabular-nums">
              <div>
                <p className="text-[11px] text-[#8A8380]">Ventas hoy</p>
                <p className="text-lg font-bold text-[#FFFBF2] mt-0.5">
                  {formatCup(shopBreakdown.totalSalesCup)}
                </p>
                <p className="text-[11px] text-[#E9E2D6]/60">
                  {shopBreakdown.operationsCount} operaciones
                </p>
              </div>
              <div>
                <p className="text-[11px] text-[#8A8380]">Efectivo</p>
                <p className="text-lg font-bold text-emerald-400 mt-0.5">
                  {formatCup(shopBreakdown.cashCup)}
                </p>
                <p className="text-[11px] text-[#E9E2D6]/60">En caja</p>
              </div>
              <div>
                <p className="text-[11px] text-[#8A8380]">Transferencia</p>
                <p className="text-lg font-bold text-[#E3B87C] mt-0.5">
                  {formatCup(shopBreakdown.transferCup)}
                </p>
                <p className="text-[11px] text-[#E9E2D6]/60">
                  {shopBreakdown.mixedCount > 0
                    ? `${shopBreakdown.mixedCount} pagos mixtos`
                    : 'Directo'}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-[#8A8380]">Ticket promedio</p>
                <p className="text-lg font-bold text-[#FFFBF2] mt-0.5">
                  {formatCup(shopBreakdown.averageTicketCup)}
                </p>
                <p className="text-[11px] text-[#E9E2D6]/60">
                  {formatQty(shopBreakdown.totalUnitsSold)} unidades
                </p>
              </div>
            </div>

            {/* Productos vendidos hoy en Tienda */}
            <div className="p-5 space-y-3">
              <h4 className="text-sm font-semibold text-[#FFFBF2]">
                Productos vendidos hoy ({shopBreakdown.products.length})
              </h4>

              {isLoadingShop ? (
                <div className="space-y-2">
                  {[0, 1, 2].map((i) => (
                    <div key={i} className="h-9 rounded bg-[#242424] animate-pulse" />
                  ))}
                </div>
              ) : shopBreakdown.products.length === 0 ? (
                <div className="py-4 text-xs text-[#8A8380] space-y-2">
                  <p>
                    No hay ventas registradas en Tienda durante el turno o fecha de hoy ({todayShopDateDisplay}).
                  </p>
                  <button
                    type="button"
                    onClick={() => onNavigateScope('history_tienda')}
                    className="text-[#E3B87C] hover:underline font-medium"
                  >
                    Consultar jornadas anteriores en Histórico de Tienda →
                  </button>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[#E9E2D6]/12 text-[11px] text-[#8A8380]">
                        <th className="py-2 pr-3 font-medium">Producto</th>
                        <th className="py-2 px-2 text-right font-medium">Cant.</th>
                        <th className="py-2 pl-2 text-right font-medium">Ingreso</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E9E2D6]/8 text-xs">
                      {shopBreakdown.products
                        .slice(0, scope === 'overview' ? 10 : 60)
                        .map((item) => (
                          <tr key={item.key} className="hover:bg-[#222222]/60">
                            <td className="py-2.5 pr-3">
                              <span className="text-[#FFFBF2] font-medium block">
                                {item.name}
                              </span>
                              {item.code && (
                                <span className="text-[11px] font-mono text-[#8A8380]">
                                  {item.code}
                                </span>
                              )}
                            </td>
                            <td className="py-2.5 px-2 text-right text-[#E9E2D6] tabular-nums">
                              {formatQty(item.quantity)}
                            </td>
                            <td className="py-2.5 pl-2 text-right font-semibold text-[#FFFBF2] tabular-nums whitespace-nowrap">
                              {formatCup(item.totalCup)}
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Ventas POS del día (Flujo en vivo) */}
            {safeSales.length > 0 && (
              <div className="p-5 space-y-3">
                <h4 className="text-sm font-semibold text-[#FFFBF2]">
                  Ventas POS registradas hoy ({safeSales.length})
                </h4>
                <div className="divide-y divide-[#E9E2D6]/10">
                  {[...safeSales]
                    .sort((a, b) => b.timestamp - a.timestamp)
                    .slice(0, scope === 'overview' ? 8 : 60)
                    .map((sale) => {
                      const isExpanded = expandedSaleId === sale.id;
                      return (
                        <div key={sale.id} className="py-3">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedSaleId(isExpanded ? null : sale.id)
                            }
                            className="w-full text-left flex items-center justify-between gap-3 hover:opacity-90"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              {isExpanded ? (
                                <ChevronDown size={14} className="text-[#E3B87C] shrink-0" />
                              ) : (
                                <ChevronRight size={14} className="text-[#8A8380] shrink-0" />
                              )}
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-x-2 text-xs">
                                  <span className="font-semibold text-[#FFFBF2] tabular-nums">
                                    {formatTimeHavana(sale.timestamp)}
                                  </span>
                                  <span aria-hidden="true" className="text-[#E9E2D6]/30">·</span>
                                  <span className="text-[#E3B87C] font-medium">
                                    {sale.paymentMethod}
                                  </span>
                                  <span aria-hidden="true" className="text-[#E9E2D6]/30">·</span>
                                  <span className="text-[#E9E2D6]/75 truncate">
                                    {sale.userName}
                                  </span>
                                </div>
                                <p className="text-[11px] text-[#8A8380]">
                                  {(sale.items || []).length} artículos vendidos
                                </p>
                              </div>
                            </div>
                            <span className="text-sm font-bold text-[#FFFBF2] tabular-nums shrink-0">
                              {formatCup(sale.totalCup)}
                            </span>
                          </button>

                          {isExpanded && (
                            <div className="mt-2.5 ml-5 pl-3 border-l border-[#E9E2D6]/15 space-y-1.5">
                              {(sale.items || []).map((it, idx) => (
                                <div
                                  key={`${sale.id}-${idx}`}
                                  className="flex items-center justify-between gap-2 text-xs"
                                >
                                  <div className="min-w-0 text-[#E9E2D6]/85">
                                    <span className="font-mono text-[#E3B87C] mr-1.5 tabular-nums">
                                      {formatQty(it.quantity)}×
                                    </span>
                                    <span>{it.productName}</span>
                                  </div>
                                  <span className="text-[#FFFBF2] font-medium tabular-nums shrink-0">
                                    {formatCup(it.subtotalCup)}
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                </div>
              </div>
            )}

            {/* Control de Inventario de Tienda (Solo lectura) */}
            <div className="p-5 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div>
                  <h4 className="text-sm font-semibold text-[#FFFBF2]">
                    Estado de inventario ({inventoryStats.activeCount} productos activos)
                  </h4>
                  <p className="text-[11px] text-[#8A8380] tabular-nums">
                    Valor estimado en stock: {formatCup(inventoryStats.totalInventoryValueCup)} ·{' '}
                    {inventoryStats.lowStockCount} stock bajo · {inventoryStats.outOfStockCount} agotados
                  </p>
                </div>
                <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#121212] border border-[#E9E2D6]/12 self-start">
                  {(
                    [
                      { id: 'LOW', label: 'Alertas' },
                      { id: 'OUT', label: 'Agotados' },
                      { id: 'ALL', label: 'Catálogo' },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setStockFilter(f.id)}
                      className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                        stockFilter === f.id
                          ? 'bg-[#9B1B30] text-[#FFFBF2]'
                          : 'text-[#E9E2D6]/70 hover:text-[#FFFBF2]'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              {scope === 'tienda' && (
                <div className="relative">
                  <Search
                    size={14}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-[#8A8380]"
                  />
                  <input
                    type="text"
                    value={shopProductSearch}
                    onChange={(e) => setShopProductSearch(e.target.value)}
                    placeholder="Buscar producto por nombre, SKU o categoría..."
                    className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#121212] border border-[#E9E2D6]/15 text-xs text-[#FFFBF2] placeholder-[#8A8380] focus:outline-none focus:border-[#E3B87C]"
                  />
                </div>
              )}

              {shopProducts === undefined ? (
                <div className="h-20 rounded bg-[#242424] animate-pulse" />
              ) : filteredInventoryProducts.length === 0 ? (
                <p className="text-xs text-[#8A8380] py-3">
                  No hay productos que coincidan con este filtro de inventario.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[#E9E2D6]/12 text-[11px] text-[#8A8380]">
                        <th className="py-2 pr-3 font-medium">Producto</th>
                        <th className="py-2 px-2 font-medium">Categoría</th>
                        <th className="py-2 px-2 text-right font-medium">Precio</th>
                        <th className="py-2 pl-2 text-right font-medium">Stock</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E9E2D6]/8 text-xs">
                      {filteredInventoryProducts
                        .slice(0, scope === 'overview' ? 8 : 100)
                        .map((p) => {
                          const stock = safeNumber(p.currentStock);
                          const isOut = stock <= 0;
                          const isLow = !isOut && stock <= safeNumber(p.minStockThreshold);
                          return (
                            <tr key={p.id} className="hover:bg-[#222222]/60">
                              <td className="py-2 pr-3">
                                <span className="text-[#FFFBF2] font-medium block">
                                  {p.name}
                                </span>
                                <span className="text-[11px] font-mono text-[#8A8380]">
                                  {p.code}
                                </span>
                              </td>
                              <td className="py-2 px-2 text-[#E9E2D6]/75">
                                {p.category}
                              </td>
                              <td className="py-2 px-2 text-right text-[#E9E2D6] tabular-nums whitespace-nowrap">
                                {formatCup(getShopProductUnitPriceCup(p, usdToCupRate))}
                              </td>
                              <td
                                className={`py-2 pl-2 text-right font-semibold tabular-nums whitespace-nowrap ${
                                  isOut
                                    ? 'text-rose-400'
                                    : isLow
                                      ? 'text-amber-400'
                                      : 'text-emerald-400'
                                }`}
                              >
                                {formatQty(stock)} {p.unitOfMeasure}
                              </td>
                            </tr>
                          );
                        })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </section>
        )}
      </div>
    </div>
  );
};
