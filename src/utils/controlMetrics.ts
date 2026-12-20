import type {
  CashierConsolidationRecord,
  MenuCategoryRecord,
  MenuItemRecord,
  RestaurantOrderRecord,
  RestaurantPaymentRecord,
  ShopProductRecord,
  ShopSaleRecord,
  StationBucket,
  WaiterConsolidationRecord,
} from '../lib/convexControlRefs';

export const HAVANA_TIMEZONE = 'America/Havana';

const BAR_CATEGORIES_FALLBACK = new Set([
  'BEBIDAS',
  'BEBIDAS SIN ALCOHOL',
  'CAFES',
  'COCTELERIA',
  'OTROS',
  'BAR',
  'BARTENDER',
]);

export function normalizeTextKey(value?: string | null): string {
  if (!value) return '';
  return value
    .trim()
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[.,;:]+$/g, '')
    .trim();
}

export function asArray<T>(input: unknown): T[] {
  if (Array.isArray(input)) return input as T[];
  if (input && typeof input === 'object') {
    const obj = input as Record<string, unknown>;
    if (Array.isArray(obj.items)) return obj.items as T[];
    if (Array.isArray(obj.consolidations)) return obj.consolidations as T[];
    if (Array.isArray(obj.data)) return obj.data as T[];
    if (Array.isArray(obj.page)) return obj.page as T[];
  }
  return [];
}

export function safeNumber(val: unknown): number {
  const n = Number(val);
  return Number.isFinite(n) ? n : 0;
}

export function formatCup(amount: number): string {
  const rounded = Math.round(safeNumber(amount));
  return `${rounded.toLocaleString('es-ES')} CUP`;
}

export function formatQty(qty: number): string {
  const n = safeNumber(qty);
  if (Number.isInteger(n)) return n.toLocaleString('es-ES');
  return n.toLocaleString('es-ES', { maximumFractionDigits: 2 });
}

export function getTodayHavanaDateStr(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: HAVANA_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

export function formatDateToHavanaIso(timestamp?: number): string {
  if (!timestamp || !Number.isFinite(timestamp)) return '';
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: HAVANA_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(timestamp));
}

