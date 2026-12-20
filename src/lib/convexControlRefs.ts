import { makeFunctionReference } from 'convex/server';

/**
 * Referencias de SOLO LECTURA (queries) hacia el backend oficial de Convex.
 * Ninguna operación de este módulo modifica, inserta ni elimina documentos.
 */
export const controlQueries = {
  // === Bar-Terraza / Restaurante (Tiempo Real) ===
  getShiftStatusDetails: makeFunctionReference<'query'>(
    'shift:getShiftStatusDetails'
  ),
  getSchedule: makeFunctionReference<'query'>('shift:getSchedule'),
  listMenuCategories: makeFunctionReference<'query'>(
    'restaurant:listMenuCategories'
  ),
  listMenuItems: makeFunctionReference<'query'>('restaurant:listMenuItems'),
  listOrders: makeFunctionReference<'query'>('restaurant:listOrders'),
  listPayments: makeFunctionReference<'query'>('restaurant:listPayments'),
  listPaymentRequests: makeFunctionReference<'query'>(
    'restaurant:listPaymentRequests'
  ),

  // === Bar-Terraza / Restaurante (Histórico de Consolidaciones y Cuadres) ===
  listCashierConsolidations: makeFunctionReference<'query'>(
    'restaurant:listCashierConsolidations'
  ),
  listCashReconciliations: makeFunctionReference<'query'>(
    'shift:listCashReconciliations'
  ),
  listWaiterConsolidations: makeFunctionReference<'query'>(
    'restaurant:listWaiterConsolidations'
  ),
  listKitchenConsolidations: makeFunctionReference<'query'>(
    'restaurant:listKitchenConsolidations'
  ),

  // === Tienda (Tiempo Real) ===
  getShopShiftStatus: makeFunctionReference<'query'>(
    'shopShift:getShopShiftStatus'
  ),
  getActiveShopShift: makeFunctionReference<'query'>('shop:getActiveShift'),
  listShopShifts: makeFunctionReference<'query'>('shop:listShifts'),
  listShopSales: makeFunctionReference<'query'>('shop:listSales'),
  listShopProducts: makeFunctionReference<'query'>('shop:listProducts'),
  getLatestExchangeRate: makeFunctionReference<'query'>(
    'exchange:getLatestRate'
  ),

  // === Tienda (Histórico de Consolidaciones y Cuadres) ===
  listShopDependienteConsolidations: makeFunctionReference<'query'>(
    'shopDependienteConsolidation:list'
  ),
  listShopOwnerConsolidations: makeFunctionReference<'query'>(
    'shopConsolidation:list'
  ),
  listShopReconciliations: makeFunctionReference<'query'>(
    'shopReconciliation:list'
  ),
} as const;

// ==========================================
// TIPOS ESTRUCTURALES DE SOLO LECTURA
// ==========================================

export type StationBucket = 'COCINA' | 'BAR';

export interface MenuCategoryRecord {
  id?: string;
  name: string;
  normalizedKey?: string;
  station?: string;
  belongsToCantina?: boolean;
  active?: boolean;
}

export interface MenuItemRecord {
  id: string;
  code?: string;
  name: string;
  category: string;
  priceCup?: number;
  available?: boolean;
}

export interface RestaurantOrderItemRecord {
  id?: string;
  menuItemId?: string;
  itemName: string;
  quantity: number;
  unitPriceCup?: number;
  subtotalCup: number;
  notes?: string;
  station?: string;
  category?: string;
  status?: string;
  cookUserName?: string;
}

export interface RestaurantOrderRecord {
  _id?: string;
  id: string;
  orderNumber: number;
  tableId?: string;
  tableName: string;
  waiterId?: string;
  waiterName: string;
  createdAt: number;
  updatedAt?: number;
  status: string;
  totalCup: number;
  generalNotes?: string;
  paymentMethod?: string;
  paidAt?: number;
  cashierUserName?: string;
  cookUserName?: string;
  jornadaId?: string;
  isConsolidated?: boolean;
  items: RestaurantOrderItemRecord[];
  postPaymentAdjustments?: any[];
}

export interface RestaurantPaymentItemRecord {
  id?: string;
  menuItemId?: string;
  itemName?: string;
  quantity?: number;
  unitPriceCup?: number;
  subtotalCup?: number;
  allocatedAmountCup?: number;
  station?: string;
  category?: string;
}

