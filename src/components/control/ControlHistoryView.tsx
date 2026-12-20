import React, { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Search } from 'lucide-react';
import type {
  CashierConsolidationRecord,
  CashReconciliationRecord,
  KitchenConsolidationRecord,
  ShopCashReconciliationRecord,
  ShopDependienteConsolidationRecord,
  ShopOwnerConsolidationRecord,
  WaiterConsolidationRecord,
} from '../../lib/convexControlRefs';
import {
  computeCashierConsolidationBreakdown,
  computeShopSalesBreakdown,
  formatCup,
  formatDateTimeHavana,
  formatQty,
  formatTimeHavana,
  normalizeTextKey,
  parseFlexibleDateStr,
  safeNumber,
  StationResolverContext,
  translateReconciliationStatus,
} from '../../utils/controlMetrics';

export type HistoryModuleTab = 'bar' | 'tienda';

interface ControlHistoryViewProps {
  initialModule?: HistoryModuleTab;
  // Bar-Terraza historical tables
  cashierConsolidations: CashierConsolidationRecord[] | undefined;
  cashReconciliations: CashReconciliationRecord[] | undefined;
  waiterConsolidations: WaiterConsolidationRecord[] | undefined;
  kitchenConsolidations: KitchenConsolidationRecord[] | undefined;
  stationResolver: StationResolverContext;
  // Tienda historical tables
  shopDependienteConsolidations: ShopDependienteConsolidationRecord[] | undefined;
  shopOwnerConsolidations: ShopOwnerConsolidationRecord[] | undefined;
  shopReconciliations: ShopCashReconciliationRecord[] | undefined;
}

