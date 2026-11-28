import React, { useEffect, useMemo, useState } from 'react';
import {
  CalendarCheck2,
  Clock,
  Download,
  Lock,
  Play,
  RefreshCw,
  RotateCcw,
} from 'lucide-react';
import { collection, getDocs, query, where } from 'firebase/firestore';
import { useInventory } from '../contexts/InventoryContext';
import { db } from '../lib/firebase';
import {
  exportToExcel,
  formatCurrency,
  formatDateTime,
  formatPeriodLabel,
  formatQty,
  getPeriodKey,
  getPreviousPeriodKey,
} from '../lib/formatters';
import { hasPermission } from '../lib/permissions';
import { reopenMonthlyClosing, runMonthlyClosing } from '../services/inventoryService';
import { MonthlySnapshotRecord } from '../types/inventory';

export const MonthlyClosingPage: React.FC = () => {
  const { closings, userProfile, settings, pushToast } = useInventory();

  const isAdmin = hasPermission(userProfile, 'monthly_closing.manage');
  const isSuperAdmin = userProfile?.role === 'super_admin';

  const currentPeriod = getPeriodKey();
  const prevPeriod = getPreviousPeriodKey(currentPeriod);

  const [targetPeriod, setTargetPeriod] = useState(currentPeriod);
  const [executing, setExecuting] = useState(false);
  const [progressText, setProgressText] = useState('');

  const [inspectPeriod, setInspectPeriod] = useState(currentPeriod);
  const [snapshots, setSnapshots] = useState<MonthlySnapshotRecord[]>([]);
  const [loadingSnapshots, setLoadingSnapshots] = useState(false);

  const targetClosing = useMemo(
    () => closings.find((c) => c.periodKey === targetPeriod),
    [closings, targetPeriod]
  );

  useEffect(() => {
    const loadSnapshots = async () => {
      setLoadingSnapshots(true);
      try {
        const snap = await getDocs(
          query(collection(db, 'monthly_snapshots'), where('periodKey', '==', inspectPeriod))
        );
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<MonthlySnapshotRecord, 'id'>),
        }));
        list.sort((a, b) => a.partCode.localeCompare(b.partCode));
        setSnapshots(list);
      } finally {
        setLoadingSnapshots(false);
      }
    };
    loadSnapshots();
  }, [inspectPeriod, closings]);

  const handleRunClosing = async () => {
    if (!userProfile) return;
    setExecuting(true);
    setProgressText('กำลังเริ่มต้นปิดยอด...');
    try {
      const result = await runMonthlyClosing(targetPeriod, userProfile, (msg) =>
        setProgressText(msg)
      );
      setInspectPeriod(targetPeriod);
      pushToast({
        type: 'success',
        title: `ปิดยอดงวด ${targetPeriod} สำเร็จ`,
        message: `บันทึก Snapshot ${result.totalPartsCount || 0} รายการ และล็อกงวดบัญชีแล้ว`,
      });
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'ปิดยอดรายเดือนไม่สำเร็จ',
        message: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setExecuting(false);
      setProgressText('');
    }
  };

  const handleReopen = async (periodKey: string) => {
    if (!userProfile) return;
    try {
      await reopenMonthlyClosing(periodKey, 'Super Admin emergency reopen', userProfile);
      pushToast({ type: 'info', title: `เปิดงวด ${periodKey} ใหม่เรียบร้อย` });
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'เปิดงวดไม่สำเร็จ',
        message: err instanceof Error ? err.message : String(err),
      });
    }
  };

  const exportSnapshotExcel = () => {
    const rows = snapshots.map((s) => ({
      งวดเดือน: s.periodKey,
      รหัสสินค้า: s.partCode,
      ชื่ออะไหล่: s.partName,
      คลัง: s.warehouseCode,
      จุดเก็บ: s.locationCode,
      ยอดยกมา: s.openingQty,
      รับเข้า: s.inQty,
      เบิกออก: s.outQty,
      ปรับเพิ่ม: s.adjInQty,
      ปรับลด: s.adjOutQty,
      ยอดคงเหลือปลายเดือน: s.closingQty,
      มูลค่าปลายเดือน: s.closingValue,
    }));
    exportToExcel(rows, `monthly-snapshot-${inspectPeriod}`, inspectPeriod);
  };

  return (
    <div className="space-y-6">
      {/* Formula & Scheduler Overview */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-[#E9E2F5]/65 border border-[#DDD3EE] rounded-2xl p-6 space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#333547] text-white flex items-center justify-center shrink-0">
              <CalendarCheck2 className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-[#333547]">
                ระบบปิดยอดบัญชีสต๊อกและยกยอดรายเดือน (Monthly Closing)
              </h2>
              <p className="text-xs text-[#666980]">
                Idempotent Snapshot แยกตามสินค้า คลัง และจุดจัดเก็บ พร้อมป้องกันการแก้ไขงวดที่ปิดแล้ว
              </p>
            </div>
          </div>

          <div className="bg-white border border-[#E8E5F1] rounded-xl p-4">
            <div className="text-xs font-medium text-[#666980] mb-1">สูตรคำนวณมาตรฐานบัญชีคลัง</div>
            <div className="text-sm sm:text-base font-semibold text-[#333547]">
              ยอดยกมาต้นเดือน + รับเข้า − เบิกออก + ปรับเพิ่ม − ปรับลด = ยอดคงเหลือปลายเดือน
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs text-[#5B468A]">
            <Clock className="w-4 h-4 shrink-0" />
            <span>
              กำหนดการทำงานอัตโนมัติ (Cloud Scheduler): วันที่ {settings.autoCloseDay} ของทุกเดือน เวลา{' '}
              {settings.autoCloseTime} น. (Asia/Bangkok)
            </span>
          </div>
        </div>

        {/* Manual Trigger Card */}
        <div className="lg:col-span-5 bg-white border border-[#E8E5F1] rounded-2xl p-6 flex flex-col justify-between space-y-4">
          <div>
            <h3 className="text-base font-semibold text-[#333547]">สั่งปิดยอดประจำเดือนด้วยตนเอง</h3>
            <p className="text-xs text-[#666980] mt-1">
              ระบบจะตรวจ Idempotency Key ป้องกันการปิดซ้ำ และสร้าง Snapshot ยกยอดไปงวดถัดไป
            </p>
          </div>

          <div className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-[#333547] mb-1">เลือกงวดเดือน (YYYY-MM)</label>
              <div className="flex gap-2">
                <input
                  type="month"
                  value={targetPeriod}
                  onChange={(e) => setTargetPeriod(e.target.value)}
                  className="flex-1 h-10 px-3 rounded-xl border border-[#E8E5F1] font-mono text-sm"
                />
                <button
                  type="button"
                  onClick={() => setTargetPeriod(prevPeriod)}
                  className="px-3 h-10 rounded-xl border border-[#E8E5F1] text-xs text-[#666980] hover:bg-[#F8F7FC]"
                >
                  เดือนก่อน ({prevPeriod})
                </button>
              </div>
            </div>

            {targetClosing && (
              <div className="p-3 rounded-xl bg-[#F8F7FC] border border-[#E8E5F1] text-xs flex items-center justify-between">
                <span>สถานะงวด {targetPeriod}:</span>
                <span
                  className={`font-semibold ${
                    targetClosing.status === 'completed'
                      ? 'text-[#1F6B52]'
                      : targetClosing.status === 'failed'
                        ? 'text-[#943B52]'
                        : 'text-[#8A5A19]'
                  }`}
                >
                  {targetClosing.status === 'completed'
                    ? 'Completed (ปิดยอดแล้ว)'
                    : targetClosing.status === 'failed'
                      ? `Failed (Retry ${targetClosing.retryCount})`
                      : targetClosing.status}
                </span>
              </div>
            )}

            {progressText && (
              <div className="text-xs text-[#5B468A] font-medium">{progressText}</div>
            )}

            {isAdmin ? (
              <button
                type="button"
                disabled={executing || targetClosing?.status === 'completed'}
                onClick={handleRunClosing}
                className="w-full h-11 px-5 rounded-xl bg-[#333547] text-white text-sm font-semibold hover:bg-[#464961] disabled:opacity-40 inline-flex items-center justify-center gap-2"
              >
                {targetClosing?.status === 'failed' ? (
                  <RefreshCw className="w-4 h-4" />
                ) : targetClosing?.status === 'completed' ? (
                  <Lock className="w-4 h-4" />
                ) : (
                  <Play className="w-4 h-4" />
                )}
                <span>
                  {executing
                    ? 'กำลังปิดยอดและสร้าง Snapshot...'
                    : targetClosing?.status === 'completed'
                      ? 'งวดนี้ปิดยอดสมบูรณ์แล้ว'
                      : targetClosing?.status === 'failed'
                        ? 'Retry ปิดยอดอีกครั้ง'
                        : `ยืนยันปิดยอดงวด ${targetPeriod}`}
                </span>
              </button>
            ) : (
              <div className="text-xs text-[#666980] bg-[#F8F7FC] p-3 rounded-xl">
                เฉพาะ Admin หรือ Super Admin เท่านั้นที่สามารถสั่งปิดยอดได้
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Closing History */}
      <div className="bg-white border border-[#E8E5F1] rounded-2xl p-5 sm:p-6">
        <h3 className="text-base font-semibold text-[#333547] mb-4">ประวัติการปิดยอดรายเดือน</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-[#E8E5F1] text-xs text-[#666980]">
                <th className="py-2.5 pr-3">งวดเดือน</th>
                <th className="py-2.5 px-3">สถานะ</th>
                <th className="py-2.5 px-3 text-right">จำนวน SKUs</th>
                <th className="py-2.5 px-3 text-right">รับเข้า</th>
                <th className="py-2.5 px-3 text-right">เบิกออก</th>
                <th className="py-2.5 px-3 text-right">คงเหลือปลายงวด</th>
                <th className="py-2.5 px-3 text-right">มูลค่าปลายงวด</th>
                <th className="py-2.5 px-3">ผู้ดำเนินการ</th>
                <th className="py-2.5 pl-3 text-right">จัดการ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8E5F1]">
              {closings.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-xs text-[#666980]">
                    ยังไม่มีประวัติการปิดยอด สามารถกด "ยืนยันปิดยอด" ด้านบนเพื่อสร้าง Snapshot แรก
                  </td>
                </tr>
              ) : (
                closings.map((c) => (
                  <tr key={c.id} className="hover:bg-[#F8F7FC]">
                    <td className="py-2.5 pr-3 font-mono font-semibold text-[#333547]">
                      {c.periodKey}{' '}
                      <span className="font-sans font-normal text-xs text-[#666980]">
                        ({formatPeriodLabel(c.periodKey, settings.dateCalendar)})
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-xs font-semibold">
                      {c.status === 'completed' ? (
                        <span className="text-[#1F6B52]">Completed</span>
                      ) : c.status === 'failed' ? (
                        <span className="text-[#943B52]">Failed</span>
                      ) : c.status === 'processing' ? (
                        <span className="text-[#2B5B84]">Processing</span>
                      ) : (
                        <span className="text-[#8A5A19]">Open</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                      {c.totalPartsCount ?? '-'}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#1F6B52]">
                      +{formatQty(c.totalInQty)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#943B52]">
                      -{formatQty(c.totalOutQty)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold">
                      {formatQty(c.totalClosingQty)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold">
                      {formatCurrency(c.totalClosingValue)}
                    </td>
                    <td className="py-2.5 px-3 text-xs text-[#666980]">
                      <div>{c.closedByName || '-'}</div>
                      {c.closedAt && (
                        <div>{formatDateTime(c.closedAt, settings.dateCalendar)}</div>
                      )}
                    </td>
                    <td className="py-2.5 pl-3 text-right whitespace-nowrap space-x-2">
                      <button
                        type="button"
                        onClick={() => setInspectPeriod(c.periodKey)}
                        className="text-xs font-medium text-[#5B468A] hover:underline"
                      >
                        ดู Snapshot
                      </button>
                      {isSuperAdmin && c.status === 'completed' && (
                        <button
                          type="button"
                          onClick={() => handleReopen(c.periodKey)}
                          className="inline-flex items-center gap-1 text-xs text-[#8A5A19] hover:underline"
                        >
                          <RotateCcw className="w-3 h-3" />
                          เปิดงวดใหม่
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Snapshot Detail Inspector */}
      <div className="bg-white border border-[#E8E5F1] rounded-2xl p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <div>
            <h3 className="text-base font-semibold text-[#333547]">
              รายละเอียด Monthly Snapshot งวด {inspectPeriod}
            </h3>
            <p className="text-xs text-[#666980]">
              แสดงยอดยกมา รับเข้า เบิกออก ปรับปรุง และยอดคงเหลือปลายเดือนแยกตามสินค้าและคลัง
            </p>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="month"
              value={inspectPeriod}
              onChange={(e) => setInspectPeriod(e.target.value)}
              className="h-9 px-3 rounded-xl border border-[#E8E5F1] font-mono text-xs"
            />
            {snapshots.length > 0 && (
              <button
                type="button"
                onClick={exportSnapshotExcel}
                className="h-9 px-3.5 rounded-xl bg-[#DDEFE8] text-[#1F6B52] text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                Export Snapshot
              </button>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-[#E8E5F1] text-xs text-[#666980]">
                <th className="py-2.5 pr-3">รหัส</th>
                <th className="py-2.5 px-3">ชื่ออะไหล่</th>
                <th className="py-2.5 px-3">คลัง/จุด</th>
                <th className="py-2.5 px-3 text-right">ยกมา</th>
                <th className="py-2.5 px-3 text-right">รับเข้า</th>
                <th className="py-2.5 px-3 text-right">เบิกออก</th>
                <th className="py-2.5 px-3 text-right">ปรับ(+/-)</th>
                <th className="py-2.5 px-3 text-right">ปลายเดือน</th>
                <th className="py-2.5 pl-3 text-right">มูลค่า</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8E5F1]">
              {loadingSnapshots ? (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-xs text-[#666980]">
                    กำลังโหลด Snapshot...
                  </td>
                </tr>
              ) : snapshots.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-xs text-[#666980]">
                    ยังไม่มี Snapshot สำหรับงวด {inspectPeriod}
                  </td>
                </tr>
              ) : (
                snapshots.slice(0, 120).map((s) => (
                  <tr key={s.id} className="hover:bg-[#F8F7FC]">
                    <td className="py-2 pr-3 font-mono text-xs text-[#5B468A]">{s.partCode}</td>
                    <td className="py-2 px-3 max-w-[220px] truncate">{s.partName}</td>
                    <td className="py-2 px-3 font-mono text-xs">
                      {s.warehouseCode}/{s.locationCode}
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums">
                      {formatQty(s.openingQty)}
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums text-[#1F6B52]">
                      +{formatQty(s.inQty)}
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums text-[#943B52]">
                      -{formatQty(s.outQty)}
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums text-xs">
                      +{formatQty(s.adjInQty)} / -{formatQty(s.adjOutQty)}
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold">
                      {formatQty(s.closingQty)}
                    </td>
                    <td className="py-2 pl-3 text-right font-mono tabular-nums">
                      {formatCurrency(s.closingValue)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
