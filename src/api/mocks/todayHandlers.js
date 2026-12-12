import { http, HttpResponse } from 'msw';
import { mockAuthProblem, sessionCookieName } from './authHandlers.js';

const jsonHeaders = { 'Cache-Control': 'no-store' };

export const emptyToday = {
  businessDate: '2026-12-11',
  businessTimeZone: 'Europe/Kyiv',
  alertsCount: 0,
  summary: {
    expiringTodayCount: 0,
    useFirstCount: 0,
    lowStockCount: 0,
    totalProductsCount: 25,
  },
  expiringToday: [],
  useFirst: [],
  lowStock: [],
};

export const populatedToday = {
  businessDate: '2026-12-11',
  businessTimeZone: 'Europe/Kyiv',
  updatedAt: '2026-12-11T08:30:00+02:00',
  alertsCount: 5,
  summary: {
    expiringTodayCount: 2,
    useFirstCount: 1,
    lowStockCount: 2,
    totalProductsCount: 25,
  },
  expiringToday: [
    {
      productId: 11,
      productName: 'Молоко пастеризоване',
      batchId: 101,
      remainingQuantity: 4,
      unit: 'L',
      receivedDate: '2026-12-01',
      expiryDate: '2026-12-11',
      daysOverdue: 0,
    },
    {
      productId: 12,
      productName: 'Сир твердий',
      batchId: 102,
      remainingQuantity: 2.5,
      unit: 'KG',
      receivedDate: '2026-11-20',
      expiryDate: '2026-12-09',
      daysOverdue: 2,
    },
  ],
  useFirst: [
    {
      productId: 13,
      productName: 'Йогурт натуральний',
      batchId: 103,
      atRiskQuantity: 1,
      batchRemainingQuantity: 6,
      unit: 'PCS',
      expiryDate: '2026-12-12',
    },
  ],
  lowStock: [
    {
      productId: 14,
      productName: 'Борошно пшеничне',
      unit: 'KG',
      status: 'CRITICAL',
      daysRemaining: 1,
      recommendedOrderQuantity: 20,
    },
    {
      productId: 15,
      productName: 'Цукор білий',
      unit: 'KG',
      status: 'LOW',
      recommendedOrderQuantity: 10,
    },
  ],
  purchaseBanner: {
    suppliersCount: 2,
    itemsCount: 5,
    urgentNotice: {
      productId: 14,
      productName: 'Борошно пшеничне',
      supplierDeliveryDays: 3,
      daysRemaining: 1,
    },
  },
  consumptionChart: {
    productId: 14,
    productName: 'Борошно пшеничне',
    unit: 'KG',
    average7Days: 2,
    points: [
      { date: '2026-11-27', usedQuantity: 2 },
      { date: '2026-11-28', usedQuantity: 1.5 },
      { date: '2026-11-29', usedQuantity: 2 },
      { date: '2026-11-30', usedQuantity: 2.5 },
      { date: '2026-12-01', usedQuantity: 2 },
      { date: '2026-12-02', usedQuantity: 1 },
      { date: '2026-12-03', usedQuantity: 2.5 },
      { date: '2026-12-04', usedQuantity: 3 },
      { date: '2026-12-05', usedQuantity: 1.5 },
      { date: '2026-12-06', usedQuantity: 2 },
      { date: '2026-12-07', usedQuantity: 2.5 },
      { date: '2026-12-08', usedQuantity: 2 },
      { date: '2026-12-09', usedQuantity: 1.5 },
      { date: '2026-12-10', usedQuantity: 2 },
    ],
  },
};

function serviceError() {
  return HttpResponse.json(
    {
      type: 'about:blank',
      status: 500,
      title: 'Internal Server Error',
      code: 'INTERNAL_ERROR',
    },
    {
      status: 500,
      headers: {
        ...jsonHeaders,
        'Content-Type': 'application/problem+json',
      },
    },
  );
}

function employeeSnapshot(payload) {
  const snapshot = globalThis.structuredClone(payload);
  delete snapshot.purchaseBanner;
  for (const alert of snapshot.lowStock) {
    delete alert.recommendedOrderQuantity;
  }
  return snapshot;
}

export function createTodayHandlers(
  scenario,
  {
    origin = '',
    response = 'populated',
    serviceErrorFailures = 0,
    inventory,
  } = {},
) {
  let failuresLeft = serviceErrorFailures;
  return [
    http.get(`${origin}/api/today`, ({ cookies }) => {
      const sessionId = cookies[sessionCookieName];
      const session = scenario.discover(sessionId);
      if (!session) return mockAuthProblem('SESSION_REQUIRED');
      if (response === 'forbidden') return mockAuthProblem('FORBIDDEN');
      if (failuresLeft > 0) {
        failuresLeft -= 1;
        return serviceError();
      }
      const base = inventory
        ? inventory.today
        : response === 'empty'
          ? emptyToday
          : populatedToday;
      const payload =
        session.account.role === 'Employee'
          ? employeeSnapshot(base)
          : globalThis.structuredClone(base);
      scenario.refreshActivity(sessionId);
      return HttpResponse.json(payload, { headers: jsonHeaders });
    }),
  ];
}
