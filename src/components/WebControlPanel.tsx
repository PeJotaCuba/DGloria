import React, { useMemo, useState } from 'react';
import { useQuery } from 'convex/react';
import {
  Activity,
  History,
  Lock,
  ShoppingBag,
  UtensilsCrossed,
} from 'lucide-react';
import type { WebAuthUser } from '../hooks/useWebAuth';
import {
  controlQueries,
  type CashierConsolidationRecord,
  type CashReconciliationRecord,
  type KitchenConsolidationRecord,
  type MenuCategoryRecord,
  type MenuItemRecord,
  type PaymentRequestRecord,
  type RestaurantOrderRecord,
  type RestaurantPaymentRecord,
  type ShopCashReconciliationRecord,
  type ShopDependienteConsolidationRecord,
  type ShopOwnerConsolidationRecord,
  type ShopProductRecord,
  type ShopSaleRecord,
  type ShopShiftRecord,
  type WaiterConsolidationRecord,
} from '../lib/convexControlRefs';
import {
  asArray,
  buildStationResolverContext,
  formatDateToHavanaIso,
  getTodayHavanaDateStr,
  safeNumber,
} from '../utils/controlMetrics';
import { ControlErrorBoundary } from './control/ControlErrorBoundary';
import {
  ControlLiveOverview,
  type LiveScopeMode,
} from './control/ControlLiveOverview';
import {
  ControlHistoryView,
  type HistoryModuleTab,
} from './control/ControlHistoryView';

interface WebControlPanelProps {
  sessionToken: string;
  dvcCode: string;
  user: WebAuthUser;
}

type ControlViewTab = 'overview' | 'bar' | 'tienda' | 'history';

const AUTHORIZED_CONTROL_ROLES = new Set(['ADMIN_GENERAL', 'DUENO']);

export function isControlAuthorizedRole(role?: string | null): boolean {
  return Boolean(role && AUTHORIZED_CONTROL_ROLES.has(role));
}

function getTodayHavanaBoundsMs(todayIso: string): {
  startMs: number;
  endMs: number;
} {
  const parts = todayIso.split('-').map((p) => Number(p));
  if (parts.length === 3 && parts.every((n) => Number.isFinite(n))) {
    const [year, month, day] = parts;
    // Ventana amplia que cubre UTC-4 (EDT) y UTC-5 (EST) para el día de La Habana
    const startMs = Date.UTC(year, month - 1, day, 3, 0, 0, 0);
    const endMs = Date.UTC(year, month - 1, day + 1, 7, 0, 0, 0);
    return { startMs, endMs };
  }
  const now = Date.now();
  return {
    startMs: now - 24 * 60 * 60 * 1000,
    endMs: now + 6 * 60 * 60 * 1000,
  };
}

interface ControlLiveContainerProps {
  scope: LiveScopeMode;
  sessionToken: string;
  userId: string;
  onNavigateScope: (
    next: LiveScopeMode | 'history_bar' | 'history_tienda'
  ) => void;
}