export function formatTimeHavana(timestamp?: number): string {
  if (!timestamp || !Number.isFinite(timestamp)) return '—';
  return new Intl.DateTimeFormat('es-ES', {
    timeZone: HAVANA_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(new Date(timestamp));
}

export function formatDateTimeHavana(timestamp?: number): string {
  if (!timestamp || !Number.isFinite(timestamp)) return '—';
  return new Intl.DateTimeFormat('es-ES', {
    timeZone: HAVANA_TIMEZONE,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(new Date(timestamp));
}

/**
 * Normaliza fechas en formato "YYYY-MM-DD" o "DD/MM/YYYY" a clave ordenable "YYYY-MM-DD"
 * y etiqueta legible "DD/MM/YYYY".
 */
export function parseFlexibleDateStr(dateStr?: string): {
  isoKey: string;
  display: string;
} {
  const clean = (dateStr || '').trim();
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(clean);
  if (isoMatch) {
    return {
      isoKey: `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`,
      display: `${isoMatch[3]}/${isoMatch[2]}/${isoMatch[1]}`,
    };
  }
  const dmyMatch = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(clean);
  if (dmyMatch) {
    return {
      isoKey: `${dmyMatch[3]}-${dmyMatch[2]}-${dmyMatch[1]}`,
      display: `${dmyMatch[1]}/${dmyMatch[2]}/${dmyMatch[3]}`,
    };
  }
  return { isoKey: clean, display: clean || '—' };
}

export interface StationResolverContext {
  categoryStationMap: Map<string, StationBucket>;
  cantinaCategorySet: Set<string>;
  menuItemCategoryMap: Map<string, string>;
  menuItemNameCategoryMap: Map<string, string>;
}

export function buildStationResolverContext(
  categories: MenuCategoryRecord[],
  menuItems: MenuItemRecord[],
  scheduleCantinaCategories?: string[]
): StationResolverContext {
  const categoryStationMap = new Map<string, StationBucket>();
  const cantinaCategorySet = new Set<string>();

  for (const cat of categories) {
    const key = normalizeTextKey(cat.normalizedKey || cat.name);
    if (!key) continue;
    const rawStation = normalizeTextKey(cat.station);
    const bucket: StationBucket =
      rawStation === 'BARTENDER' || rawStation === 'BAR' ? 'BAR' : 'COCINA';
    categoryStationMap.set(key, bucket);
    if (cat.belongsToCantina) {
      cantinaCategorySet.add(key);
    }
  }

  for (const catName of scheduleCantinaCategories || []) {
    const key = normalizeTextKey(catName);
    if (key) cantinaCategorySet.add(key);
  }

  if (cantinaCategorySet.size === 0) {
    cantinaCategorySet.add('COCTELERIA');
  }

  const menuItemCategoryMap = new Map<string, string>();
  const menuItemNameCategoryMap = new Map<string, string>();
  for (const item of menuItems) {
    if (item.id && item.category) {
      menuItemCategoryMap.set(item.id, item.category);
    }
    const normName = normalizeTextKey(item.name);
    if (normName && item.category) {
      menuItemNameCategoryMap.set(normName, item.category);
    }
  }

  return {
    categoryStationMap,
    cantinaCategorySet,
    menuItemCategoryMap,
    menuItemNameCategoryMap,
  };
}

export function resolveItemClassification(
  item: {
    station?: string;
    category?: string;
    menuItemId?: string;
    itemName?: string;
    destination?: string;
  },
  resolver: StationResolverContext,
  fallbackPaymentType?: string
): { station: StationBucket; category: string; isCantina: boolean } {
  const resolvedCategory =
    item.category ||
    (item.menuItemId ? resolver.menuItemCategoryMap.get(item.menuItemId) : undefined) ||
    (item.itemName
      ? resolver.menuItemNameCategoryMap.get(normalizeTextKey(item.itemName))
      : undefined) ||
    '';

  const normCategory = normalizeTextKey(resolvedCategory);
  const isCantina = Boolean(normCategory && resolver.cantinaCategorySet.has(normCategory));

  // 1. Estación o destino explícito en la línea
  const rawStation = normalizeTextKey(item.station || item.destination);
  if (rawStation === 'BARTENDER' || rawStation === 'BAR') {
    return { station: 'BAR', category: resolvedCategory, isCantina };
  }
  if (rawStation === 'COCINA') {
    return { station: 'COCINA', category: resolvedCategory, isCantina: false };
  }

  // 2. Tipo de venta directa en Caja
  const normType = normalizeTextKey(fallbackPaymentType);
  if (normType === 'DIRECT_BAR_SALE') {
    return { station: 'BAR', category: resolvedCategory, isCantina };
  }
  if (normType === 'DIRECT_KITCHEN_SALE') {
    return { station: 'COCINA', category: resolvedCategory, isCantina: false };
  }

  // 3. Mapeo oficial de menu_categories
  if (normCategory && resolver.categoryStationMap.has(normCategory)) {
    const station = resolver.categoryStationMap.get(normCategory)!;
    return {
      station,
      category: resolvedCategory,
      isCantina: station === 'BAR' && isCantina,
    };
  }

  // 4. Regla de respaldo oficial del negocio
  if (normCategory && BAR_CATEGORIES_FALLBACK.has(normCategory)) {
    return { station: 'BAR', category: resolvedCategory, isCantina };
  }

  return { station: 'COCINA', category: resolvedCategory, isCantina: false };
}

export interface AggregatedProductSummary {
  key: string;
  name: string;
  code?: string;
  category?: string;
  station?: StationBucket;
  isCantina?: boolean;
  quantity: number;
  totalCup: number;
  unitPriceCup?: number;
}

export interface RestaurantBreakdownResult {
  totalCollectedCup: number;
  cashCup: number;
  transferCup: number;
  mixedCount: number;
  paymentsCount: number;
  barCollectedCup: number;
  kitchenCollectedCup: number;
  cantinaCollectedCup: number;
  directBarCup: number;
  directKitchenCup: number;
  barProducts: AggregatedProductSummary[];
  kitchenProducts: AggregatedProductSummary[];
}

export function splitPaymentMethodAmounts(payment: {
  amount?: number;
  method?: string;
  mixedCash?: number;
  mixedTransfer?: number;
}): { cash: number; transfer: number; isMixed: boolean } {
  const amount = safeNumber(payment.amount);
  const method = normalizeTextKey(payment.method);
  if (method === 'TRANSFERENCIA') {
    return { cash: 0, transfer: amount, isMixed: false };
  }
  if (method === 'MIXTO') {
    const cash = safeNumber(payment.mixedCash);
    const transfer = safeNumber(payment.mixedTransfer);
    if (cash > 0 || transfer > 0) {
      return { cash, transfer, isMixed: true };
    }
    return { cash: amount, transfer: 0, isMixed: true };
  }
  return { cash: amount, transfer: 0, isMixed: false };
}

/**
 * Calcula el desglose real de ingresos y productos (Barra vs Cocina y Cantina)
 * a partir de los pagos registrados en restaurant_payments (o dentro de cashier_consolidations).
 */
export function computeRestaurantPaymentsBreakdown(
  payments: RestaurantPaymentRecord[],
  ordersLookup: RestaurantOrderRecord[],
  resolver: StationResolverContext
): RestaurantBreakdownResult {
  const ordersById = new Map<string, RestaurantOrderRecord>();
  for (const order of ordersLookup) {
    if (order.id) ordersById.set(order.id, order);
  }

  let totalCollectedCup = 0;
  let cashCup = 0;
  let transferCup = 0;
  let mixedCount = 0;
  let barCollectedCup = 0;
  let kitchenCollectedCup = 0;
  let cantinaCollectedCup = 0;
  let directBarCup = 0;
  let directKitchenCup = 0;

  const barMap = new Map<string, AggregatedProductSummary>();
  const kitchenMap = new Map<string, AggregatedProductSummary>();

  const addProduct = (
    station: StationBucket,
    name: string,
    qty: number,
    amountCup: number,
    category: string,
    isCantina: boolean,
    menuItemId?: string
  ) => {
    const targetMap = station === 'BAR' ? barMap : kitchenMap;
    const key = `${station}:${menuItemId || normalizeTextKey(name)}`;
    const existing = targetMap.get(key);
    if (existing) {
      existing.quantity += qty;
      existing.totalCup += amountCup;
      if (isCantina) existing.isCantina = true;
    } else {
      targetMap.set(key, {
        key,
        name: name || 'Artículo sin nombre',
        category,
        station,
        isCantina,
        quantity: qty,
        totalCup: amountCup,
      });
    }
  };

  for (const payment of payments) {
    const amount = safeNumber(payment.amount);
    totalCollectedCup += amount;
    const methodSplit = splitPaymentMethodAmounts(payment);
    cashCup += methodSplit.cash;
    transferCup += methodSplit.transfer;
    if (methodSplit.isMixed) mixedCount++;

    const payType = normalizeTextKey(payment.type);
    if (payType === 'DIRECT_BAR_SALE') directBarCup += amount;
    if (payType === 'DIRECT_KITCHEN_SALE') directKitchenCup += amount;

    const paymentItems = Array.isArray(payment.items) ? payment.items : [];

    if (paymentItems.length > 0) {
      let itemTotalSum = 0;
      const classified = paymentItems.map((it) => {
        const lineCup = safeNumber(it.allocatedAmountCup ?? it.subtotalCup);
        itemTotalSum += lineCup;
        const cls = resolveItemClassification(it, resolver, payment.type);
        return { it, lineCup, cls };
      });

      const scale =
        itemTotalSum > 0 && Math.abs(itemTotalSum - amount) > 1
          ? amount / itemTotalSum
          : 1;

      for (const { it, lineCup, cls } of classified) {
        const effectiveCup = lineCup * scale;
        const qty = safeNumber(it.quantity) || 1;
        if (cls.station === 'BAR') {
          barCollectedCup += effectiveCup;
          if (cls.isCantina) cantinaCollectedCup += effectiveCup;
        } else {
          kitchenCollectedCup += effectiveCup;
        }
        addProduct(
          cls.station,
          it.itemName || 'Artículo',
          qty,
          effectiveCup,
          cls.category,
          cls.isCantina,
          it.menuItemId
        );
      }
      continue;
    }

    // Respaldo: si el pago no incluye items[], intentar derivar desde las órdenes vinculadas
    const linkedIds = [
      ...(payment.orderId ? [payment.orderId] : []),
      ...(Array.isArray(payment.orderIds) ? payment.orderIds : []),
    ];
    const linkedItems = linkedIds.flatMap((oid) => ordersById.get(oid)?.items || []);

    if (linkedItems.length > 0) {
      let linkedSum = 0;
      const classified = linkedItems.map((it) => {
        const lineCup = safeNumber(it.subtotalCup);
        linkedSum += lineCup;
        const cls = resolveItemClassification(it, resolver, payment.type);
        return { it, lineCup, cls };
      });
      const scale = linkedSum > 0 ? amount / linkedSum : 1;

      for (const { it, lineCup, cls } of classified) {
        const effectiveCup = lineCup * scale;
        if (cls.station === 'BAR') {
          barCollectedCup += effectiveCup;
          if (cls.isCantina) cantinaCollectedCup += effectiveCup;
        } else {
          kitchenCollectedCup += effectiveCup;
        }
        addProduct(
          cls.station,
          it.itemName,
          safeNumber(it.quantity) || 1,
          effectiveCup,
          cls.category,
          cls.isCantina,
          it.menuItemId
        );
      }
      continue;
    }

    // Último respaldo por estación de solicitud o tipo de venta directa
    const reqStation = normalizeTextKey(payment.requestSnapshot?.station);
    if (payType === 'DIRECT_BAR_SALE' || reqStation === 'BARTENDER' || reqStation === 'BAR') {
      barCollectedCup += amount;
    } else {
      kitchenCollectedCup += amount;
    }
  }

  const sortDesc = (a: AggregatedProductSummary, b: AggregatedProductSummary) =>
    b.totalCup - a.totalCup || b.quantity - a.quantity;

  return {
    totalCollectedCup,
    cashCup,
    transferCup,
    mixedCount,
    paymentsCount: payments.length,
    barCollectedCup,
    kitchenCollectedCup,
    cantinaCollectedCup,
    directBarCup,
    directKitchenCup,
    barProducts: Array.from(barMap.values()).sort(sortDesc),
    kitchenProducts: Array.from(kitchenMap.values()).sort(sortDesc),
  };
}

/**
 * Calcula el desglose de comandas activas (en preparación / servidas / pendientes de cobro)
 * separando Barra vs Cocina.
 */
export function computeActiveOrdersSummary(
  orders: RestaurantOrderRecord[],
  resolver: StationResolverContext
) {
  let activeCount = 0;
  let pendingPaymentCount = 0;
  let paidOrdersCount = 0;
  let cancelledCount = 0;
  let activeUnpaidCup = 0;
  let activeBarCup = 0;
  let activeKitchenCup = 0;

  const activeBarItems = new Map<string, AggregatedProductSummary>();
  const activeKitchenItems = new Map<string, AggregatedProductSummary>();

  for (const order of orders) {
    const status = normalizeTextKey(order.status);
    if (status === 'CANCELADO') {
      cancelledCount++;
      continue;
    }
    if (status === 'PAGADO') {
      paidOrdersCount++;
      continue;
    }
    activeCount++;
    if (status === 'PENDIENTE_COBRO') pendingPaymentCount++;
    activeUnpaidCup += safeNumber(order.totalCup);

    for (const item of order.items || []) {
      if (normalizeTextKey(item.status) === 'CANCELADO') continue;
      const cls = resolveItemClassification(item, resolver);
      const sub = safeNumber(item.subtotalCup);
      const qty = safeNumber(item.quantity);
      if (cls.station === 'BAR') {
        activeBarCup += sub;
      } else {
        activeKitchenCup += sub;
      }
      const targetMap = cls.station === 'BAR' ? activeBarItems : activeKitchenItems;
      const key = `${cls.station}:${item.menuItemId || normalizeTextKey(item.itemName)}`;
      const prev = targetMap.get(key);
      if (prev) {
        prev.quantity += qty;
        prev.totalCup += sub;
      } else {
        targetMap.set(key, {
          key,
          name: item.itemName,
          category: cls.category,
          station: cls.station,
          isCantina: cls.isCantina,
          quantity: qty,
          totalCup: sub,
        });
      }
    }
  }

  return {
    activeCount,
    pendingPaymentCount,
    paidOrdersCount,
    cancelledCount,
    activeUnpaidCup,
    activeBarCup,
    activeKitchenCup,
    activeBarItems: Array.from(activeBarItems.values()).sort(
      (a, b) => b.totalCup - a.totalCup
    ),
    activeKitchenItems: Array.from(activeKitchenItems.values()).sort(
      (a, b) => b.totalCup - a.totalCup
    ),
  };
}

/**
 * Calcula el desglose histórico de una consolidación de cajero, usando payments[],
 * ordersPaid[] y (si aplica) las consolidaciones de dependiente de la misma jornada.
 */
export function computeCashierConsolidationBreakdown(
  consolidation: CashierConsolidationRecord,
  relatedWaiterConsolidations: WaiterConsolidationRecord[],
  resolver: StationResolverContext
): RestaurantBreakdownResult {
  const payments = Array.isArray(consolidation.payments) ? consolidation.payments : [];
  const ordersPaid = Array.isArray(consolidation.ordersPaid)
    ? consolidation.ordersPaid
    : [];

  if (payments.length > 0) {
    const result = computeRestaurantPaymentsBreakdown(payments, ordersPaid, resolver);
    // Respetar los totales oficiales registrados en la consolidación si difieren por redondeo
    return {
      ...result,
      totalCollectedCup: safeNumber(consolidation.totalAmountPaid) || result.totalCollectedCup,
      cashCup: safeNumber(consolidation.totalCashCup),
      transferCup: safeNumber(consolidation.totalTransferCup),
    };
  }

  // Respaldo si una consolidación antigua no guardó payments[] pero sí ordersPaid[] o waiter_consolidations
  const barMap = new Map<string, AggregatedProductSummary>();
  const kitchenMap = new Map<string, AggregatedProductSummary>();
  let barCollectedCup = 0;
  let kitchenCollectedCup = 0;
  let cantinaCollectedCup = 0;

  if (ordersPaid.length > 0) {
    for (const order of ordersPaid) {
      for (const item of order.items || []) {
        if (normalizeTextKey(item.status) === 'CANCELADO') continue;
        const cls = resolveItemClassification(item, resolver);
        const sub = safeNumber(item.subtotalCup);
        const qty = safeNumber(item.quantity);
        if (cls.station === 'BAR') {
          barCollectedCup += sub;
          if (cls.isCantina) cantinaCollectedCup += sub;
        } else {
          kitchenCollectedCup += sub;
        }
        const map = cls.station === 'BAR' ? barMap : kitchenMap;
        const key = `${cls.station}:${item.menuItemId || normalizeTextKey(item.itemName)}`;
        const prev = map.get(key);
        if (prev) {
          prev.quantity += qty;
          prev.totalCup += sub;
        } else {
          map.set(key, {
            key,
            name: item.itemName,
            category: cls.category,
            station: cls.station,
            isCantina: cls.isCantina,
            quantity: qty,
            totalCup: sub,
          });
        }
      }
    }
  } else {
    for (const wc of relatedWaiterConsolidations) {
      for (const item of wc.itemsSummary || []) {
        const cls = resolveItemClassification(
          { destination: item.destination, itemName: item.itemName, menuItemId: item.menuItemId },
          resolver
        );
        const sub = safeNumber(item.totalCup);
        const qty = safeNumber(item.quantity);
        if (cls.station === 'BAR') {
          barCollectedCup += sub;
          if (cls.isCantina) cantinaCollectedCup += sub;
        } else {
          kitchenCollectedCup += sub;
        }
        const map = cls.station === 'BAR' ? barMap : kitchenMap;
        const key = `${cls.station}:${item.menuItemId || normalizeTextKey(item.itemName)}`;
        const prev = map.get(key);
        if (prev) {
          prev.quantity += qty;
          prev.totalCup += sub;
        } else {
          map.set(key, {
            key,
            name: item.itemName,
            category: cls.category,
            station: cls.station,
            isCantina: cls.isCantina,
            quantity: qty,
            totalCup: sub,
          });
        }
      }
    }
  }

  return {
    totalCollectedCup: safeNumber(consolidation.totalAmountPaid),
    cashCup: safeNumber(consolidation.totalCashCup),
    transferCup: safeNumber(consolidation.totalTransferCup),
    mixedCount: 0,
    paymentsCount: safeNumber(consolidation.totalOrdersPaid),
    barCollectedCup,
    kitchenCollectedCup,
    cantinaCollectedCup,
    directBarCup: 0,
    directKitchenCup: 0,
    barProducts: Array.from(barMap.values()).sort((a, b) => b.totalCup - a.totalCup),
    kitchenProducts: Array.from(kitchenMap.values()).sort((a, b) => b.totalCup - a.totalCup),
  };
}

export interface ShopSalesBreakdownResult {
  totalSalesCup: number;
  cashCup: number;
  transferCup: number;
  mixedCount: number;
  operationsCount: number;
  averageTicketCup: number;
  totalUnitsSold: number;
  products: AggregatedProductSummary[];
}

export function computeShopSalesBreakdown(
  sales: ShopSaleRecord[]
): ShopSalesBreakdownResult {
  let totalSalesCup = 0;
  let cashCup = 0;
  let transferCup = 0;
  let mixedCount = 0;
  let totalUnitsSold = 0;

  const productMap = new Map<string, AggregatedProductSummary>();

  for (const sale of sales) {
    const total = safeNumber(sale.totalCup);
    totalSalesCup += total;
    const method = normalizeTextKey(sale.paymentMethod);

    if (method === 'TRANSFERENCIA') {
      transferCup += total;
    } else if (method === 'MIXTO') {
      mixedCount++;
      const c = safeNumber(sale.cashAmountCup);
      const t = safeNumber(sale.transferAmountCup);
      if (c > 0 || t > 0) {
        cashCup += c;
        transferCup += t;
      } else {
        cashCup += total;
      }
    } else {
      cashCup += total;
    }

    for (const item of sale.items || []) {
      const qty = safeNumber(item.quantity);
      const sub = safeNumber(item.subtotalCup);
      totalUnitsSold += qty;
      const key = item.productId || item.productCode || normalizeTextKey(item.productName);
      const existing = productMap.get(key);
      if (existing) {
        existing.quantity += qty;
        existing.totalCup += sub;
      } else {
        productMap.set(key, {
          key,
          code: item.productCode,
          name: item.productName,
          quantity: qty,
          totalCup: sub,
          unitPriceCup: safeNumber(item.unitPriceCup),
        });
      }
    }
  }

  return {
    totalSalesCup,
    cashCup,
    transferCup,
    mixedCount,
    operationsCount: sales.length,
    averageTicketCup: sales.length > 0 ? totalSalesCup / sales.length : 0,
    totalUnitsSold,
    products: Array.from(productMap.values()).sort(
      (a, b) => b.totalCup - a.totalCup || b.quantity - a.quantity
    ),
  };
}

export function getShopProductUnitPriceCup(
  product: ShopProductRecord,
  usdToCupRate: number
): number {
  if (product.priceMode === 'USD_REFERENCE' && usdToCupRate > 0) {
    return Math.round(safeNumber(product.referencePriceUsd) * usdToCupRate);
  }
  return safeNumber(product.fixedPriceCup);
}

export function translateOrderStatus(status?: string): {
  label: string;
  tone: 'emerald' | 'amber' | 'rose' | 'neutral';
} {
  switch (normalizeTextKey(status)) {
    case 'NUEVO':
      return { label: 'Nueva', tone: 'amber' };
    case 'EN_PREPARACION':
      return { label: 'En preparación', tone: 'amber' };
    case 'LISTO':
      return { label: 'Lista', tone: 'emerald' };
    case 'ENTREGADO':
    case 'SERVIDO':
      return { label: 'Servida en mesa', tone: 'neutral' };
    case 'PENDIENTE_COBRO':
      return { label: 'Pendiente de cobro', tone: 'amber' };
    case 'PAGADO':
      return { label: 'Pagada', tone: 'emerald' };
    case 'CANCELADO':
      return { label: 'Cancelada', tone: 'rose' };
    default:
      return { label: status || 'Desconocido', tone: 'neutral' };
  }
}

export function translateReconciliationStatus(status?: string): {
  label: string;
  tone: 'emerald' | 'amber' | 'rose';
} {
  const norm = normalizeTextKey(status);
  if (norm === 'CUADRADO' || norm === 'EXACTO' || norm === 'CONCILIADO') {
    return { label: 'Cuadrado', tone: 'emerald' };
  }
  if (norm === 'SOBRANTE') {
    return { label: 'Sobrante', tone: 'amber' };
  }
  if (norm.includes('FALTANTE') || norm.includes('DIFERENCIA')) {
    return { label: status || 'Con diferencia', tone: 'rose' };
  }
  return { label: status || 'Registrado', tone: 'amber' };
}
