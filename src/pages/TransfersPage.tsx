import React, { useMemo, useState } from 'react';
import { ArrowLeftRight, Plus, Trash2 } from 'lucide-react';
import { PartSelector } from '../components/PartSelector';
import { useInventory } from '../contexts/InventoryContext';
import {
  formatDate,
  formatQty,
  generateDocNo,
  getCurrentDateISO,
} from '../lib/formatters';
import { hasPermission } from '../lib/permissions';
import { executeStockTransfer } from '../services/inventoryService';
import { DocumentLineItem, PartRecord } from '../types/inventory';

export const TransfersPage: React.FC = () => {
  const { parts, balances, warehouses, transfers, userProfile, settings, pushToast } =
    useInventory();

  const canCreate = hasPermission(userProfile, 'transfers.create');

  const [docNo, setDocNo] = useState(() => generateDocNo('TRF'));
  const [transferDate, setTransferDate] = useState(getCurrentDateISO());
  const [fromWarehouse, setFromWarehouse] = useState(warehouses[0]?.code || '0500');
  const [fromLocation, setFromLocation] = useState(warehouses[0]?.locations[0] || 'GEN');
  const [toWarehouse, setToWarehouse] = useState(warehouses[0]?.code || '0500');
  const [toLocation, setToLocation] = useState(warehouses[0]?.locations[1] || 'ASS');
  const [note, setNote] = useState('');

  const [selectedPartId, setSelectedPartId] = useState('');
  const [selectedOnHand, setSelectedOnHand] = useState(0);
  const [lineQty, setLineQty] = useState(1);
  const [items, setItems] = useState<DocumentLineItem[]>([]);
  const [submitting, setSubmitting] = useState(false);

  const srcWh = useMemo(
    () => warehouses.find((w) => w.code === fromWarehouse) || warehouses[0],
    [warehouses, fromWarehouse]
  );
  const dstWh = useMemo(
    () => warehouses.find((w) => w.code === toWarehouse) || warehouses[0],
    [warehouses, toWarehouse]
  );

  const handleSelectPart = (part: PartRecord, onHand: number) => {
    setSelectedPartId(part.id);
    setSelectedOnHand(onHand);
  };

  const handleAddLine = () => {
    const part = parts.find((p) => p.id === selectedPartId);
    if (!part || lineQty <= 0) return;
    const already = items.find((i) => i.partId === part.id)?.qty || 0;
    if (already + lineQty > selectedOnHand) {
      pushToast({
        type: 'error',
        title: 'สต๊อกต้นทางไม่เพียงพอ',
        message: `${part.partCode} มี ${formatQty(selectedOnHand)} ${part.unit}`,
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
        qty: already + lineQty,
        unitPrice: part.unitPrice,
        totalPrice: Number(((already + lineQty) * part.unitPrice).toFixed(2)),
      },
    ]);
    setSelectedPartId('');
    setSelectedOnHand(0);
    setLineQty(1);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile || items.length === 0) return;
    setSubmitting(true);
    try {
      const savedDoc = await executeStockTransfer(
        {
          docNo,
          transferDate,
          fromWarehouse,
          fromLocation,
          toWarehouse,
          toLocation,
          note,
          items,
        },
        userProfile
      );
      pushToast({
        type: 'success',
        title: 'โอนย้ายสต๊อกสำเร็จ',
        message: `เลขที่เอกสาร ${savedDoc}`,
      });
      setDocNo(generateDocNo('TRF'));
      setNote('');
      setItems([]);
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'โอนย้ายไม่สำเร็จ',
        message: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setSubmitting(false);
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
            <div className="w-10 h-10 rounded-xl bg-[#E9E2F5] text-[#5B468A] flex items-center justify-center">
              <ArrowLeftRight className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-[#333547]">โอนย้ายสินค้าข้ามคลัง / จุดจัดเก็บ</h2>
              <p className="text-xs text-[#666980]">
                ตัดยอดต้นทางและเพิ่มยอดปลายทางพร้อมกันใน Transaction เดียว
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#333547] mb-1">เลขที่เอกสาร</label>
              <input
                type="text"
                required
                value={docNo}
                onChange={(e) => setDocNo(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-[#E8E5F1] font-mono text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#333547] mb-1">วันที่โอนย้าย</label>
              <input
                type="date"
                required
                value={transferDate}
                onChange={(e) => setTransferDate(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-[#E8E5F1] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#333547] mb-1">จากคลัง</label>
              <select
                value={fromWarehouse}
                onChange={(e) => setFromWarehouse(e.target.value)}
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
              <label className="block text-xs font-medium text-[#333547] mb-1">จุดเก็บต้นทาง</label>
              <select
                value={fromLocation}
                onChange={(e) => setFromLocation(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-[#E8E5F1] font-mono text-sm"
              >
                {(srcWh?.locations || ['GEN', 'ASS']).map((l) => (
                  <option key={l} value={l}>
                    {l}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#333547] mb-1">ไปคลัง</label>
              <select
                value={toWarehouse}
                onChange={(e) => setToWarehouse(e.target.value)}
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
              <label className="block text-xs font-medium text-[#333547] mb-1">จุดเก็บปลายทาง</label>
              <select
                value={toLocation}
                onChange={(e) => setToLocation(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-[#E8E5F1] font-mono text-sm"
              >
                {(dstWh?.locations || ['GEN', 'ASS']).map((l) => (
                  <option key={l} value={l}>
                    {l}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-[#F8F7FC] border border-[#E8E5F1] space-y-3">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
              <div className="lg:col-span-7">
                <label className="block text-xs text-[#666980] mb-1">
                  เลือกอะไหล่จาก {fromWarehouse}/{fromLocation}
                </label>
                <PartSelector
                  parts={parts}
                  balances={balances}
                  warehouseCode={fromWarehouse}
                  locationCode={fromLocation}
                  selectedPartId={selectedPartId}
                  onSelect={handleSelectPart}
                />
              </div>
              <div className="lg:col-span-3">
                <label className="block text-xs text-[#666980] mb-1">
                  จำนวนโอน (คงเหลือ {formatQty(selectedOnHand)})
                </label>
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={lineQty}
                  onChange={(e) => setLineQty(Number(e.target.value))}
                  className="w-full h-10 px-3 rounded-xl border border-[#E8E5F1] bg-white font-mono text-sm"
                />
              </div>
              <div className="lg:col-span-2">
                <button
                  type="button"
                  onClick={handleAddLine}
                  disabled={!selectedPartId || lineQty <= 0}
                  className="w-full h-10 px-4 rounded-xl bg-[#5B468A] text-white text-xs font-semibold hover:opacity-90 disabled:opacity-40 inline-flex items-center justify-center gap-1.5"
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
                      <th className="py-2 px-3 text-right">จำนวนโอน</th>
                      <th className="py-2 px-3 text-right">ลบ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E8E5F1]">
                    {items.map((it) => (
                      <tr key={it.partId}>
                        <td className="py-2 px-3 font-mono text-xs text-[#5B468A]">{it.partCode}</td>
                        <td className="py-2 px-3">{it.partName}</td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold">
                          {formatQty(it.qty)} {it.unit}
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
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="หมายเหตุการโอนย้าย"
              className="flex-1 h-10 px-3 rounded-xl border border-[#E8E5F1] text-sm"
            />
            <button
              type="submit"
              disabled={submitting || items.length === 0}
              className="h-11 px-6 rounded-xl bg-[#333547] text-white text-sm font-semibold hover:bg-[#464961] disabled:opacity-40 shrink-0"
            >
              {submitting ? 'กำลังบันทึก...' : 'ยืนยันการโอนย้าย'}
            </button>
          </div>
        </form>
      )}

      {/* Transfer History */}
      <div className="bg-white border border-[#E8E5F1] rounded-2xl p-5 sm:p-6">
        <h3 className="text-base font-semibold text-[#333547] mb-4">ประวัติการโอนย้ายคลัง</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-[#E8E5F1] text-xs text-[#666980]">
                <th className="py-2.5 pr-3">เลขที่เอกสาร</th>
                <th className="py-2.5 px-3">วันที่โอน</th>
                <th className="py-2.5 px-3">ต้นทาง</th>
                <th className="py-2.5 px-3">ปลายทาง</th>
                <th className="py-2.5 px-3 text-right">จำนวนรายการ</th>
                <th className="py-2.5 pl-3">ผู้ทำรายการ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8E5F1]">
              {transfers.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-xs text-[#666980]">
                    ยังไม่มีรายการโอนย้ายคลัง
                  </td>
                </tr>
              ) : (
                transfers.map((tr) => (
                  <tr key={tr.id} className="hover:bg-[#F8F7FC]">
                    <td className="py-2.5 pr-3 font-mono text-xs font-semibold text-[#5B468A]">
                      {tr.docNo}
                    </td>
                    <td className="py-2.5 px-3 text-xs">
                      {formatDate(tr.transferDate, settings.dateCalendar)}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-xs">
                      {tr.fromWarehouse} / {tr.fromLocation}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-xs text-[#1F6B52]">
                      {tr.toWarehouse} / {tr.toLocation}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                      {tr.items.length}
                    </td>
                    <td className="py-2.5 pl-3 text-xs text-[#666980]">
                      {tr.createdByName || '-'}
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