const ControlLiveContainer: React.FC<ControlLiveContainerProps> = ({
  scope,
  sessionToken,
  userId,
  onNavigateScope,
}) => {
  const todayHavana = useMemo(() => getTodayHavanaDateStr(), []);
  const todayBounds = useMemo(
    () => getTodayHavanaBoundsMs(todayHavana),
    [todayHavana]
  );

  // === Bar-Terraza / Restaurante (consultas reactivas de solo lectura) ===
  const barShiftStatus = useQuery(controlQueries.getShiftStatusDetails, {});
  const schedule = useQuery(controlQueries.getSchedule, {});
  const menuCategoriesRaw = useQuery(controlQueries.listMenuCategories, {});
  const menuItemsRaw = useQuery(controlQueries.listMenuItems, {});

  const activeBarJornadaId: string | undefined =
    barShiftStatus?.activeShift?.id || undefined;
  const isBarShiftResolved = barShiftStatus !== undefined;

  const barOrdersRaw = useQuery(
    controlQueries.listOrders,
    activeBarJornadaId
      ? {
          jornadaId: activeBarJornadaId,
          limit: 300,
          sessionToken,
        }
      : isBarShiftResolved
      ? {
          activeOnly: true,
          limit: 120,
          sessionToken,
        }
      : 'skip'
  );

  const barPaymentsRaw = useQuery(
    controlQueries.listPayments,
    activeBarJornadaId
      ? {
          jornadaId: activeBarJornadaId,
          includeConsolidated: true,
        }
      : isBarShiftResolved
      ? {
          startTime: todayBounds.startMs,
          endTime: todayBounds.endMs,
          includeConsolidated: true,
        }
      : 'skip'
  );

  const barPaymentRequestsRaw = useQuery(
    controlQueries.listPaymentRequests,
    activeBarJornadaId
      ? {
          jornadaId: activeBarJornadaId,
          status: 'PENDIENTE',
        }
      : 'skip'
  );

  // === Tienda POS (consultas reactivas de solo lectura) ===
  const shopShiftStatus = useQuery(controlQueries.getShopShiftStatus, {});
  const activeShopShiftRaw = useQuery(controlQueries.getActiveShopShift, {});
  const shopProductsRaw = useQuery(controlQueries.listShopProducts, {
    activeOnly: true,
  });
  const exchangeRateRaw = useQuery(controlQueries.getLatestExchangeRate, {
    sourceCurrency: 'USD',
    targetCurrency: 'CUP',
  });

  const activeShopShift: ShopShiftRecord | null | undefined =
    activeShopShiftRaw === undefined
      ? undefined
      : (activeShopShiftRaw as ShopShiftRecord | null) ||
        (shopShiftStatus?.activeShift as ShopShiftRecord | null) ||
        null;

  const effectiveShopShiftId: string | undefined =
    activeShopShift?.id || shopShiftStatus?.activeShift?.id || undefined;
  const isShopShiftResolved =
    shopShiftStatus !== undefined && activeShopShiftRaw !== undefined;

  const shopSalesRaw = useQuery(
    controlQueries.listShopSales,
    effectiveShopShiftId
      ? {
          shiftId: effectiveShopShiftId,
          limit: 300,
          sessionToken,
          requestingUserId: userId,
        }
      : isShopShiftResolved
      ? {
          limit: 200,
          sessionToken,
          requestingUserId: userId,
        }
      : 'skip'
  );

  const stationResolver = useMemo(() => {
    const categories = asArray<MenuCategoryRecord>(menuCategoriesRaw);
    const items = asArray<MenuItemRecord>(menuItemsRaw);
    const cantinaCategories = Array.isArray(schedule?.cantinaCategories)
      ? (schedule.cantinaCategories as string[])
      : [];
    return buildStationResolverContext(categories, items, cantinaCategories);
  }, [menuCategoriesRaw, menuItemsRaw, schedule]);

  const barOrders = useMemo(() => {
    if (barOrdersRaw === undefined) return undefined;
    return asArray<RestaurantOrderRecord>(barOrdersRaw);
  }, [barOrdersRaw]);

  const barPayments = useMemo(() => {
    if (barPaymentsRaw === undefined) return undefined;
    const list = asArray<RestaurantPaymentRecord>(barPaymentsRaw);
    if (activeBarJornadaId) return list;
    return list.filter(
      (p) => formatDateToHavanaIso(p.timestamp) === todayHavana
    );
  }, [barPaymentsRaw, activeBarJornadaId, todayHavana]);

  const barPaymentRequests = useMemo(() => {
    if (!activeBarJornadaId) return [];
    if (barPaymentRequestsRaw === undefined) return undefined;
    return asArray<PaymentRequestRecord>(barPaymentRequestsRaw);
  }, [barPaymentRequestsRaw, activeBarJornadaId]);

  const todayShopDateStr =
    activeShopShift?.operationalDateStr ||
    shopShiftStatus?.activeShift?.operationalDateStr ||
    todayHavana;

  const todayShopSales = useMemo(() => {
    if (shopSalesRaw === undefined) return undefined;
    const list = asArray<ShopSaleRecord>(shopSalesRaw);
    if (effectiveShopShiftId) return list;
    return list.filter(
      (sale) =>
        sale.operationalDateStr === todayHavana ||
        formatDateToHavanaIso(sale.timestamp) === todayHavana
    );
  }, [shopSalesRaw, effectiveShopShiftId, todayHavana]);

  const shopProducts = useMemo(() => {
    if (shopProductsRaw === undefined) return undefined;
    return asArray<ShopProductRecord>(shopProductsRaw);
  }, [shopProductsRaw]);

  const usdToCupRate = safeNumber(exchangeRateRaw?.rate);

  return (
    <ControlLiveOverview
      scope={scope}
      onNavigateScope={onNavigateScope}
      barShiftStatus={barShiftStatus}
      barOrders={barOrders}
      barPayments={barPayments}
      barPaymentRequests={barPaymentRequests}
      stationResolver={stationResolver}
      shopShiftStatus={shopShiftStatus}
      activeShopShift={activeShopShift}
      todayShopSales={todayShopSales}
      todayShopDateStr={todayShopDateStr}
      shopProducts={shopProducts}
      usdToCupRate={usdToCupRate}
    />
  );
};