export const ControlHistoryView: React.FC<ControlHistoryViewProps> = ({
  initialModule = 'bar',
  cashierConsolidations,
  cashReconciliations,
  waiterConsolidations,
  kitchenConsolidations,
  stationResolver,
  shopDependienteConsolidations,
  shopOwnerConsolidations,
  shopReconciliations,
}) => {
  const [moduleTab, setModuleTab] = useState<HistoryModuleTab>(initialModule);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCashierId, setSelectedCashierId] = useState<string | null>(null);
  const [barDetailTab, setBarDetailTab] = useState<'resumen' | 'productos' | 'ordenes'>('resumen');
  const [barProductFilter, setBarProductFilter] = useState<'ALL' | 'COCINA' | 'BAR'>('ALL');

  const [shopSourceFilter, setShopSourceFilter] = useState<'ALL' | 'DEPENDIENTE' | 'ADMIN'>('ALL');
  const [selectedShopKey, setSelectedShopKey] = useState<string | null>(null);
  const [shopDetailTab, setShopDetailTab] = useState<'resumen' | 'productos' | 'ipv' | 'ventas'>('resumen');
  const [ipvOnlyMoved, setIpvOnlyMoved] = useState<boolean>(true);
  const [expandedOrderIdx, setExpandedOrderIdx] = useState<number | null>(null);

  useEffect(() => {
    setModuleTab(initialModule);
  }, [initialModule]);

  // ==========================================
  // HISTÓRICO BAR-TERRAZA (CONSOLIDACIONES DE CAJERO)
  // ==========================================
  const sortedCashierList = useMemo(() => {
    const list = cashierConsolidations || [];
    return [...list].sort((a, b) => {
      const da = parseFlexibleDateStr(a.dateStr).isoKey;
      const db = parseFlexibleDateStr(b.dateStr).isoKey;
      if (db !== da) return db.localeCompare(da);
      return safeNumber(b.consolidatedAt) - safeNumber(a.consolidatedAt);
    });
  }, [cashierConsolidations]);

  const filteredCashierList = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return sortedCashierList;
    return sortedCashierList.filter((c) => {
      const parsed = parseFlexibleDateStr(c.dateStr);
      return (
        parsed.display.toLowerCase().includes(q) ||
        parsed.isoKey.toLowerCase().includes(q) ||
        (c.cashierUserName || '').toLowerCase().includes(q) ||
        (c.jornadaId || '').toLowerCase().includes(q)
      );
    });
  }, [sortedCashierList, searchQuery]);

  const selectedCashier = useMemo(() => {
    if (filteredCashierList.length === 0) return null;
    if (selectedCashierId) {
      const found = filteredCashierList.find((c) => c.id === selectedCashierId);
      if (found) return found;
    }
    return filteredCashierList[0];
  }, [filteredCashierList, selectedCashierId]);

  const selectedCashReconciliation = useMemo(() => {
    if (!selectedCashier || !cashReconciliations) return null;
    const byShift = cashReconciliations.find(
      (r) => r.shiftId === selectedCashier.jornadaId
    );
    if (byShift) return byShift;
    const targetIso = parseFlexibleDateStr(selectedCashier.dateStr).isoKey;
    return (
      cashReconciliations.find(
        (r) => parseFlexibleDateStr(r.dateStr).isoKey === targetIso
      ) || null
    );
  }, [selectedCashier, cashReconciliations]);

  const selectedWaiterConsolidations = useMemo(() => {
    if (!selectedCashier || !waiterConsolidations) return [];
    return waiterConsolidations.filter(
      (w) =>
        w.jornadaId === selectedCashier.jornadaId ||
        parseFlexibleDateStr(w.dateStr).isoKey ===
          parseFlexibleDateStr(selectedCashier.dateStr).isoKey
    );
  }, [selectedCashier, waiterConsolidations]);

  const selectedKitchenConsolidations = useMemo(() => {
    if (!selectedCashier || !kitchenConsolidations) return [];
    return kitchenConsolidations.filter(
      (k) =>
        k.jornadaId === selectedCashier.jornadaId ||
        parseFlexibleDateStr(k.dateStr).isoKey ===
          parseFlexibleDateStr(selectedCashier.dateStr).isoKey
    );
  }, [selectedCashier, kitchenConsolidations]);

  const selectedCashierBreakdown = useMemo(() => {
    if (!selectedCashier) return null;
    return computeCashierConsolidationBreakdown(
      selectedCashier,
      selectedWaiterConsolidations,
      stationResolver
    );
  }, [selectedCashier, selectedWaiterConsolidations, stationResolver]);

  const filteredHistoricalBarProducts = useMemo(() => {
    if (!selectedCashierBreakdown) return [];
    if (barProductFilter === 'COCINA') return selectedCashierBreakdown.kitchenProducts;
    if (barProductFilter === 'BAR') return selectedCashierBreakdown.barProducts;
    return [
      ...selectedCashierBreakdown.kitchenProducts,
      ...selectedCashierBreakdown.barProducts,
    ].sort((a, b) => b.totalCup - a.totalCup || b.quantity - a.quantity);
  }, [selectedCashierBreakdown, barProductFilter]);

  // ==========================================
  // HISTÓRICO TIENDA (DEPENDIENTE + ADMINISTRADOR / DUEÑO)
  // ==========================================
  type UnifiedShopHistoryItem = {
    key: string;
    source: 'DEPENDIENTE' | 'ADMIN';
    sourceLabel: string;
    shiftId: string;
    dateStr: string;
    isoDate: string;
    displayDate: string;
    consolidatedAt: number;
    responsibleName: string;
    operationsCount: number;
    totalSalesCup: number;
    averagePerOperationCup: number;
    cashSalesCup: number;
    transferSalesCup: number;
    mixedSalesCup: number;
    mixedCashPortionCup: number;
    mixedTransferPortionCup: number;
    depRecord?: ShopDependienteConsolidationRecord;
    ownerRecord?: ShopOwnerConsolidationRecord;
  };

  const unifiedShopList = useMemo<UnifiedShopHistoryItem[]>(() => {
    const items: UnifiedShopHistoryItem[] = [];

    for (const dep of shopDependienteConsolidations || []) {
      const parsed = parseFlexibleDateStr(dep.dateStr);
      items.push({
        key: `dep:${dep.id}`,
        source: 'DEPENDIENTE',
        sourceLabel: 'Consolidación Dependiente',
        shiftId: dep.shiftId,
        dateStr: dep.dateStr,
        isoDate: parsed.isoKey,
        displayDate: parsed.display,
        consolidatedAt: safeNumber(dep.consolidatedAt),
        responsibleName: dep.dependienteUserName || dep.dependienteUsername || 'Dependiente',
        operationsCount: safeNumber(dep.operationsCount),
        totalSalesCup: safeNumber(dep.totalSalesCup),
        averagePerOperationCup: safeNumber(dep.averagePerOperationCup),
        cashSalesCup: safeNumber(dep.cashSalesCup),
        transferSalesCup: safeNumber(dep.transferSalesCup),
        mixedSalesCup: safeNumber(dep.mixedSalesCup),
        mixedCashPortionCup: safeNumber(dep.mixedCashPortionCup),
        mixedTransferPortionCup: safeNumber(dep.mixedTransferPortionCup),
        depRecord: dep,
      });
    }

    for (const own of shopOwnerConsolidations || []) {
      const parsed = parseFlexibleDateStr(own.dateStr);
      items.push({
        key: `own:${own.id}`,
        source: 'ADMIN',
        sourceLabel: 'Consolidación Dueño / Admin',
        shiftId: own.shiftId,
        dateStr: own.dateStr,
        isoDate: parsed.isoKey,
        displayDate: parsed.display,
        consolidatedAt: safeNumber(own.consolidatedAt),
        responsibleName:
          own.consolidatedByUserName || own.closedByUserName || 'Administración',
        operationsCount: safeNumber(own.operationsCount),
        totalSalesCup: safeNumber(own.totalSalesCup),
        averagePerOperationCup: safeNumber(own.averagePerOperationCup),
        cashSalesCup: safeNumber(own.cashSalesCup),
        transferSalesCup: safeNumber(own.transferSalesCup),
        mixedSalesCup: safeNumber(own.mixedSalesCup),
        mixedCashPortionCup: safeNumber(own.mixedCashPortionCup),
        mixedTransferPortionCup: safeNumber(own.mixedTransferPortionCup),
        ownerRecord: own,
      });
    }

    return items.sort((a, b) => {
      if (b.isoDate !== a.isoDate) return b.isoDate.localeCompare(a.isoDate);
      return b.consolidatedAt - a.consolidatedAt;
    });
  }, [shopDependienteConsolidations, shopOwnerConsolidations]);

  const filteredShopList = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return unifiedShopList.filter((item) => {
      if (shopSourceFilter !== 'ALL' && item.source !== shopSourceFilter) {
        return false;
      }
      if (!q) return true;
      return (
        item.displayDate.toLowerCase().includes(q) ||
        item.isoDate.toLowerCase().includes(q) ||
        item.responsibleName.toLowerCase().includes(q) ||
        item.sourceLabel.toLowerCase().includes(q)
      );
    });
  }, [unifiedShopList, shopSourceFilter, searchQuery]);

  const selectedShopItem = useMemo(() => {
    if (filteredShopList.length === 0) return null;
    if (selectedShopKey) {
      const found = filteredShopList.find((i) => i.key === selectedShopKey);
      if (found) return found;
    }
    return filteredShopList[0];
  }, [filteredShopList, selectedShopKey]);

  const selectedShopReconciliation = useMemo(() => {
    if (!selectedShopItem || !shopReconciliations) return null;
    return (
      shopReconciliations.find((r) => r.shiftId === selectedShopItem.shiftId) ||
      null
    );
  }, [selectedShopItem, shopReconciliations]);

  const selectedShopProducts = useMemo(() => {
    if (!selectedShopItem) return [];
    if (
      selectedShopItem.depRecord?.soldItemsSummary &&
      selectedShopItem.depRecord.soldItemsSummary.length > 0
    ) {
      return [...selectedShopItem.depRecord.soldItemsSummary]
        .map((it) => ({
          key: it.productId || it.productCode || it.productName,
          code: it.productCode,
          name: it.productName,
          quantity: safeNumber(it.quantitySold),
          totalCup: safeNumber(it.totalCup),
          unitPriceCup: safeNumber(it.unitPriceCup),
        }))
        .sort((a, b) => b.totalCup - a.totalCup || b.quantity - a.quantity);
    }
    const rawSales =
      selectedShopItem.depRecord?.sales || selectedShopItem.ownerRecord?.sales || [];
    return computeShopSalesBreakdown(rawSales).products;
  }, [selectedShopItem]);

  const selectedShopIpvRows = useMemo(() => {
    if (!selectedShopItem) return [];
    const rows =
      selectedShopItem.ownerRecord?.ipvRows ||
      selectedShopItem.depRecord?.ipvRows ||
      [];
    if (!ipvOnlyMoved) return rows;
    return rows.filter(
      (r) =>
        safeNumber(r.quantitySold) > 0 ||
        safeNumber(r.entries) > 0 ||
        safeNumber(r.mermas) > 0 ||
        safeNumber(r.regalias) > 0 ||
        safeNumber(r.adjustments) !== 0 ||
        safeNumber(r.discrepancy) !== 0
    );
  }, [selectedShopItem, ipvOnlyMoved]);

  const isLoadingBarHistory = cashierConsolidations === undefined;
  const isLoadingShopHistory =
    shopDependienteConsolidations === undefined &&
    shopOwnerConsolidations === undefined;

  return (
    <div className="space-y-5">
      {/* Selector de Módulo Histórico + Buscador */}
      <div className="rounded-xl border border-[#E9E2D6]/15 bg-[#181818] p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#121212] border border-[#E9E2D6]/15 self-start">
          <button
            type="button"
            onClick={() => {
              setModuleTab('bar');
              setSearchQuery('');
            }}
            className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              moduleTab === 'bar'
                ? 'bg-[#9B1B30] text-[#FFFBF2]'
                : 'text-[#E9E2D6]/70 hover:text-[#FFFBF2]'
            }`}
          >
            Bar-Terraza ({sortedCashierList.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setModuleTab('tienda');
              setSearchQuery('');
            }}
            className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              moduleTab === 'tienda'
                ? 'bg-[#9B1B30] text-[#FFFBF2]'
                : 'text-[#E9E2D6]/70 hover:text-[#FFFBF2]'
            }`}
          >
            Tienda ({unifiedShopList.length})
          </button>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 flex-1 lg:max-w-xl">
          {moduleTab === 'tienda' && (
            <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#121212] border border-[#E9E2D6]/15 shrink-0">
              {(
                [
                  { id: 'ALL', label: 'Todas' },
                  { id: 'DEPENDIENTE', label: 'Dependiente' },
                  { id: 'ADMIN', label: 'Dueño/Admin' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setShopSourceFilter(opt.id)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    shopSourceFilter === opt.id
                      ? 'bg-[#2A2A2A] text-[#FFFBF2]'
                      : 'text-[#E9E2D6]/65 hover:text-[#FFFBF2]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}

          <div className="relative flex-1">
            <Search
              size={14}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-[#8A8380]"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                moduleTab === 'bar'
                  ? 'Filtrar por fecha (ej. 19/12/2026) o cajero...'
                  : 'Filtrar por fecha (ej. 19/12/2026) o responsable...'
              }
              className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#121212] border border-[#E9E2D6]/15 text-xs text-[#FFFBF2] placeholder-[#8A8380] focus:outline-none focus:border-[#E3B87C]"
            />
          </div>
        </div>
      </div>

      {/* ======================================================
          VISTA HISTÓRICA: BAR-TERRAZA (CAJERO + CUADRE)
      ====================================================== */}
      {moduleTab === 'bar' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Lista de jornadas consolidadas de Cajero */}
          <div className="lg:col-span-4 rounded-xl border border-[#E9E2D6]/15 bg-[#181818] overflow-hidden">
            <div className="px-4 py-3 border-b border-[#E9E2D6]/12">
              <h3 className="text-xs font-semibold text-[#E3B87C]">
                Consolidaciones de Cajero ({filteredCashierList.length})
              </h3>
            </div>
            {isLoadingBarHistory ? (
              <div className="p-4 space-y-2">
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} className="h-14 rounded bg-[#242424] animate-pulse" />
                ))}
              </div>
            ) : filteredCashierList.length === 0 ? (
              <div className="p-6 text-xs text-[#8A8380] text-center">
                No se encontraron consolidaciones de caja para este filtro.
              </div>
            ) : (
              <div className="divide-y divide-[#E9E2D6]/10 max-h-[580px] overflow-y-auto">
                {filteredCashierList.map((cons) => {
                  const isSelected = selectedCashier?.id === cons.id;
                  const parsed = parseFlexibleDateStr(cons.dateStr);
                  return (
                    <button
                      key={cons.id}
                      type="button"
                      onClick={() => {
                        setSelectedCashierId(cons.id);
                        setExpandedOrderIdx(null);
                      }}
                      className={`w-full text-left px-4 py-3.5 transition-colors ${
                        isSelected
                          ? 'bg-[#9B1B30]/20 text-[#FFFBF2]'
                          : 'hover:bg-[#222222]/70 text-[#E9E2D6]'
                      }`}
                    >
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-sm font-semibold text-[#FFFBF2] tabular-nums">
                          {parsed.display}
                        </span>
                        <span className="text-sm font-bold text-[#E3B87C] tabular-nums">
                          {formatCup(cons.totalAmountPaid)}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#8A8380] mt-0.5 truncate">
                        {cons.cashierUserName} · {cons.totalOrdersPaid} pagadas
                        {safeNumber(cons.totalOrdersCancelled) > 0
                          ? ` · ${cons.totalOrdersCancelled} cancel.`
                          : ''}
                      </p>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Detalle de la consolidación seleccionada */}
          <div className="lg:col-span-8 rounded-xl border border-[#E9E2D6]/15 bg-[#181818] divide-y divide-[#E9E2D6]/10">
            {!selectedCashier || !selectedCashierBreakdown ? (
              <div className="p-10 text-center text-xs text-[#8A8380]">
                Selecciona una jornada consolidada para inspeccionar sus ingresos y desglose completo.
              </div>
            ) : (
              <>
                {/* Cabecera de Jornada */}
                <div className="p-5 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
                  <div className="space-y-1">
                    <p className="text-xs text-[#E3B87C] font-medium">
                      Consolidación de Caja · Bar-Terraza
                    </p>
                    <h3 className="font-serif text-2xl font-bold text-[#FFFBF2] tabular-nums">
                      Jornada {parseFlexibleDateStr(selectedCashier.dateStr).display}
                    </h3>
                    <p className="text-xs text-[#8A8380]">
                      Cajero: {selectedCashier.cashierUserName} · Consolidado:{' '}
                      {formatDateTimeHavana(selectedCashier.consolidatedAt)}
                      {selectedCashier.integrityStatus
                        ? ` · ${selectedCashier.integrityStatus}`
                        : ''}
                    </p>
                  </div>
                  <div className="text-left sm:text-right tabular-nums">
                    <p className="text-[11px] text-[#8A8380]">Total cobrado</p>
                    <p className="font-serif text-3xl font-bold text-[#FFFBF2]">
                      {formatCup(selectedCashier.totalAmountPaid)}
                    </p>
                  </div>
                </div>

                {/* Tabs de detalle de jornada */}
                <div className="px-5 py-3 flex items-center gap-1.5 overflow-x-auto bg-[#141414]">
                  {(
                    [
                      { id: 'resumen', label: 'Resumen y Cuadre' },
                      {
                        id: 'productos',
                        label: `Productos (${selectedCashierBreakdown.kitchenProducts.length + selectedCashierBreakdown.barProducts.length})`,
                      },
                      {
                        id: 'ordenes',
                        label: `Órdenes pagadas (${(selectedCashier.ordersPaid || []).length})`,
                      },
                    ] as const
                  ).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setBarDetailTab(t.id)}
                      className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                        barDetailTab === t.id
                          ? 'bg-[#9B1B30] text-[#FFFBF2]'
                          : 'text-[#E9E2D6]/70 hover:text-[#FFFBF2]'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>

                {barDetailTab === 'resumen' && (
                  <div className="p-5 space-y-6">
                    {/* Totales económicos por método */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 tabular-nums">
                      <div>
                        <p className="text-[11px] text-[#8A8380]">Efectivo</p>
                        <p className="text-lg font-bold text-emerald-400 mt-0.5">
                          {formatCup(selectedCashier.totalCashCup)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] text-[#8A8380]">Transferencia</p>
                        <p className="text-lg font-bold text-[#E3B87C] mt-0.5">
                          {formatCup(selectedCashier.totalTransferCup)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] text-[#8A8380]">Órdenes pagadas</p>
                        <p className="text-lg font-bold text-[#FFFBF2] mt-0.5">
                          {selectedCashier.totalOrdersPaid}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] text-[#8A8380]">Canceladas / Pend.</p>
                        <p className="text-lg font-bold text-[#E9E2D6] mt-0.5">
                          {safeNumber(selectedCashier.totalOrdersCancelled)} /{' '}
                          {safeNumber(selectedCashier.totalOrdersPending)}
                        </p>
                      </div>
                    </div>

                    {/* Desglose Barra vs Cocina y Cantina */}
                    <div className="pt-4 border-t border-[#E9E2D6]/10 space-y-3">
                      <h4 className="text-sm font-semibold text-[#FFFBF2]">
                        Desglose por área (Cocina · Barra · Cantina)
                      </h4>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 tabular-nums">
                        <div className="p-3.5 rounded-lg bg-[#121212] border border-[#E9E2D6]/10">
                          <p className="text-[11px] text-[#8A8380]">Cocina</p>
                          <p className="text-xl font-bold text-[#FFFBF2] mt-0.5">
                            {formatCup(
                              selectedCashReconciliation?.kitchenCollectedCup ??
                                selectedCashierBreakdown.kitchenCollectedCup
                            )}
                          </p>
                          {selectedCashReconciliation?.cookPaymentCup !== undefined && (
                            <p className="text-[11px] text-[#E9E2D6]/65 mt-1">
                              Pago cocina: {formatCup(selectedCashReconciliation.cookPaymentCup)}
                            </p>
                          )}
                        </div>
                        <div className="p-3.5 rounded-lg bg-[#121212] border border-[#E9E2D6]/10">
                          <p className="text-[11px] text-[#8A8380]">Barra / Bar</p>
                          <p className="text-xl font-bold text-[#E3B87C] mt-0.5">
                            {formatCup(
                              selectedCashReconciliation?.barCollectedCup ??
                                selectedCashierBreakdown.barCollectedCup
                            )}
                          </p>
                          <p className="text-[11px] text-[#E9E2D6]/65 mt-1">
                            {selectedCashierBreakdown.barProducts.length} tipos de bebida/bar
                          </p>
                        </div>
                        <div className="p-3.5 rounded-lg bg-[#121212] border border-[#E9E2D6]/10">
                          <p className="text-[11px] text-[#8A8380]">Cantina</p>
                          <p className="text-xl font-bold text-[#FFFBF2] mt-0.5">
                            {formatCup(
                              selectedCashReconciliation?.cantinaCollectedCup ??
                                selectedCashierBreakdown.cantinaCollectedCup
                            )}
                          </p>
                          {selectedCashReconciliation?.cantinaPaymentCup !== undefined && (
                            <p className="text-[11px] text-[#E9E2D6]/65 mt-1">
                              Pago cantinero: {formatCup(selectedCashReconciliation.cantinaPaymentCup)}
                            </p>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Cuadre de Caja (cash_reconciliations) */}
                    {selectedCashReconciliation && (
                      <div className="pt-4 border-t border-[#E9E2D6]/10 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h4 className="text-sm font-semibold text-[#FFFBF2]">
                            Cuadre de caja registrado
                          </h4>
                          {(() => {
                            const st = translateReconciliationStatus(
                              selectedCashReconciliation.resultStatus
                            );
                            const color =
                              st.tone === 'emerald'
                                ? 'text-emerald-400'
                                : st.tone === 'amber'
                                  ? 'text-amber-400'
                                  : 'text-rose-400';
                            return (
                              <span className={`text-xs font-semibold ${color}`}>
                                {st.label}
                              </span>
                            );
                          })()}
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs tabular-nums">
                          <div>
                            <p className="text-[#8A8380]">Efectivo esperado</p>
                            <p className="text-sm font-semibold text-[#FFFBF2] mt-0.5">
                              {formatCup(selectedCashReconciliation.expectedCashCup)}
                            </p>
                          </div>
                          <div>
                            <p className="text-[#8A8380]">Efectivo contado</p>
                            <p className="text-sm font-semibold text-[#FFFBF2] mt-0.5">
                              {formatCup(selectedCashReconciliation.countedCashCup)}
                            </p>
                          </div>
                          <div>
                            <p className="text-[#8A8380]">Diferencia</p>
                            <p
                              className={`text-sm font-semibold mt-0.5 ${
                                selectedCashReconciliation.differenceCup === 0
                                  ? 'text-emerald-400'
                                  : 'text-rose-400'
                              }`}
                            >
                              {formatCup(selectedCashReconciliation.differenceCup)}
                            </p>
                          </div>
                          <div>
                            <p className="text-[#8A8380]">Confirmado por</p>
                            <p className="text-sm font-medium text-[#E9E2D6] mt-0.5 truncate">
                              {selectedCashReconciliation.confirmedByUserName || '—'}
                            </p>
                          </div>
                        </div>
                        {selectedCashReconciliation.notes && (
                          <p className="text-xs text-[#8A8380]">
                            Observaciones: {selectedCashReconciliation.notes}
                          </p>
                        )}
                      </div>
                    )}

                    {/* Referencia de consolidaciones complementarias de la misma jornada */}
                    {(selectedWaiterConsolidations.length > 0 ||
                      selectedKitchenConsolidations.length > 0) && (
                      <div className="pt-4 border-t border-[#E9E2D6]/10 text-xs text-[#E9E2D6]/75 space-y-1">
                        <p className="font-semibold text-[#FFFBF2]">
                          Consolidaciones vinculadas a esta jornada:
                        </p>
                        {selectedKitchenConsolidations.map((kc) => (
                          <p key={kc.id} className="tabular-nums">
                            Cocina ({kc.cookUserName}): {kc.totalOrdersDelivered} entregadas ·{' '}
                            {formatCup(kc.totalAmountDelivered)}
                          </p>
                        ))}
                        {selectedWaiterConsolidations.map((wc) => (
                          <p key={wc.id} className="tabular-nums">
                            Dependiente ({wc.waiterUserName}): {wc.totalOrders} comandas ·{' '}
                            {safeNumber(wc.totalKitchenItems)} ítems cocina ·{' '}
                            {safeNumber(wc.totalBartenderItems)} ítems barra
                          </p>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {barDetailTab === 'productos' && (
                  <div className="p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="text-sm font-semibold text-[#FFFBF2]">
                        Desglose de productos vendidos en la jornada
                      </h4>
                      <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#121212] border border-[#E9E2D6]/12">
                        {(
                          [
                            { id: 'ALL', label: 'Todos' },
                            {
                              id: 'COCINA',
                              label: `Cocina (${selectedCashierBreakdown.kitchenProducts.length})`,
                            },
                            {
                              id: 'BAR',
                              label: `Barra (${selectedCashierBreakdown.barProducts.length})`,
                            },
                          ] as const
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setBarProductFilter(opt.id)}
                            className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                              barProductFilter === opt.id
                                ? 'bg-[#9B1B30] text-[#FFFBF2]'
                                : 'text-[#E9E2D6]/70 hover:text-[#FFFBF2]'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {filteredHistoricalBarProducts.length === 0 ? (
                      <p className="text-xs text-[#8A8380] py-4">
                        No hay productos registrados para esta estación en la jornada seleccionada.
                      </p>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse">
                          <thead>
                            <tr className="border-b border-[#E9E2D6]/12 text-[11px] text-[#8A8380]">
                              <th className="py-2 pr-3 font-medium">Producto</th>
                              <th className="py-2 px-2 font-medium">Área</th>
                              <th className="py-2 px-2 text-right font-medium">Cantidad</th>
                              <th className="py-2 pl-2 text-right font-medium">Total</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#E9E2D6]/8 text-xs">
                            {filteredHistoricalBarProducts.map((p) => (
                              <tr key={p.key} className="hover:bg-[#222222]/60">
                                <td className="py-2.5 pr-3 text-[#FFFBF2] font-medium">
                                  {p.name}
                                  {p.isCantina && (
                                    <span className="ml-2 text-[11px] font-normal text-[#E3B87C]">
                                      · Cantina
                                    </span>
                                  )}
                                </td>
                                <td className="py-2.5 px-2 text-[#E9E2D6]/75">
                                  {p.station === 'BAR' ? 'Barra' : 'Cocina'}
                                </td>
                                <td className="py-2.5 px-2 text-right text-[#E9E2D6] tabular-nums">
                                  {formatQty(p.quantity)}
                                </td>
                                <td className="py-2.5 pl-2 text-right font-semibold text-[#FFFBF2] tabular-nums whitespace-nowrap">
                                  {formatCup(p.totalCup)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}

                {barDetailTab === 'ordenes' && (
                  <div className="p-5 space-y-3">
                    <h4 className="text-sm font-semibold text-[#FFFBF2]">
                      Órdenes pagadas archivadas ({(selectedCashier.ordersPaid || []).length})
                    </h4>
                    {(selectedCashier.ordersPaid || []).length === 0 ? (
                      <p className="text-xs text-[#8A8380] py-4">
                        No hay snapshot de órdenes pagadas en esta consolidación.
                      </p>
                    ) : (
                      <div className="divide-y divide-[#E9E2D6]/10 max-h-[440px] overflow-y-auto">
                        {(selectedCashier.ordersPaid || []).map((ord, idx) => {
                          const isExp = expandedOrderIdx === idx;
                          return (
                            <div key={ord.id || idx} className="py-3">
                              <button
                                type="button"
                                onClick={() => setExpandedOrderIdx(isExp ? null : idx)}
                                className="w-full text-left flex items-center justify-between gap-3"
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  {isExp ? (
                                    <ChevronDown size={14} className="text-[#E3B87C] shrink-0" />
                                  ) : (
                                    <ChevronRight size={14} className="text-[#8A8380] shrink-0" />
                                  )}
                                  <div className="min-w-0">
                                    <p className="text-xs font-semibold text-[#FFFBF2]">
                                      #{ord.orderNumber} · {ord.tableName}
                                      {ord.paymentMethod ? ` · ${ord.paymentMethod}` : ''}
                                    </p>
                                    <p className="text-[11px] text-[#8A8380]">
                                      {ord.waiterName} · Cobrado {formatTimeHavana(ord.paidAt || ord.createdAt)}
                                    </p>
                                  </div>
                                </div>
                                <span className="text-sm font-bold text-[#FFFBF2] tabular-nums shrink-0">
                                  {formatCup(ord.totalCup)}
                                </span>
                              </button>
                              {isExp && (
                                <div className="mt-2 ml-5 pl-3 border-l border-[#E9E2D6]/15 space-y-1 text-xs">
                                  {(ord.items || []).map((it, iIdx) => (
                                    <div
                                      key={it.id || iIdx}
                                      className="flex items-center justify-between gap-2 text-[#E9E2D6]/85"
                                    >
                                      <span>
                                        {formatQty(it.quantity)}× {it.itemName}
                                      </span>
                                      <span className="tabular-nums font-medium text-[#FFFBF2]">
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
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* ======================================================
          VISTA HISTÓRICA: TIENDA (DEPENDIENTE & DUEÑO/ADMIN)
      ====================================================== */}
      {moduleTab === 'tienda' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Lista de consolidaciones de Tienda */}
          <div className="lg:col-span-4 rounded-xl border border-[#E9E2D6]/15 bg-[#181818] overflow-hidden">
            <div className="px-4 py-3 border-b border-[#E9E2D6]/12">
              <h3 className="text-xs font-semibold text-[#E3B87C]">
                Consolidaciones de Tienda ({filteredShopList.length})
              </h3>
            </div>
            {isLoadingShopHistory ? (
              <div className="p-4 space-y-2">
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} className="h-14 rounded bg-[#242424] animate-pulse" />
                ))}
              </div>
            ) : filteredShopList.length === 0 ? (
              <div className="p-6 text-xs text-[#8A8380] text-center">
                No se encontraron consolidaciones de Tienda para este filtro.
              </div>
            ) : (
              <div className="divide-y divide-[#E9E2D6]/10 max-h-[580px] overflow-y-auto">
                {filteredShopList.map((item) => {
                  const isSelected = selectedShopItem?.key === item.key;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => setSelectedShopKey(item.key)}
                      className={`w-full text-left px-4 py-3.5 transition-colors ${
                        isSelected
                          ? 'bg-[#9B1B30]/20 text-[#FFFBF2]'
                          : 'hover:bg-[#222222]/70 text-[#E9E2D6]'
                      }`}
                    >
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-sm font-semibold text-[#FFFBF2] tabular-nums">
                          {item.displayDate}
                        </span>
                        <span className="text-sm font-bold text-[#E3B87C] tabular-nums">
                          {formatCup(item.totalSalesCup)}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#8A8380] mt-0.5 truncate">
                        {item.source === 'ADMIN' ? 'Dueño/Admin' : 'Dependiente'} ·{' '}
                        {item.responsibleName} · {item.operationsCount} ventas
                      </p>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Detalle de la consolidación de Tienda seleccionada */}
          <div className="lg:col-span-8 rounded-xl border border-[#E9E2D6]/15 bg-[#181818] divide-y divide-[#E9E2D6]/10">
            {!selectedShopItem ? (
              <div className="p-10 text-center text-xs text-[#8A8380]">
                Selecciona una consolidación de Tienda para consultar el desglose de ventas, productos e inventario.
              </div>
            ) : (
              <>
                <div className="p-5 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
                  <div className="space-y-1">
                    <p className="text-xs text-[#E3B87C] font-medium">
                      {selectedShopItem.sourceLabel} · Tienda
                    </p>
                    <h3 className="font-serif text-2xl font-bold text-[#FFFBF2] tabular-nums">
                      Jornada {selectedShopItem.displayDate}
                    </h3>
                    <p className="text-xs text-[#8A8380]">
                      Responsable: {selectedShopItem.responsibleName} · Consolidado:{' '}
                      {formatDateTimeHavana(selectedShopItem.consolidatedAt)}
                    </p>
                  </div>
                  <div className="text-left sm:text-right tabular-nums">
                    <p className="text-[11px] text-[#8A8380]">Total vendido</p>
                    <p className="font-serif text-3xl font-bold text-[#FFFBF2]">
                      {formatCup(selectedShopItem.totalSalesCup)}
                    </p>
                  </div>
                </div>

                {/* Tabs de detalle Tienda */}
                <div className="px-5 py-3 flex items-center gap-1.5 overflow-x-auto bg-[#141414]">
                  {(
                    [
                      { id: 'resumen', label: 'Resumen y Cuadre' },
                      {
                        id: 'productos',
                        label: `Productos (${selectedShopProducts.length})`,
                      },
                      {
                        id: 'ipv',
                        label: `IPV (${(selectedShopItem.ownerRecord?.ipvRows || selectedShopItem.depRecord?.ipvRows || []).length})`,
                      },
                      {
                        id: 'ventas',
                        label: `Ventas (${(selectedShopItem.ownerRecord?.sales || selectedShopItem.depRecord?.sales || []).length})`,
                      },
                    ] as const
                  ).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setShopDetailTab(t.id)}
                      className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                        shopDetailTab === t.id
                          ? 'bg-[#9B1B30] text-[#FFFBF2]'
                          : 'text-[#E9E2D6]/70 hover:text-[#FFFBF2]'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>

                {shopDetailTab === 'resumen' && (
                  <div className="p-5 space-y-6">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 tabular-nums">
                      <div>
                        <p className="text-[11px] text-[#8A8380]">Efectivo</p>
                        <p className="text-lg font-bold text-emerald-400 mt-0.5">
                          {formatCup(
                            selectedShopItem.cashSalesCup +
                              selectedShopItem.mixedCashPortionCup
                          )}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] text-[#8A8380]">Transferencia</p>
                        <p className="text-lg font-bold text-[#E3B87C] mt-0.5">
                          {formatCup(
                            selectedShopItem.transferSalesCup +
                              selectedShopItem.mixedTransferPortionCup
                          )}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] text-[#8A8380]">Operaciones</p>
                        <p className="text-lg font-bold text-[#FFFBF2] mt-0.5">
                          {selectedShopItem.operationsCount}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] text-[#8A8380]">Ticket promedio</p>
                        <p className="text-lg font-bold text-[#FFFBF2] mt-0.5">
                          {formatCup(selectedShopItem.averagePerOperationCup)}
                        </p>
                      </div>
                    </div>

                    {/* Cuadre de caja de Tienda (si existe en consolidación de dueño o shop_cash_reconciliations) */}
                    {(selectedShopItem.ownerRecord || selectedShopReconciliation) && (
                      <div className="pt-4 border-t border-[#E9E2D6]/10 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h4 className="text-sm font-semibold text-[#FFFBF2]">
                            Cuadre de caja de Tienda
                          </h4>
                          {(() => {
                            const rawStatus =
                              selectedShopReconciliation?.resultStatus ||
                              selectedShopItem.ownerRecord?.reconciliationResult;
                            const st = translateReconciliationStatus(rawStatus);
                            const color =
                              st.tone === 'emerald'
                                ? 'text-emerald-400'
                                : st.tone === 'amber'
                                  ? 'text-amber-400'
                                  : 'text-rose-400';
                            return (
                              <span className={`text-xs font-semibold ${color}`}>
                                {st.label}
                              </span>
                            );
                          })()}
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs tabular-nums">
                          <div>
                            <p className="text-[#8A8380]">Efectivo esperado</p>
                            <p className="text-sm font-semibold text-[#FFFBF2] mt-0.5">
                              {formatCup(
                                selectedShopReconciliation?.expectedCashCup ??
                                  selectedShopItem.ownerRecord?.expectedCashCup ??
                                  0
                              )}
                            </p>
                          </div>
                          <div>
                            <p className="text-[#8A8380]">Efectivo contado</p>
                            <p className="text-sm font-semibold text-[#FFFBF2] mt-0.5">
                              {formatCup(
                                selectedShopReconciliation?.countedCashCup ??
                                  selectedShopItem.ownerRecord?.countedCashCup ??
                                  0
                              )}
                            </p>
                          </div>
                          <div>
                            <p className="text-[#8A8380]">Transf. verificada</p>
                            <p className="text-sm font-semibold text-[#E3B87C] mt-0.5">
                              {formatCup(
                                selectedShopReconciliation?.verifiedTransferCup ??
                                  selectedShopItem.ownerRecord?.verifiedTransferCup ??
                                  0
                              )}
                            </p>
                          </div>
                          <div>
                            <p className="text-[#8A8380]">Diferencia total</p>
                            {(() => {
                              const diff =
                                selectedShopReconciliation?.totalDifferenceCup ??
                                selectedShopItem.ownerRecord?.totalDifferenceCup ??
                                0;
                              return (
                                <p
                                  className={`text-sm font-semibold mt-0.5 ${
                                    diff === 0 ? 'text-emerald-400' : 'text-rose-400'
                                  }`}
                                >
                                  {formatCup(diff)}
                                </p>
                              );
                            })()}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {shopDetailTab === 'productos' && (
                  <div className="p-5 space-y-3">
                    <h4 className="text-sm font-semibold text-[#FFFBF2]">
                      Productos vendidos en la jornada ({selectedShopProducts.length})
                    </h4>
                    {selectedShopProducts.length === 0 ? (
                      <p className="text-xs text-[#8A8380] py-4">
                        No hay desglose de productos en esta consolidación.
                      </p>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse">
                          <thead>
                            <tr className="border-b border-[#E9E2D6]/12 text-[11px] text-[#8A8380]">
                              <th className="py-2 pr-3 font-medium">Producto</th>
                              <th className="py-2 px-2 text-right font-medium">Cantidad</th>
                              <th className="py-2 pl-2 text-right font-medium">Total</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#E9E2D6]/8 text-xs">
                            {selectedShopProducts.map((p) => (
                              <tr key={p.key} className="hover:bg-[#222222]/60">
                                <td className="py-2.5 pr-3">
                                  <span className="text-[#FFFBF2] font-medium block">
                                    {p.name}
                                  </span>
                                  {p.code && (
                                    <span className="text-[11px] font-mono text-[#8A8380]">
                                      {p.code}
                                    </span>
                                  )}
                                </td>
                                <td className="py-2.5 px-2 text-right text-[#E9E2D6] tabular-nums">
                                  {formatQty(p.quantity)}
                                </td>
                                <td className="py-2.5 pl-2 text-right font-semibold text-[#FFFBF2] tabular-nums whitespace-nowrap">
                                  {formatCup(p.totalCup)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}

                {shopDetailTab === 'ipv' && (
                  <div className="p-5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="text-sm font-semibold text-[#FFFBF2]">
                        Control de Inventario IPV ({selectedShopIpvRows.length} mostrados)
                      </h4>
                      <button
                        type="button"
                        onClick={() => setIpvOnlyMoved((v) => !v)}
                        className="px-3 py-1 rounded-lg border border-[#E9E2D6]/20 bg-[#121212] hover:bg-[#222222] text-xs text-[#E9E2D6] transition-colors whitespace-nowrap shrink-0"
                      >
                        {ipvOnlyMoved ? 'Ver todo el catálogo' : 'Solo con movimiento'}
                      </button>
                    </div>
                    {selectedShopIpvRows.length === 0 ? (
                      <p className="text-xs text-[#8A8380] py-4">
                        No hay movimientos de inventario en esta vista IPV.
                      </p>
                    ) : (
                      <div className="overflow-x-auto max-h-[440px]">
                        <table className="w-full text-left border-collapse">
                          <thead>
                            <tr className="border-b border-[#E9E2D6]/12 text-[11px] text-[#8A8380]">
                              <th className="py-2 pr-3 font-medium">Producto</th>
                              <th className="py-2 px-2 text-right font-medium">Ini.</th>
                              <th className="py-2 px-2 text-right font-medium">Vend.</th>
                              <th className="py-2 px-2 text-right font-medium">Final</th>
                              <th className="py-2 pl-2 text-right font-medium">Dif.</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#E9E2D6]/8 text-xs tabular-nums">
                            {selectedShopIpvRows.map((row, idx) => {
                              const diff = safeNumber(row.discrepancy);
                              return (
                                <tr key={row.productId || idx} className="hover:bg-[#222222]/60">
                                  <td className="py-2 pr-3 text-[#FFFBF2] font-medium">
                                    {row.productName}
                                  </td>
                                  <td className="py-2 px-2 text-right text-[#E9E2D6]/75">
                                    {formatQty(row.initialStock)}
                                  </td>
                                  <td className="py-2 px-2 text-right text-[#E3B87C] font-medium">
                                    {formatQty(row.quantitySold)}
                                  </td>
                                  <td className="py-2 px-2 text-right text-[#FFFBF2]">
                                    {formatQty(row.finalStock)}
                                  </td>
                                  <td
                                    className={`py-2 pl-2 text-right font-semibold ${
                                      diff === 0 ? 'text-emerald-400' : 'text-rose-400'
                                    }`}
                                  >
                                    {diff > 0 ? `+${formatQty(diff)}` : formatQty(diff)}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}

                {shopDetailTab === 'ventas' && (
                  <div className="p-5 space-y-3">
                    <h4 className="text-sm font-semibold text-[#FFFBF2]">
                      Operaciones POS archivadas
                    </h4>
                    {(() => {
                      const rawSales =
                        selectedShopItem.ownerRecord?.sales ||
                        selectedShopItem.depRecord?.sales ||
                        [];
                      if (rawSales.length === 0) {
                        return (
                          <p className="text-xs text-[#8A8380] py-4">
                            No hay ventas individuales archivadas en este registro.
                          </p>
                        );
                      }
                      return (
                        <div className="overflow-x-auto max-h-[440px]">
                          <table className="w-full text-left border-collapse">
                            <thead>
                              <tr className="border-b border-[#E9E2D6]/12 text-[11px] text-[#8A8380]">
                                <th className="py-2 pr-3 font-medium">Hora</th>
                                <th className="py-2 px-2 font-medium">Artículos</th>
                                <th className="py-2 px-2 font-medium">Método</th>
                                <th className="py-2 px-2 font-medium">Vendedor</th>
                                <th className="py-2 pl-2 text-right font-medium">Total</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#E9E2D6]/8 text-xs">
                              {rawSales.map((sale) => (
                                <tr key={sale.id} className="hover:bg-[#222222]/60">
                                  <td className="py-2.5 pr-3 text-[#8A8380] tabular-nums whitespace-nowrap">
                                    {formatTimeHavana(sale.timestamp)}
                                  </td>
                                  <td className="py-2.5 px-2 text-[#FFFBF2]">
                                    {(sale.items || [])
                                      .map((it) => `${formatQty(it.quantity)}× ${it.productName}`)
                                      .join(', ')}
                                  </td>
                                  <td className="py-2.5 px-2 text-[#E3B87C] whitespace-nowrap">
                                    {normalizeTextKey(sale.paymentMethod)}
                                  </td>
                                  <td className="py-2.5 px-2 text-[#E9E2D6]/75">
                                    {sale.userName}
                                  </td>
                                  <td className="py-2.5 pl-2 text-right font-semibold text-[#FFFBF2] tabular-nums whitespace-nowrap">
                                    {formatCup(sale.totalCup)}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      );
                    })()}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
