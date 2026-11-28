import React, { useMemo, useState } from 'react';
import { Check, Plus, SlidersHorizontal, Trash2, XCircle } from 'lucide-react';
import { PartSelector } from '../components/PartSelector';
import { useInventory } from '../contexts/InventoryContext';
import {
  formatDate,
  formatQty,
  generateDocNo,
  getCurrentDateISO,
} from '../lib/formatters';
import { hasPermission } from '../lib/permissions';
import { approveOrRejectAdjustment, executeStockAdjustment } from '../services/inventoryService';
import { DocumentLineItem, PartRecord } from '../types/inventory';

export const AdjustmentsPage: React.FC = () => {
  const { parts, balances, warehouses, adjustments, userProfile, settings, pushToast } =
    useInventory();

  const canCreate = hasPermission(userProfile, 'adjustments.create');
  const canApprove = hasPermission(userProfile, 'adjustments.approve');

  const [docNo, setDocNo] = useState(() => generateDocNo('ADJ'));
  const [adjDate, setAdjDate] = useState(getCurrentDateISO());
  const [warehouseCode, setWarehouseCode] = useState(warehouses[0]?.code || '0500');
  const [locationCode, setLocationCode] = useState(warehouses[0]?.locations[0] || 'GEN');
  const [adjType, setAdjType] = useState<'increase' | 'decrease' | 'recount'>('recount');
  const [reason, setReason] = useState('');

  const [selectedPartId, setSelectedPartId] = useState('');
  const [systemQty, setSystemQty] = useState(0);
  const [inputQty, setInputQty] = useState(0);
  const [items, setItems] = useState<DocumentLineItem[]>([]);
  const [submitting, setSubmitting] = useState(false);

  const selectedWarehouse = useMemo(
    () => warehouses.find((w) => w.code === warehouseCode) || warehouses[0],
    [warehouses, warehouseCode]
  );

  const handleSelectPart = (part: PartRecord, onHand: number) => {
    setSelectedPartId(part.id);
    setSystemQty(onHand);
    setInputQty(adjType === 'recount' ? onHand : 1);
  };

  const handleAddLine = () => {
    const part = parts.find((p) => p.id === selectedPartId);
    if (!part) return;
    if (adjType !== 'recount' && inputQty <= 0) return;
    if (adjType === 'decrease' && inputQty > systemQty) {
      pushToast({
        type: 'error',
        title: 'ยอดปรับลดเกินคงเหลือ',
        message: `ยอดในระบบมี ${formatQty(systemQty)} ${part.unit}`,
      });
      return;
    }

    setItems((prev) => [
      ...prev.filter((i) => i.partId !== part.id),
      {
        partId: part.id,
        partCode: part.partCode,
        partName: part.name,
        unit: part.unit,
        qty: adjType === 'recount' ? Math.abs(inputQty - systemQty) : inputQty,
        systemQty,
        countedQty: adjType === 'recount' ? inputQty : undefined,
        unitPrice: part.unitPrice,
        totalPrice: Number(
          ((adjType === 'recount' ? Math.abs(inputQty - systemQty) : inputQty) * part.unitPrice).toFixed(2)
        ),
      },
    ]);
    setSelectedPartId('');
    setSystemQty(0);
    setInputQty(0);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile || items.length === 0) return;
    setSubmitting(true);
    try {
      const res = await executeStockAdjustment(
        {
          docNo,
          adjDate,
          warehouseCode,
          locationCode,
          adjType,
          reason,
          items,
        },
        userProfile,
        settings.requireAdjApproval
      );
      pushToast({
        type: 'success',
        title:
          res.status === 'pending_approval'
            ? 'ส่งรายการปรับยอดรออนุมัติแล้ว'
            : 'ปรับปรุงสต๊อกสำเร็จ',
        message: `เอกสาร ${res.docNo}`,
      });
      setDocNo(generateDocNo('ADJ'));
      setReason('');
      setItems([]);
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'ปรับปรุงสต๊อกไม่สำเร็จ',
        message: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleDecision = async (adjId: string, decision: 'approved' | 'rejected') => {
    if (!userProfile) return;
    try {
      await approveOrRejectAdjustment(
        adjId,
        decision,
        decision === 'rejected' ? 'ไม่อนุมัติโดยผู้อนุมัติ' : '',
        userProfile
      );
      pushToast({
        type: 'success',
        title: decision === 'approved' ? 'อนุมัติปรับยอดสต๊อกแล้ว' : 'ปฏิเสธรายการปรับยอดแล้ว',
      });
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'ดำเนินการไม่สำเร็จ',
        message: err instanceof Error ? err.message : String(err),
      });
    }
  };

  return (
    <div className="space-y-6">
      {canCreate && (
        <form
          onSubmit={handleSubmit}
          className="bg-white border border-[#E8E5F1] rounded-2xl p-5 sm:p-6 space-y-5"
        >
          <div className="flex items-center gap-3 border-b border-[#E8E5F1] pb-4">
            <div className="w-10 h-10 rounded-xl bg-[#FBF1DF] text-[#8A5A19] flex items-center justify-center">
              <SlidersHorizontal className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-[#333547]">ปรับปรุงยอดสต๊อกและตรวจนับ (Stock Adjustment)</h2>
              <p className="text-xs text-[#666980]">
                รองรับทั้งการตรวจนับจริง (Physical Count) ปรับเพิ่ม และปรับลดยอดคงเหลือ
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#333547] mb-1">เลขที่เอกสาร *</label>
              <input
                type="text"
                required
                value={docNo}
                onChange={(e) => setDocNo(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-[#E8E5F1] font-mono text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#333547] mb-1">วันที่ปรับปรุง *</label>
              <input
                type="date"
                required
                value={adjDate}
                onChange={(e) => setAdjDate(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-[#E8E5F1] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#333547] mb-1">ประเภท *</label>
              <select
                value={adjType}
                onChange={(e) => setAdjType(e.target.value as 'increase' | 'decrease' | 'recount')}
                className="w-full h-10 px-3 rounded-xl border border-[#E8E5F1] text-sm"
              >
                <option value="recount">ตรวจนับจริง (Physical Count)</option>
                <option value="increase">ปรับเพิ่ม (+Increase)</option>
                <option value="decrease">ปรับลด (-Decrease)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#333547] mb-1">คลัง</label>
              <select
                value={warehouseCode}
                onChange={(e) => setWarehouseCode(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-[#E8E5F1] font-mono text-sm"
              >
                {warehouses.map((w) => (
                  <option key={w.id} value={w.code}>
                    {w.code}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#333547] mb-1">จุดจัดเก็บ</label>
              <select
                value={locationCode}
                onChange={(e) => setLocationCode(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-[#E8E5F1] font-mono text-sm"
              >
                {(selectedWarehouse?.locations || ['GEN', 'ASS']).map((loc) => (
                  <option key={loc} value={loc}>
                    {loc}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-[#F8F7FC] border border-[#E8E5F1] space-y-3">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
              <div className="lg:col-span-6">
                <label className="block text-xs text-[#666980] mb-1">เลือกอะไหล่</label>
                <PartSelector
                  parts={parts}
                  balances={balances}
                  warehouseCode={warehouseCode}
                  locationCode={locationCode}
                  selectedPartId={selectedPartId}
                  onSelect={handleSelectPart}
                />
              </div>
              <div className="lg:col-span-2">
                <label className="block text-xs text-[#666980] mb-1">ยอดในระบบ</label>
                <input
                  type="text"
                  disabled
                  value={formatQty(systemQty)}
                  className="w-full h-10 px-3 rounded-xl border border-[#E8E5F1] bg-white/60 font-mono text-sm text-[#666980]"
                />
              </div>
              <div className="lg:col-span-2">
                <label className="block text-xs text-[#666980] mb-1">
                  {adjType === 'recount' ? 'นับได้จริง' : adjType === 'increase' ? 'จำนวนปรับเพิ่ม' : 'จำนวนปรับลด'}
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={inputQty}
                  onChange={(e) => setInputQty(Number(e.target.value))}
                  className="w-full h-10 px-3 rounded-xl border border-[#E8E5F1] bg-white font-mono text-sm"
                />
              </div>
              <div className="lg:col-span-2">
                <button
                  type="button"
                  onClick={handleAddLine}
                  disabled={!selectedPartId}
                  className="w-full h-10 px-4 rounded-xl bg-[#8A5A19] text-white text-xs font-semibold hover:opacity-90 disabled:opacity-40 inline-flex items-center justify-center gap-1.5"
                >
                  <Plus className="w-4 h-4" />
                  เพิ่มรายการ
                </button>
              </div>
            </div>

            {items.length > 0 && (
              <div className="bg-white border border-[#E8E5F1] rounded-xl overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-[#E8E5F1] text-xs text-[#666980]">
                      <th className="py-2 px-3">รหัส</th>
                      <th className="py-2 px-3">ชื่ออะไหล่</th>
                      <th className="py-2 px-3 text-right">ยอดระบบ</th>
                      <th className="py-2 px-3 text-right">
                        {adjType === 'recount' ? 'นับได้จริง' : 'ผลต่างปรับยอด'}
                      </th>
                      <th className="py-2 px-3 text-right">ลบ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E8E5F1]">
                    {items.map((it) => (
                      <tr key={it.partId}>
                        <td className="py-2 px-3 font-mono text-xs text-[#5B468A]">{it.partCode}</td>
                        <td className="py-2 px-3">{it.partName}</td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums">
                          {formatQty(it.systemQty)}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold">
                          {adjType === 'recount'
                            ? formatQty(it.countedQty)
                            : `${adjType === 'increase' ? '+' : '-'}${formatQty(it.qty)}`}
                        </td>
                        <td className="py-2 px-3 text-right">
                          <button
                            type="button"
                            onClick={() => setItems((prev) => prev.filter((x) => x.partId !== it.partId))}
                            className="p-1 text-[#943B52] hover:bg-[#F7E4E9] rounded-lg"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <input
              type="text"
              required
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="เหตุผลการปรับปรุงสต๊อก (เช่น ตรวจนับประจำเดือน, สินค้าชำรุด) *"
              className="flex-1 h-10 px-3 rounded-xl border border-[#E8E5F1] text-sm"
            />
            <button
              type="submit"
              disabled={submitting || items.length === 0 || !reason.trim()}
              className="h-11 px-6 rounded-xl bg-[#333547] text-white text-sm font-semibold hover:bg-[#464961] disabled:opacity-40 shrink-0"
            >
              {submitting ? 'กำลังบันทึก...' : 'บันทึกปรับปรุงสต๊อก'}
            </button>
          </div>
        </form>
      )}

      {/* History */}
      <div className="bg-white border border-[#E8E5F1] rounded-2xl p-5 sm:p-6">
        <h3 className="text-base font-semibold text-[#333547] mb-4">ประวัติการปรับปรุงสต๊อก</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-[#E8E5F1] text-xs text-[#666980]">
                <th className="py-2.5 pr-3">เลขที่เอกสาร</th>
                <th className="py-2.5 px-3">วันที่</th>
                <th className="py-2.5 px-3">ประเภท</th>
                <th className="py-2.5 px-3">เหตุผล</th>
                <th className="py-2.5 px-3 text-right">รายการ</th>
                <th className="py-2.5 px-3 text-right">สถานะ</th>
                <th className="py-2.5 pl-3 text-right">อนุมัติ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8E5F1]">
              {adjustments.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-xs text-[#666980]">
                    ยังไม่มีรายการปรับปรุงสต๊อก
                  </td>
                </tr>
              ) : (
                adjustments.map((adj) => (
                  <tr key={adj.id} className="hover:bg-[#F8F7FC]">
                    <td className="py-2.5 pr-3 font-mono text-xs font-semibold text-[#8A5A19]">
                      {adj.docNo}
                    </td>
                    <td className="py-2.5 px-3 text-xs">
                      {formatDate(adj.adjDate, settings.dateCalendar)}
                    </td>
                    <td className="py-2.5 px-3 text-xs font-medium">
                      {adj.adjType === 'recount'
                        ? 'ตรวจนับจริง'
                        : adj.adjType === 'increase'
                          ? 'ปรับเพิ่ม'
                          : 'ปรับลด'}
                    </td>
                    <td className="py-2.5 px-3 text-xs text-[#333547]">{adj.reason}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                      {adj.items.length}
                    </td>
                    <td className="py-2.5 px-3 text-right text-xs font-semibold">
                      {adj.status === 'pending_approval' ? (
                        <span className="text-[#8A5A19]">รออนุมัติ</span>
                      ) : adj.status === 'rejected' ? (
                        <span className="text-[#943B52]">ไม่อนุมัติ</span>
                      ) : (
                        <span className="text-[#1F6B52]">ปรับยอดแล้ว</span>
                      )}
                    </td>
                    <td className="py-2.5 pl-3 text-right">
                      {adj.status === 'pending_approval' && canApprove ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleDecision(adj.id, 'approved')}
                            className="px-2.5 py-1 rounded-lg bg-[#DDEFE8] text-[#1F6B52] text-xs font-semibold inline-flex items-center gap-1"
                          >
                            <Check className="w-3.5 h-3.5" />
                            อนุมัติ
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDecision(adj.id, 'rejected')}
                            className="px-2.5 py-1 rounded-lg bg-[#F7E4E9] text-[#943B52] text-xs font-semibold inline-flex items-center gap-1"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            ปฏิเสธ
                          </button>
                        </div>
                      ) : (
                        <span className="text-xs text-[#666980]">{adj.approvedByName || '-'}</span>
                      )}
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