interface ControlHistoryContainerProps {
  initialModule: HistoryModuleTab;
  sessionToken: string;
  userId: string;
}

const ControlHistoryContainer: React.FC<ControlHistoryContainerProps> = ({
  initialModule,
  sessionToken,
  userId,
}) => {
  // Catálogos para clasificar Cocina vs Barra y Cantina en histórico
  const schedule = useQuery(controlQueries.getSchedule, {});
  const menuCategoriesRaw = useQuery(controlQueries.listMenuCategories, {});
  const menuItemsRaw = useQuery(controlQueries.listMenuItems, {});

  // Histórico Bar-Terraza (consolidaciones de cajero, cuadres, meseros y cocina)
  const cashierRaw = useQuery(controlQueries.listCashierConsolidations, {
    sessionToken,
    userId,
    limit: 60,
  });
  const cashReconRaw = useQuery(controlQueries.listCashReconciliations, {
    sessionToken,
    userId,
    limit: 60,
  });
  const waiterRaw = useQuery(controlQueries.listWaiterConsolidations, {
    sessionToken,
    userId,
    limit: 60,
  });
  const kitchenRaw = useQuery(controlQueries.listKitchenConsolidations, {
    sessionToken,
    userId,
    limit: 60,
  });

  // Histórico Tienda (consolidaciones de dependiente, dueño/admin y cuadres)
  const shopDepRaw = useQuery(controlQueries.listShopDependienteConsolidations, {
    sessionToken,
    userId,
    limit: 60,
  });
  const shopOwnerRaw = useQuery(controlQueries.listShopOwnerConsolidations, {
    limit: 60,
  });
  const shopReconRaw = useQuery(controlQueries.listShopReconciliations, {
    limit: 60,
  });

  const stationResolver = useMemo(() => {
    const categories = asArray<MenuCategoryRecord>(menuCategoriesRaw);
    const items = asArray<MenuItemRecord>(menuItemsRaw);
    const cantinaCategories = Array.isArray(schedule?.cantinaCategories)
      ? (schedule.cantinaCategories as string[])
      : [];
    return buildStationResolverContext(categories, items, cantinaCategories);
  }, [menuCategoriesRaw, menuItemsRaw, schedule]);

  const cashierConsolidations = useMemo(
    () =>
      cashierRaw === undefined
        ? undefined
        : asArray<CashierConsolidationRecord>(cashierRaw),
    [cashierRaw]
  );
  const cashReconciliations = useMemo(
    () =>
      cashReconRaw === undefined
        ? undefined
        : asArray<CashReconciliationRecord>(cashReconRaw),
    [cashReconRaw]
  );
  const waiterConsolidations = useMemo(
    () =>
      waiterRaw === undefined
        ? undefined
        : asArray<WaiterConsolidationRecord>(waiterRaw),
    [waiterRaw]
  );
  const kitchenConsolidations = useMemo(
    () =>
      kitchenRaw === undefined
        ? undefined
        : asArray<KitchenConsolidationRecord>(kitchenRaw),
    [kitchenRaw]
  );
  const shopDependienteConsolidations = useMemo(
    () =>
      shopDepRaw === undefined
        ? undefined
        : asArray<ShopDependienteConsolidationRecord>(shopDepRaw),
    [shopDepRaw]
  );
  const shopOwnerConsolidations = useMemo(
    () =>
      shopOwnerRaw === undefined
        ? undefined
        : asArray<ShopOwnerConsolidationRecord>(shopOwnerRaw),
    [shopOwnerRaw]
  );
  const shopReconciliations = useMemo(
    () =>
      shopReconRaw === undefined
        ? undefined
        : asArray<ShopCashReconciliationRecord>(shopReconRaw),
    [shopReconRaw]
  );

  return (
    <ControlHistoryView
      initialModule={initialModule}
      cashierConsolidations={cashierConsolidations}
      cashReconciliations={cashReconciliations}
      waiterConsolidations={waiterConsolidations}
      kitchenConsolidations={kitchenConsolidations}
      stationResolver={stationResolver}
      shopDependienteConsolidations={shopDependienteConsolidations}
      shopOwnerConsolidations={shopOwnerConsolidations}
      shopReconciliations={shopReconciliations}
    />
  );
};

