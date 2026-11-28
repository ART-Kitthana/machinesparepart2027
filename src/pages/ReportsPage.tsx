import React, { useMemo, useState } from 'react';
import { Download, Printer } from 'lucide-react';
import { useInventory } from '../contexts/InventoryContext';
import {
  exportToCsv,
  exportToExcel,
  formatCurrency,
  formatDate,
  formatPeriodLabel,
  formatQty,
  getPeriodKey,
} from '../lib/formatters';
import { TxTypeText } from './DashboardPage';

type ReportTab = 'valuation' | 'receipts' | 'issues' | 'ledger';

export const ReportsPage: React.FC = () => {
  const { balances, receipts, issues, transactions, warehouses, settings } = useInventory();
  const [activeTab, setActiveTab] = useState<ReportTab>('valuation');
  const [periodFilter, setPeriodFilter] = useState(getPeriodKey());
  const [warehouseFilter, setWarehouseFilter] = useState('ALL');

  const periodOptions = useMemo(() => {
    const keys = new Set<string>([getPeriodKey()]);
    transactions.forEach((t) => keys.add(t.periodKey));
    return Array.from(keys).sort().reverse();
  }, [transactions]);

  const valuationRows = useMemo(
    () =>
      balances
        .filter((b) => warehouseFilter === 'ALL' || b.warehouseCode === warehouseFilter)
        .map((b) => ({
          partCode: b.partCode,
          partName: b.partName,
          categoryName: b.categoryName || '-',
          warehouse: `${b.warehouseCode}/${b.locationCode}`,
          onHand: b.onHand,
          unit: b.unit || 'ชิ้น',
          unitPrice: b.unitPrice,
          totalValue: Number((b.onHand * b.unitPrice).toFixed(2)),
        })),
    [balances, warehouseFilter]
  );

  const filteredReceipts = useMemo(
    () =>
      receipts.filter(
        (r) =>
          r.periodKey === periodFilter &&
          (warehouseFilter === 'ALL' || r.warehouseCode === warehouseFilter)
      ),
    [receipts, periodFilter, warehouseFilter]
  );

  const filteredIssues = useMemo(
    () =>
      issues.filter(
        (i) =>
          i.periodKey === periodFilter &&
          (warehouseFilter === 'ALL' || i.warehouseCode === warehouseFilter)
      ),
    [issues, periodFilter, warehouseFilter]
  );

  const filteredLedger = useMemo(
    () =>
      transactions.filter(
        (t) =>
          t.periodKey === periodFilter &&
          (warehouseFilter === 'ALL' || t.warehouseCode === warehouseFilter)
      ),
    [transactions, periodFilter, warehouseFilter]
  );

  const totalValuation = valuationRows.reduce((s, r) => s + r.totalValue, 0);

  const handleExport = (kind: 'excel' | 'csv') => {
    let rows: Record<string, unknown>[] = [];
    let name = `report-${activeTab}-${periodFilter}`;
    if (activeTab === 'valuation') {
      rows = valuationRows.map((r) => ({
        รหัสสินค้า: r.partCode,
        ชื่ออะไหล่: r.partName,
        หมวดหมู่: r.categoryName,
        คลังจุดเก็บ: r.warehouse,
        คงเหลือ: r.onHand,
        หน่วย: r.unit,
        ราคาต่อหน่วย: r.unitPrice,
        มูลค่ารวม: r.totalValue,
      }));
    } else if (activeTab === 'receipts') {
      rows = filteredReceipts.map((r) => ({
        เลขที่เอกสาร: r.docNo,
        วันที่รับเข้า: r.receiptDate,
        ผู้จำหน่าย: r.supplier,
        คลัง: `${r.warehouseCode}/${r.locationCode}`,
        จำนวนรายการ: r.items.length,
        มูลค่ารวม: r.totalAmount,
      }));
    } else if (activeTab === 'issues') {
      rows = filteredIssues.map((i) => ({
        เลขที่เอกสาร: i.docNo,
        วันที่เบิก: i.issueDate,
        ผู้เบิก: i.requesterName,
        แผนก: i.department,
        เครื่องจักร: i.machineName,
        สถานะ: i.status,
        มูลค่ารวม: i.totalAmount,
      }));
    } else {
      rows = filteredLedger.map((t) => ({
        วันที่: t.txDate,
        เลขที่เอกสาร: t.docNo,
        ประเภท: t.txType,
        รหัสสินค้า: t.partCode,
        ชื่ออะไหล่: t.partName,
        คลัง: `${t.warehouseCode}/${t.locationCode}`,
        จำนวน: t.qty,
        คงเหลือก่อน: t.balanceBefore,
        คงเหลือหลัง: t.balanceAfter,
      }));
    }

    if (kind === 'excel') exportToExcel(rows, name, 'Report');
    else exportToCsv(rows, name);
  };

  return (
    <div className="space-y-5">
      {/* Header & Controls */}
      <div className="no-print bg-white border border-[#E8E5F1] rounded-2xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1.5 bg-[#F8F7FC] p-1 rounded-xl border border-[#E8E5F1]">
          {(
            [
              { id: 'valuation', label: 'มูลค่าสต๊อกคงเหลือ' },
              { id: 'receipts', label: 'รายงานรับเข้า' },
              { id: 'issues', label: 'รายงานเบิกออก' },
              { id: 'ledger', label: 'ความเคลื่อนไหวรายเดือน' },
            ] as Array<{ id: ReportTab; label: string }>
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`px-3.5 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                activeTab === t.id
                  ? 'bg-white text-[#333547] shadow-xs'
                  : 'text-[#666980] hover:text-[#333547]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={periodFilter}
            onChange={(e) => setPeriodFilter(e.target.value)}
            className="h-9 px-3 rounded-xl border border-[#E8E5F1] bg-[#F8F7FC] text-xs"
          >
            {periodOptions.map((p) => (
              <option key={p} value={p}>
                {formatPeriodLabel(p, settings.dateCalendar)}
              </option>
            ))}
          </select>

          <select
            value={warehouseFilter}
            onChange={(e) => setWarehouseFilter(e.target.value)}
            className="h-9 px-3 rounded-xl border border-[#E8E5F1] bg-[#F8F7FC] text-xs"
          >
            <option value="ALL">ทุกคลังสินค้า</option>
            {warehouses.map((w) => (
              <option key={w.id} value={w.code}>
                คลัง {w.code}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => handleExport('excel')}
            className="h-9 px-3.5 rounded-xl bg-[#DDEFE8] text-[#1F6B52] text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            Excel
          </button>
          <button
            type="button"
            onClick={() => handleExport('csv')}
            className="h-9 px-3.5 rounded-xl border border-[#E8E5F1] bg-white text-[#333547] text-xs font-medium inline-flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="h-9 px-3.5 rounded-xl bg-[#333547] text-white text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Printer className="w-3.5 h-3.5" />
            PDF / พิมพ์
          </button>
        </div>
      </div>

      {/* Printable Report Surface */}
      <div className="print-full bg-white border border-[#E8E5F1] rounded-2xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-[#E8E5F1]">
          <div>
            <h2 className="text-lg font-bold text-[#333547]">
              {settings.companyName} —{' '}
              {activeTab === 'valuation'
                ? 'รายงานมูลค่าอะไหล่คงเหลือ'
                : activeTab === 'receipts'
                  ? 'รายงานรับเข้าอะไหล่'
                  : activeTab === 'issues'
                    ? 'รายงานเบิกออกตามเครื่องจักรและแผนก'
                    : 'รายงานความเคลื่อนไหวสต๊อกรายเดือน'}
            </h2>
            <p className="text-xs text-[#666980]">
              ประจำงวด {formatPeriodLabel(periodFilter, settings.dateCalendar)} · คลัง:{' '}
              {warehouseFilter === 'ALL' ? 'ทั้งหมด' : warehouseFilter}
            </p>
          </div>
          {activeTab === 'valuation' && (
            <div className="text-right">
              <div className="text-xs text-[#666980]">มูลค่าสต๊อกรวม</div>
              <div className="text-lg font-bold font-mono tabular-nums text-[#2B5B84]">
                {formatCurrency(totalValuation)}
              </div>
            </div>
          )}
        </div>

        <div className="overflow-x-auto">
          {activeTab === 'valuation' && (
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-[#E8E5F1] text-xs text-[#666980]">
                  <th className="py-2.5 pr-3">รหัส</th>
                  <th className="py-2.5 px-3">ชื่ออะไหล่</th>
                  <th className="py-2.5 px-3">คลัง</th>
                  <th className="py-2.5 px-3 text-right">คงเหลือ</th>
                  <th className="py-2.5 px-3 text-right">ราคา/หน่วย</th>
                  <th className="py-2.5 pl-3 text-right">มูลค่ารวม</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8E5F1]">
                {valuationRows.slice(0, 150).map((r, i) => (
                  <tr key={i} className="hover:bg-[#F8F7FC]">
                    <td className="py-2 pr-3 font-mono text-xs text-[#5B468A]">{r.partCode}</td>
                    <td className="py-2 px-3">{r.partName}</td>
                    <td className="py-2 px-3 font-mono text-xs">{r.warehouse}</td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums">
                      {formatQty(r.onHand)} {r.unit}
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums">
                      {formatCurrency(r.unitPrice)}
                    </td>
                    <td className="py-2 pl-3 text-right font-mono tabular-nums font-semibold">
                      {formatCurrency(r.totalValue)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {activeTab === 'receipts' && (
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-[#E8E5F1] text-xs text-[#666980]">
                  <th className="py-2.5 pr-3">เลขที่เอกสาร</th>
                  <th className="py-2.5 px-3">วันที่</th>
                  <th className="py-2.5 px-3">ผู้จำหน่าย</th>
                  <th className="py-2.5 px-3">คลัง</th>
                  <th className="py-2.5 pl-3 text-right">มูลค่ารวม</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8E5F1]">
                {filteredReceipts.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-xs text-[#666980]">
                      ไม่มีข้อมูลรับเข้าในงวดนี้
                    </td>
                  </tr>
                ) : (
                  filteredReceipts.map((r) => (
                    <tr key={r.id}>
                      <td className="py-2 pr-3 font-mono text-xs text-[#1F6B52]">{r.docNo}</td>
                      <td className="py-2 px-3 text-xs">
                        {formatDate(r.receiptDate, settings.dateCalendar)}
                      </td>
                      <td className="py-2 px-3">{r.supplier}</td>
                      <td className="py-2 px-3 font-mono text-xs">
                        {r.warehouseCode}/{r.locationCode}
                      </td>
                      <td className="py-2 pl-3 text-right font-mono tabular-nums font-semibold">
                        {formatCurrency(r.totalAmount)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {activeTab === 'issues' && (
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-[#E8E5F1] text-xs text-[#666980]">
                  <th className="py-2.5 pr-3">เลขที่เอกสาร</th>
                  <th className="py-2.5 px-3">วันที่</th>
                  <th className="py-2.5 px-3">ผู้เบิก / แผนก</th>
                  <th className="py-2.5 px-3">เครื่องจักร</th>
                  <th className="py-2.5 pl-3 text-right">มูลค่าเบิก</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8E5F1]">
                {filteredIssues.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-xs text-[#666980]">
                      ไม่มีข้อมูลเบิกออกในงวดนี้
                    </td>
                  </tr>
                ) : (
                  filteredIssues.map((i) => (
                    <tr key={i.id}>
                      <td className="py-2 pr-3 font-mono text-xs text-[#2B5B84]">{i.docNo}</td>
                      <td className="py-2 px-3 text-xs">
                        {formatDate(i.issueDate, settings.dateCalendar)}
                      </td>
                      <td className="py-2 px-3">
                        {i.requesterName} ({i.department})
                      </td>
                      <td className="py-2 px-3">{i.machineName}</td>
                      <td className="py-2 pl-3 text-right font-mono tabular-nums font-semibold">
                        {formatCurrency(i.totalAmount)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {activeTab === 'ledger' && (
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-[#E8E5F1] text-xs text-[#666980]">
                  <th className="py-2.5 pr-3">วันที่</th>
                  <th className="py-2.5 px-3">เอกสาร</th>
                  <th className="py-2.5 px-3">ประเภท</th>
                  <th className="py-2.5 px-3">อะไหล่</th>
                  <th className="py-2.5 px-3 text-right">จำนวน</th>
                  <th className="py-2.5 pl-3 text-right">คงเหลือหลัง</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8E5F1]">
                {filteredLedger.map((t) => (
                  <tr key={t.id}>
                    <td className="py-2 pr-3 text-xs">
                      {formatDate(t.txDate, settings.dateCalendar)}
                    </td>
                    <td className="py-2 px-3 font-mono text-xs">{t.docNo}</td>
                    <td className="py-2 px-3 text-xs font-semibold">
                      <TxTypeText type={t.txType} />
                    </td>
                    <td className="py-2 px-3">
                      <span className="font-mono text-xs text-[#5B468A] mr-1.5">{t.partCode}</span>
                      {t.partName}
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums">
                      {formatQty(t.qty)}
                    </td>
                    <td className="py-2 pl-3 text-right font-mono tabular-nums font-semibold">
                      {formatQty(t.balanceAfter)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
};