export interface RestaurantPaymentRecord {
  _id?: string;
  id: string;
  orderId?: string;
  orderIds?: string[];
  orderNumber?: number;
  tableName?: string;
  amount: number;
  method?: 'EFECTIVO' | 'TRANSFERENCIA' | 'MIXTO' | string;
  mixedCash?: number;
  mixedTransfer?: number;
  cashierUserId?: string;
  cashierUserName?: string;
  timestamp: number;
  type?: 'ORDER_PAYMENT' | 'DIRECT_BAR_SALE' | 'DIRECT_KITCHEN_SALE' | string;
  isJoint?: boolean;
  isPartial?: boolean;
  isConsolidated?: boolean;
  jornadaId?: string;
  items?: RestaurantPaymentItemRecord[];
  requestSnapshot?: {
    requestType?: string;
    station?: string;
    waiterName?: string;
  };
}

export interface PaymentRequestRecord {
  _id?: string;
  id: string;
  orderNumber?: number;
  tableName: string;
  station?: string;
  requestType?: string;
  amountRequested: number;
  requestedAmount?: number;
  waiterName?: string;
  requestedAt: number;
  status: string;
  items?: Array<{
    id?: string;
    itemName: string;
    quantity: number;
    subtotalCup: number;
  }>;
}

export interface CashierConsolidationRecord {
  _id?: string;
  id: string;
  jornadaId: string;
  dateStr: string;
  consolidatedAt: number;
  periodStart?: number;
  periodEnd?: number;
  cashierUserId?: string;
  cashierUserName: string;
  cashierRole?: string;
  totalOrdersPaid: number;
  totalAmountPaid: number;
  totalCashCup: number;
  totalTransferCup: number;
  totalOtherCup?: number;
  totalOrdersPending?: number;
  totalAmountPending?: number;
  totalOrdersCancelled?: number;
  totalAmountCancelled?: number;
  totalCashInCup?: number;
  totalCashOutCup?: number;
  integrityStatus?: string;
  ordersPaid?: RestaurantOrderRecord[];
  pendingOrders?: RestaurantOrderRecord[];
  cancelledOrders?: RestaurantOrderRecord[];
  payments?: RestaurantPaymentRecord[];
  notes?: string;
}

export interface CashReconciliationRecord {
  _id?: string;
  id: string;
  shiftId: string;
  dateStr: string;
  initialFloatCup?: number;
  expectedCashCup: number;
  countedCashCup: number;
  cashInCup?: number;
  cashOutCup?: number;
  differenceCup: number;
  nonCashTotalCup?: number;
  resultStatus: string;
  confirmedByUserName?: string;
  confirmedAt?: number;
  notes?: string;
  kitchenCollectedCup?: number;
  barCollectedCup?: number;
  cantinaCollectedCup?: number;
  cantinaPaymentCup?: number;
  cookPaymentCup?: number;
  cantinaCategories?: string[];
  unclassifiedCollectedCup?: number;
}

export interface WaiterConsolidationRecord {
  _id?: string;
  id: string;
  jornadaId: string;
  dateStr: string;
  consolidatedAt: number;
  waiterUserName: string;
  totalOrders: number;
  totalAmount: number;
  totalKitchenItems?: number;
  totalBartenderItems?: number;
  totalPaidOrders?: number;
  totalCancelledOrders?: number;
  itemsSummary?: Array<{
    menuItemId?: string;
    itemName: string;
    destination?: string;
    quantity: number;
    totalCup: number;
  }>;
  orders?: RestaurantOrderRecord[];
}

export interface KitchenConsolidationRecord {
  _id?: string;
  id: string;
  jornadaId: string;
  dateStr: string;
  consolidatedAt: number;
  cookUserName: string;
  totalOrdersReceived: number;
  totalAmountReceived: number;
  totalOrdersDelivered: number;
  totalAmountDelivered: number;
  collectedNormalFlowCup?: number;
  collectedDirectKitchenCup?: number;
  aggregatedDishes?: Array<{
    menuItemId?: string;
    itemName: string;
    quantity: number;
    totalCup: number;
  }>;
  collectedDishes?: Array<{
    menuItemId?: string;
    itemName: string;
    quantity: number;
    totalCup: number;
  }>;
}

