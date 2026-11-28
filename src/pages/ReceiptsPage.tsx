import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDownToLine, FileText, Paperclip, Plus, ScanBarcode, Search, Trash2 } from 'lucide-react';
import { BarcodeScannerModal } from '../components/BarcodeScannerModal';
import { PartSelector } from '../components/PartSelector';
import { useInventory } from '../contexts/InventoryContext';
import { findPartByScannedCode } from '../lib/codeScanner';
import {
  formatCurrency,
  formatDate,
  formatQty,
  generateDocNo,
  getCurrentDateISO,
} from '../lib/formatters';
import { hasPermission } from '../lib/permissions';
import { executeStockReceipt, uploadAttachmentFile } from '../services/inventoryService';
import { DocumentLineItem, PartRecord } from '../types/inventory';

interface Props {
  preselectedPart?: { partId: string; nonce: number } | null;
  onConsumePreselected?: () => void;
}

export const ReceiptsPage: React.FC<Props> = ({ preselectedPart, onConsumePreselected }) => {
  const { parts, balances, warehouses, receipts, userProfile, settings, pushToast } =
    useInventory();

  const canCreate = hasPermission(userProfile, 'receipts.create');

  const [docNo, setDocNo] = useState(() => generateDocNo('REC'));
  const [receiptDate, setReceiptDate] = useState(getCurrentDateISO());
  const [warehouseCode, setWarehouseCode] = useState(warehouses[0]?.code || '0500');
  const [locationCode, setLocationCode] = useState(warehouses[0]?.locations[0] || 'GEN');
  const [supplier, setSupplier] = useState('');
  const [refPo, setRefPo] = useState('');
  const [note, setNote] = useState('');
  const [attachment, setAttachment] = useState<{ name: string; url: string } | null>(null);
  const [uploading, setUploading] = useState(false);

  const [selectedPartId, setSelectedPartId] = useState('');
  const [lineQty, setLineQty] = useState(1);
  const [linePrice, setLinePrice] = useState(0);
  const [items, setItems] = useState<DocumentLineItem[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [searchText, setSearchText] = useState('');
  const [scannerOpen, setScannerOpen] = useState(false);
  const lastHandledNonceRef = useRef<number | null>(null);

  const selectedWarehouse = useMemo(
    () => warehouses.find((w) => w.code === warehouseCode) || warehouses[0],
    [warehouses, warehouseCode]
  );

  useEffect(() => {
    if (!preselectedPart || lastHandledNonceRef.current === preselectedPart.nonce) return;
    const part = parts.find((p) => p.id === preselectedPart.partId);
    if (!part) return;
    lastHandledNonceRef.current = preselectedPart.nonce;
    setSelectedPartId(part.id);
    setLinePrice(part.unitPrice);
    if (canCreate) {
      setItems((prev) => {
        const existing = prev.find((i) => i.partId === part.id);
        if (existing) {
          const nextQty = existing.qty + 1;
          return prev.map((i) =>
            i.partId === part.id
              ? { ...i, qty: nextQty, totalPrice: Number((nextQty * i.unitPrice).toFixed(2)) }
              : i
          );
        }
        return [
          ...prev,
          {
            partId: part.id,
            partCode: part.partCode,
            partName: part.name,
            unit: part.unit,
            qty: 1,
            unitPrice: part.unitPrice,
            totalPrice: Number(part.unitPrice.toFixed(2)),
          },
        ];
      });
      pushToast({
        type: 'success',
        title: `เพิ่มเข้าใบรับ: ${part.partCode}`,
        message: `${part.name} (+1 ${part.unit})`,
      });
    }
    onConsumePreselected?.();
  }, [preselectedPart, parts, canCreate, pushToast, onConsumePreselected]);

  const handleSelectPart = (part: PartRecord) => {
    setSelectedPartId(part.id);
    setLinePrice(part.unitPrice);
  };

  const handleScanCode = (rawText: string) => {
    const { code, part } = findPartByScannedCode(rawText, parts);
    if (!part) {
      pushToast({
        type: 'error',
        title: 'ไม่พบอะไหล่ในระบบ',
        message: `รหัสที่สแกน: ${code || rawText}`,
      });
      return { found: false, label: `ไม่พบรหัสอะไหล่ "${code || rawText}" ในทะเบียน` };
    }

    setSelectedPartId(part.id);
    setLinePrice(part.unitPrice);
    setItems((prev) => {
      const existing = prev.find((i) => i.partId === part.id);
      if (existing) {
        const nextQty = existing.qty + 1;
        return prev.map((i) =>
          i.partId === part.id
            ? { ...i, qty: nextQty, totalPrice: Number((nextQty * i.unitPrice).toFixed(2)) }
            : i
        );
      }
      return [
        ...prev,
        {
          partId: part.id,
          partCode: part.partCode,
          partName: part.name,
          unit: part.unit,
          qty: 1,
          unitPrice: part.unitPrice,
          totalPrice: Number(part.unitPrice.toFixed(2)),
        },
      ];
    });
    pushToast({
      type: 'success',
      title: `สแกนเพิ่ม: ${part.partCode}`,
      message: `${part.name} (+1 ${part.unit})`,
    });
    return { found: true, label: `${part.name} · เพิ่มเข้าใบรับ +1 ${part.unit}` };
  };

  const handleAddLine = () => {
    const part = parts.find((p) => p.id === selectedPartId);
    if (!part) return;
    if (lineQty <= 0) return;

    setItems((prev) => {
      const existing = prev.find((i) => i.partId === part.id);
      if (existing) {
        return prev.map((i) =>
          i.partId === part.id
            ? {
                ...i,
                qty: i.qty + lineQty,
                unitPrice: linePrice,
                totalPrice: Number(((i.qty + lineQty) * linePrice).toFixed(2)),
              }
            : i
        );
      }
      return [
        ...prev,
        {
          partId: part.id,
          partCode: part.partCode,
          partName: part.name,
          unit: part.unit,
          qty: lineQty,
          unitPrice: linePrice,
          totalPrice: Number((lineQty * linePrice).toFixed(2)),
        },
      ];
    });
    setSelectedPartId('');
    setLineQty(1);
    setLinePrice(0);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const res = await uploadAttachmentFile(file, 'receipts');
      setAttachment(res);
      pushToast({ type: 'success', title: 'อัปโหลดเอกสารแนบสำเร็จ', message: file.name });
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'อัปโหลดเอกสารไม่สำเร็จ',
        message: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile || items.length === 0) return;
    setSubmitting(true);
    try {
      const savedDocNo = await executeStockReceipt(
        {
          docNo,
          receiptDate,
          warehouseCode,
          locationCode,
          supplier,
          refPo,
          attachmentName: attachment?.name,
          attachmentUrl: attachment?.url,
          note,
          items,
        },
        userProfile
      );
      pushToast({
        type: 'success',
        title: 'บันทึกรับเข้าสต๊อกสำเร็จ',
        message: `เลขที่เอกสาร ${savedDocNo} (${items.length} รายการ)`,
      });
      setDocNo(generateDocNo('REC'));
      setSupplier('');
      setRefPo('');
      setNote('');
      setAttachment(null);
      setItems([]);
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'บันทึกรับเข้าไม่สำเร็จ',
        message: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setSubmitting(false);
    }
  };

  const filteredReceipts = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    if (!q) return receipts;
    return receipts.filter(
      (r) =>
        r.docNo.toLowerCase().includes(q) ||
        r.supplier.toLowerCase().includes(q) ||
        (r.refPo || '').toLowerCase().includes(q)
    );
  }, [receipts, searchText]);

  const totalFormAmount = items.reduce((s, it) => s + it.totalPrice, 0);

  return (
    <div className="space-y-6">
      {canCreate && (
        <form
          onSubmit={handleSubmit}
          className="bg-white border border-[#E8E5F1] rounded-2xl p-5 sm:p-6 space-y-5"
        >
          <div className="flex items-center justify-between border-b border-[#E8E5F1] pb-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#DDEFE8] text-[#1F6B52] flex items-center justify-center">
                <ArrowDownToLine className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-[#333547]">บันทึกใบรับเข้าอะไหล่ (Goods Receipt)</h2>
                <p className="text-xs text-[#666980]">
                  อัปเดตยอดคงเหลือและ Stock Transaction ผ่าน Atomic Transaction
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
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
              <label className="block text-xs font-medium text-[#333547] mb-1">วันที่รับเข้า *</label>
              <input
                type="date"
                required
                value={receiptDate}
                onChange={(e) => setReceiptDate(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-[#E8E5F1] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#333547] mb-1">คลังสินค้า *</label>
              <select
                value={warehouseCode}
                onChange={(e) => {
                  const code = e.target.value;
                  setWarehouseCode(code);
                  const wh = warehouses.find((w) => w.code === code);
                  if (wh?.locations[0]) setLocationCode(wh.locations[0]);
                }}
                className="w-full h-10 px-3 rounded-xl border border-[#E8E5F1] text-sm font-mono"
              >
                {warehouses.map((w) => (
                  <option key={w.id} value={w.code}>
                    {w.code} · {w.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#333547] mb-1">จุดจัดเก็บ *</label>
              <select
                value={locationCode}
                onChange={(e) => setLocationCode(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-[#E8E5F1] text-sm font-mono"
              >
                {(selectedWarehouse?.locations || ['GEN', 'ASS']).map((loc) => (
                  <option key={loc} value={loc}>
                    {loc}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#333547] mb-1">ผู้จำหน่าย (Supplier) *</label>
              <input
                type="text"
                required
                value={supplier}
                onChange={(e) => setSupplier(e.target.value)}
                placeholder="เช่น บริษัท เอสซีจี ซัพพลาย จำกัด"
                className="w-full h-10 px-3 rounded-xl border border-[#E8E5F1] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#333547] mb-1">เลขที่ใบสั่งซื้อ (PO / Inv)</label>
              <input
                type="text"
                value={refPo}
                onChange={(e) => setRefPo(e.target.value)}
                placeholder="PO-2026-XXXX"
                className="w-full h-10 px-3 rounded-xl border border-[#E8E5F1] font-mono text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#333547] mb-1">เอกสารแนบ (Storage)</label>
              <label className="h-10 px-3 rounded-xl border border-dashed border-[#D3CEE3] bg-[#F8F7FC] text-xs text-[#5B468A] flex items-center gap-2 cursor-pointer hover:bg-[#E9E2F5]/40">
                <Paperclip className="w-4 h-4 shrink-0" />
                <span className="truncate">
                  {uploading ? 'กำลังอัปโหลด...' : attachment ? attachment.name : 'แนบไฟล์ใบส่งของ / PDF / รูปภาพ'}
                </span>
                <input type="file" className="hidden" onChange={handleFileChange} />
              </label>
            </div>
          </div>

          {/* Line Item Picker */}
          <div className="p-4 rounded-2xl bg-[#F8F7FC] border border-[#E8E5F1] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold text-[#333547]">เพิ่มรายการอะไหล่ที่รับเข้า</div>
              <button
                type="button"
                onClick={() => setScannerOpen(true)}
                className="h-9 px-3.5 rounded-xl bg-[#DDEFE8] text-[#1F6B52] text-xs font-semibold hover:bg-[#CBE5DA] inline-flex items-center gap-1.5"
              >
                <ScanBarcode className="w-4 h-4" />
                สแกนบาร์โค้ด / QR ด้วยกล้อง
              </button>
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
              <div className="lg:col-span-6">
                <label className="block text-xs text-[#666980] mb-1">อะไหล่</label>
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
                <label className="block text-xs text-[#666980] mb-1">จำนวนรับ</label>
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
                <label className="block text-xs text-[#666980] mb-1">ราคา/หน่วย (฿)</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={linePrice}
                  onChange={(e) => setLinePrice(Number(e.target.value))}
                  className="w-full h-10 px-3 rounded-xl border border-[#E8E5F1] bg-white font-mono text-sm"
                />
              </div>
              <div className="lg:col-span-2">
                <button
                  type="button"
                  onClick={handleAddLine}
                  disabled={!selectedPartId || lineQty <= 0}
                  className="w-full h-10 px-4 rounded-xl bg-[#5B468A] text-white text-xs font-semibold hover:bg-[#4B3875] disabled:opacity-40 inline-flex items-center justify-center gap-1.5"
                >
                  <Plus className="w-4 h-4" />
                  เพิ่มรายการ
                </button>
              </div>
            </div>

            {items.length > 0 && (
              <div className="mt-3 bg-white border border-[#E8E5F1] rounded-xl overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-[#E8E5F1] text-xs text-[#666980]">
                      <th className="py-2 px-3">รหัส</th>
                      <th className="py-2 px-3">ชื่ออะไหล่</th>
                      <th className="py-2 px-3 text-right">จำนวน</th>
                      <th className="py-2 px-3 text-right">ราคา/หน่วย</th>
                      <th className="py-2 px-3 text-right">รวมเงิน</th>
                      <th className="py-2 px-3 text-right">ลบ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E8E5F1]">
                    {items.map((it) => (
                      <tr key={it.partId}>
                        <td className="py-2 px-3 font-mono text-xs text-[#5B468A]">{it.partCode}</td>
                        <td className="py-2 px-3">{it.partName}</td>
                        <td className="py-2 px-3 text-right">
                          <div className="inline-flex items-center gap-1.5 justify-end">
                            <input
                              type="number"
                              min="0.01"
                              step="0.01"
                              value={it.qty}
                              onChange={(e) => {
                                const q = Math.max(0.01, Number(e.target.value) || 0);
                                setItems((prev) =>
                                  prev.map((x) =>
                                    x.partId === it.partId
                                      ? { ...x, qty: q, totalPrice: Number((q * x.unitPrice).toFixed(2)) }
                                      : x
                                  )
                                );
                              }}
                              className="w-20 h-8 px-2 rounded-lg border border-[#E8E5F1] bg-[#F8F7FC] text-right font-mono tabular-nums text-xs"
                            />
                            <span className="text-xs text-[#666980]">{it.unit}</span>
                          </div>
                        </td>
                        <td className="py-2 px-3 text-right">
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={it.unitPrice}
                            onChange={(e) => {
                              const p = Math.max(0, Number(e.target.value) || 0);
                              setItems((prev) =>
                                prev.map((x) =>
                                  x.partId === it.partId
                                    ? { ...x, unitPrice: p, totalPrice: Number((x.qty * p).toFixed(2)) }
                                    : x
                                )
                              );
                            }}
                            className="w-24 h-8 px-2 rounded-lg border border-[#E8E5F1] bg-[#F8F7FC] text-right font-mono tabular-nums text-xs"
                          />
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold">
                          {formatCurrency(it.totalPrice)}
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

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2">
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="หมายเหตุเพิ่มเติม (ถ้ามี)"
              className="flex-1 h-10 px-3 rounded-xl border border-[#E8E5F1] text-sm"
            />
            <div className="flex items-center gap-4 shrink-0">
              <div className="text-right">
                <div className="text-xs text-[#666980]">มูลค่ารวมทั้งเอกสาร</div>
                <div className="text-lg font-bold font-mono tabular-nums text-[#333547]">
                  {formatCurrency(totalFormAmount)}
                </div>
              </div>
              <button
                type="submit"
                disabled={submitting || items.length === 0}
                className="h-11 px-6 rounded-xl bg-[#333547] text-white text-sm font-semibold hover:bg-[#464961] disabled:opacity-40"
              >
                {submitting ? 'กำลังบันทึก...' : 'ยืนยันรับเข้าสต๊อก'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* History Table */}
      <div className="bg-white border border-[#E8E5F1] rounded-2xl p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <h3 className="text-base font-semibold text-[#333547]">ประวัติเอกสารรับเข้า</h3>
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-[#666980] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="ค้นหาเลขที่เอกสาร / ผู้จำหน่าย"
              className="w-full h-9 pl-9 pr-3 rounded-xl border border-[#E8E5F1] bg-[#F8F7FC] text-xs"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-[#E8E5F1] text-xs text-[#666980]">
                <th className="py-2.5 pr-3">เลขที่เอกสาร</th>
                <th className="py-2.5 px-3">วันที่รับเข้า</th>
                <th className="py-2.5 px-3">ผู้จำหน่าย / PO</th>
                <th className="py-2.5 px-3">คลัง/จุดเก็บ</th>
                <th className="py-2.5 px-3 text-right">รายการ</th>
                <th className="py-2.5 px-3 text-right">มูลค่ารวม</th>
                <th className="py-2.5 pl-3 text-right">เอกสารแนบ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8E5F1]">
              {filteredReceipts.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-xs text-[#666980]">
                    ยังไม่มีรายการรับเข้า
                  </td>
                </tr>
              ) : (
                filteredReceipts.map((r) => (
                  <tr key={r.id} className="hover:bg-[#F8F7FC]">
                    <td className="py-2.5 pr-3 font-mono text-xs font-semibold text-[#1F6B52] whitespace-nowrap">
                      {r.docNo}
                    </td>
                    <td className="py-2.5 px-3 text-xs whitespace-nowrap">
                      {formatDate(r.receiptDate, settings.dateCalendar)}
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="font-medium text-[#333547]">{r.supplier}</div>
                      {r.refPo && <div className="text-xs font-mono text-[#666980]">PO: {r.refPo}</div>}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-xs text-[#666980]">
                      {r.warehouseCode} / {r.locationCode}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                      {r.items.length}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold">
                      {formatCurrency(r.totalAmount)}
                    </td>
                    <td className="py-2.5 pl-3 text-right text-xs">
                      {r.attachmentUrl ? (
                        <a
                          href={r.attachmentUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[#5B468A] hover:underline"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          ดูไฟล์
                        </a>
                      ) : (
                        <span className="text-[#666980]">-</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <BarcodeScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onScanCode={handleScanCode}
        allowContinuous
        title="สแกนรับเข้าอะไหล่ (QR / Barcode)"
        subtitle="สแกนรหัสสินค้าด้วยกล้องมือถือเพื่อเพิ่มรายการรับเข้าทันที"
      />
    </div>
  );
};