export const WebControlPanel: React.FC<WebControlPanelProps> = ({
  sessionToken,
  user,
}) => {
  const [activeView, setActiveView] = useState<ControlViewTab>('overview');
  const [historyInitialModule, setHistoryInitialModule] =
    useState<HistoryModuleTab>('bar');

  const isAuthorized = isControlAuthorizedRole(user?.role);

  if (!isAuthorized || !sessionToken) {
    return (
      <div className="max-w-xl mx-auto rounded-xl border border-[#E9E2D6]/15 bg-[#181818] p-8 text-center space-y-3">
        <Lock className="w-7 h-7 text-[#E3B87C] mx-auto" />
        <h2 className="font-serif text-xl font-bold text-[#FFFBF2]">
          Acceso restringido
        </h2>
        <p className="text-xs text-[#E9E2D6]/75 leading-relaxed">
          El apartado de Control está disponible exclusivamente para las cuentas
          con rol de Administrador General o Dueño.
        </p>
      </div>
    );
  }

  const handleNavigateScope = (
    next: LiveScopeMode | 'history_bar' | 'history_tienda'
  ) => {
    if (next === 'history_bar') {
      setHistoryInitialModule('bar');
      setActiveView('history');
      return;
    }
    if (next === 'history_tienda') {
      setHistoryInitialModule('tienda');
      setActiveView('history');
      return;
    }
    setActiveView(next);
  };

  return (
    <div className="space-y-5">
      {/* Encabezado ejecutivo + sub-navegación limpia en una sola línea */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-[#E9E2D6]/12 pb-4">
        <div className="space-y-1 min-w-0">
          <h2 className="font-serif text-2xl sm:text-[26px] font-bold text-[#FFFBF2] tracking-tight">
            Panel de Control Operativo
          </h2>
          <p className="text-xs text-[#E9E2D6]/65">
            Solo lectura · Actualización en tiempo real de Bar-Terraza y Tienda ·
            Sin modificación de registros
          </p>
        </div>

        <nav
          aria-label="Secciones de Control"
          className="flex items-center gap-1 bg-[#181818] p-1 rounded-lg border border-[#E9E2D6]/15 overflow-x-auto max-w-full shrink-0"
        >
          <button
            type="button"
            onClick={() => setActiveView('overview')}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
              activeView === 'overview'
                ? 'bg-[#9B1B30] text-[#FFFBF2]'
                : 'text-[#E9E2D6]/75 hover:text-[#FFFBF2] hover:bg-[#242424]'
            }`}
          >
            <Activity size={13} />
            <span>Resumen en Vivo</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveView('bar')}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
              activeView === 'bar'
                ? 'bg-[#9B1B30] text-[#FFFBF2]'
                : 'text-[#E9E2D6]/75 hover:text-[#FFFBF2] hover:bg-[#242424]'
            }`}
          >
            <UtensilsCrossed size={13} />
            <span>Bar-Terraza</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveView('tienda')}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
              activeView === 'tienda'
                ? 'bg-[#9B1B30] text-[#FFFBF2]'
                : 'text-[#E9E2D6]/75 hover:text-[#FFFBF2] hover:bg-[#242424]'
            }`}
          >
            <ShoppingBag size={13} />
            <span>Tienda</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveView('history')}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
              activeView === 'history'
                ? 'bg-[#9B1B30] text-[#FFFBF2]'
                : 'text-[#E9E2D6]/75 hover:text-[#FFFBF2] hover:bg-[#242424]'
            }`}
          >
            <History size={13} />
            <span>Histórico</span>
          </button>
        </nav>
      </div>

      {/* Contenido reactivo aislado con ErrorBoundary */}
      {activeView === 'history' ? (
        <ControlErrorBoundary sectionName="el histórico de consolidaciones">
          <ControlHistoryContainer
            initialModule={historyInitialModule}
            sessionToken={sessionToken}
            userId={user.id}
          />
        </ControlErrorBoundary>
      ) : (
        <ControlErrorBoundary sectionName="el panel de ventas en tiempo real">
          <ControlLiveContainer
            scope={activeView}
            sessionToken={sessionToken}
            userId={user.id}
            onNavigateScope={handleNavigateScope}
          />
        </ControlErrorBoundary>
      )}
    </div>
  );
};