export interface ShopProductRecord {
  _id?: string;
  id: string;
  code: string;
  name: string;
  category: string;
  unitOfMeasure: string;
  priceMode: 'FIXED_CUP' | 'USD_REFERENCE' | string;
  fixedPriceCup: number;
  referencePriceUsd: number;
  currentStock: number;
  minStockThreshold: number;
  active: boolean;
  updatedAt?: number;
}

export interface ShopShiftRecord {
  _id?: string;
  id: string;
  openedAt: number;
  closedAt?: number;
  openedByUserName?: string;
  closedByUserName?: string;
  isActive: boolean;
  operationalDateStr?: string;
  notes?: string;
}

export interface ShopSaleItemRecord {
  productId?: string;
  productCode?: string;
  productName: string;
  quantity: number;
  unitPriceCup: number;
  rateApplied?: number;
  subtotalCup: number;
}

export interface ShopSaleRecord {
  _id?: string;
  id: string;
  shiftId: string;
  operationalDateStr?: string;
  timestamp: number;
  userId?: string;
  userName: string;
  items: ShopSaleItemRecord[];
  totalCup: number;
  paymentMethod: 'EFECTIVO' | 'TRANSFERENCIA' | 'MIXTO' | string;
  cashAmountCup?: number;
  transferAmountCup?: number;
}

export interface ShopIpvRowRecord {
  productId?: string;
  productCode?: string;
  productName: string;
  unitOfMeasure?: string;
  initialStock: number;
  entries?: number;
  quantitySold: number;
  mermas?: number;
  regalias?: number;
  adjustments?: number;
  expectedStock: number;
  finalStock: number;
  discrepancy: number;
  hasDiscrepancy?: boolean;
  totalSalesCup?: number;
}

export interface ShopDependienteConsolidationRecord {
  _id?: string;
  id: string;
  shiftId: string;
  dateStr: string;
  consolidatedAt: number;
  openedAt?: number;
  periodStart?: number;
  periodEnd?: number;
  dependienteUserName: string;
  dependienteUsername?: string;
  consolidationScope?: string;
  operationsCount: number;
  totalSalesCup: number;
  averagePerOperationCup?: number;
  cashSalesCup: number;
  transferSalesCup: number;
  mixedSalesCup?: number;
  mixedCashPortionCup?: number;
  mixedTransferPortionCup?: number;
  soldItemsSummary?: Array<{
    productId?: string;
    productCode?: string;
    productName: string;
    unitOfMeasure?: string;
    quantitySold: number;
    unitPriceCup?: number;
    totalCup: number;
  }>;
  sales?: ShopSaleRecord[];
  ipvRows?: ShopIpvRowRecord[];
  status?: string;
}

export interface ShopOwnerConsolidationRecord {
  _id?: string;
  id: string;
  shiftId: string;
  dateStr: string;
  consolidatedAt: number;
  openedAt?: number;
  closedAt?: number;
  openedByUserName?: string;
  closedByUserName?: string;
  consolidatedByUserName?: string;
  operationsCount: number;
  totalSalesCup: number;
  averagePerOperationCup?: number;
  cashSalesCup: number;
  transferSalesCup: number;
  mixedSalesCup?: number;
  mixedCashPortionCup?: number;
  mixedTransferPortionCup?: number;
  expectedCashCup?: number;
  expectedTransferCup?: number;
  expectedTotalCup?: number;
  countedCashCup?: number;
  verifiedTransferCup?: number;
  receivedTotalCup?: number;
  cashDifferenceCup?: number;
  totalDifferenceCup?: number;
  reconciliationResult?: string;
  reconciliationNotes?: string;
  sales?: ShopSaleRecord[];
  ipvRows?: ShopIpvRowRecord[];
}

export interface ShopCashReconciliationRecord {
  _id?: string;
  id: string;
  shiftId: string;
  dateStr: string;
  expectedCashCup: number;
  expectedTransferCup: number;
  expectedTotalCup: number;
  countedCashCup: number;
  verifiedTransferCup: number;
  receivedTotalCup: number;
  cashDifferenceCup: number;
  transferDifferenceCup?: number;
  totalDifferenceCup: number;
  resultStatus: string;
  confirmedByUserName?: string;
  confirmedAt?: number;
  notes?: string;
}
