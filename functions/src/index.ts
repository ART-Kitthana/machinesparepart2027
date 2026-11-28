import { onSchedule } from 'firebase-functions/v2/scheduler';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import * as admin from 'firebase-admin';

admin.initializeApp();
const db = admin.firestore();

function getPreviousMonthKey(now: Date): string {
  const bangkok = new Date(now.toLocaleString('en-US', { timeZone: 'Asia/Bangkok' }));
  let year = bangkok.getFullYear();
  let month = bangkok.getMonth(); // 0-indexed current month -> equals previous month 1-indexed
  if (month === 0) {
    month = 12;
    year -= 1;
  }
  return `${year}-${String(month).padStart(2, '0')}`;
}

async function executeClosingForPeriod(periodKey: string, actorUid: string, actorName: string) {
  const closingRef = db.collection('monthly_closings').doc(periodKey);
  const idempotencyKey = `CF_CLOSE_${periodKey}_${Date.now()}`;
  const now = new Date().toISOString();

  await db.runTransaction(async (tx) => {
    const snap = await tx.get(closingRef);
    if (snap.exists && snap.data()?.status === 'completed') {
      throw new HttpsError('already-exists', `Period ${periodKey} is already closed.`);
    }
    const retryCount = snap.exists ? (snap.data()?.retryCount || 0) + 1 : 0;
    tx.set(closingRef, {
      periodKey,
      idempotencyKey,
      status: 'processing',
      retryCount,
      updatedAt: now,
    });
  });

  try {
    const [balancesSnap, txSnap] = await Promise.all([
      db.collection('stock_balances').get(),
      db.collection('stock_transactions').where('periodKey', '==', periodKey).get(),
    ]);

    const aggMap = new Map<string, { inQty: number; outQty: number; adjInQty: number; adjOutQty: number }>();
    txSnap.forEach((docSnap) => {
      const t = docSnap.data();
      const key = `${t.partId}__${t.warehouseCode}__${t.locationCode}`;
      const agg = aggMap.get(key) || { inQty: 0, outQty: 0, adjInQty: 0, adjOutQty: 0 };
      if (t.txType === 'IN' || t.txType === 'TRANSFER_IN') agg.inQty += Number(t.qty || 0);
      if (t.txType === 'OUT' || t.txType === 'TRANSFER_OUT') agg.outQty += Number(t.qty || 0);
      if (t.txType === 'ADJUST_IN') agg.adjInQty += Number(t.qty || 0);
      if (t.txType === 'ADJUST_OUT') agg.adjOutQty += Number(t.qty || 0);
      aggMap.set(key, agg);
    });

    const batch = db.batch();
    let totalClosingQty = 0;
    let totalClosingValue = 0;

    balancesSnap.forEach((bDoc) => {
      const b = bDoc.data();
      const key = `${b.partId}__${b.warehouseCode}__${b.locationCode}`;
      const agg = aggMap.get(key) || { inQty: 0, outQty: 0, adjInQty: 0, adjOutQty: 0 };
      const net = agg.inQty - agg.outQty + agg.adjInQty - agg.adjOutQty;
      const openingQty = Math.max(0, Number(b.onHand || 0) - net);
      const closingQty = Math.max(0, openingQty + net);
      const closingValue = closingQty * Number(b.unitPrice || 0);
      totalClosingQty += closingQty;
      totalClosingValue += closingValue;

      const snapRef = db.collection('monthly_snapshots').doc(`${periodKey}__${key}`);
      batch.set(snapRef, {
        periodKey,
        partId: b.partId,
        partCode: b.partCode,
        partName: b.partName,
        warehouseCode: b.warehouseCode,
        locationCode: b.locationCode,
        openingQty,
        inQty: agg.inQty,
        outQty: agg.outQty,
        adjInQty: agg.adjInQty,
        adjOutQty: agg.adjOutQty,
        closingQty,
        closingValue,
        createdAt: now,
      });
    });

    batch.set(closingRef, {
      periodKey,
      idempotencyKey,
      status: 'completed',
      totalPartsCount: balancesSnap.size,
      totalClosingQty,
      totalClosingValue,
      retryCount: 0,
      closedBy: actorUid,
      closedByName: actorName,
      closedAt: now,
      updatedAt: now,
    });

    await batch.commit();
    return { status: 'completed', count: balancesSnap.size };
  } catch (error) {
    await closingRef.set(
      {
        periodKey,
        idempotencyKey,
        status: 'failed',
        lastError: error instanceof Error ? error.message : String(error),
        updatedAt: new Date().toISOString(),
      },
      { merge: true }
    );
    throw error;
  }
}

// Scheduled on 1st of every month at 00:05 Asia/Bangkok
export const scheduledMonthlyClosing = onSchedule(
  {
    schedule: '5 0 1 * *',
    timeZone: 'Asia/Bangkok',
    retryCount: 3,
  },
  async () => {
    const periodKey = getPreviousMonthKey(new Date());
    await executeClosingForPeriod(periodKey, 'SYSTEM_SCHEDULER', 'Cloud Scheduler (Asia/Bangkok)');
  }
);

export const manualMonthlyClosing = onCall(async (request) => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Authentication required');
  }
  const periodKey = String(request.data?.periodKey || '');
  if (!/^\d{4}-\d{2}$/.test(periodKey)) {
    throw new HttpsError('invalid-argument', 'Invalid periodKey format YYYY-MM');
  }
  return executeClosingForPeriod(periodKey, request.auth.uid, request.auth.token.email || 'Admin');
});
