import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpFromLine,
  Check,
  Edit3,
  Eye,
  FileDown,
  Lock,
  Plus,
  ScanBarcode,
  Search,
  Trash2,
  XCircle,
} from 'lucide-react';
import { BarcodeScannerModal } from '../components/BarcodeScannerModal';
import { IssueDetailEditModal } from '../components/IssueDetailEditModal';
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
import { downloadIssuePdf } from '../lib/issuePdf';
import { hasPermission } from '../lib/permissions';
import { approveOrRejectIssue, executeStockIssue } from '../services/inventoryService';
import { DocumentLineItem, PartRecord, StockIssueRecord } from '../types/inventory';

interface Props {
  preselectedPart?: { partId: string; nonce: number } | null;
  onConsumePreselected?: () => void;
}

export const IssuesPage: React.FC<Props> = ({ preselectedPart, onConsumePreselected }) => {
  const { parts, balances, warehouses, issues, userProfile, settings, pushToast } =
    useInventory();

  const canCreate = hasPermission(userProfile, 'issues.create');
  const canEditOwnPending = hasPermission(userProfile, 'issues.edit');
  const canApprove = hasPermission(userProfile, 'issues.approve');

  const [docNo, setDocNo] = useState(() => generateDocNo('ISS'));
  const [issueDate, setIssueDate] = useState(getCurrentDateISO());
  const [warehouseCode, setWarehouseCode] = useState(warehouses[0]?.code || '0500');
  const [locationCode, setLocationCode] = useState(warehouses[0]?.locations[0] || 'GEN');
  const [requesterName, setRequesterName] = useState(userProfile?.displayName || '');
  const [department, setDepartment] = useState('ฝ่ายซ่อมบำรุง (Maintenance)');
  const [machineName, setMachineName] = useState('Line 1 - Boiler & Piping');
  const [reason, setReason] = useState('');

  const [selectedPartId, setSelectedPartId] = useState('');
  const [selectedOnHand, setSelectedOnHand] = useState(0);
  const [lineQty, setLineQty] = useState(1);
  const [items, setItems] = useState<DocumentLineItem[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [searchText, setSearchText] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'pending_approval' | 'approved' | 'rejected'>('ALL');
  const [downloadingPdfId, setDownloadingPdfId] = useState<string | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [activeIssueId, setActiveIssueId] = useState<string | null>(null);
  const [issueModalMode, setIssueModalMode] = useState<'view' | 'edit'>('view');
  const lastHandledNonceRef = useRef<number | null>(null);

  const activeIssue = useMemo(
    () => issues.find((i) => i.id === activeIssueId) || null,
    [issues, activeIssueId]
  );

  const canEditIssueRecord = (iss: StockIssueRecord): boolean => {
    if (!userProfile || iss.status === 'rejected') return false;
    if (canApprove) return true;
    return Boolean(
      canEditOwnPending && iss.createdBy === userProfile.uid && iss.status === 'pending_approval'
    );
  };

  const selectedWarehouse = useMemo(
    () => warehouses.find((w) => w.code === warehouseCode) || warehouses[0],
    [warehouses, warehouseCode]
  );

  const balMap = useMemo(() => {
    const map = new Map<string, number>();
    balances.forEach((b) => {
      if (b.warehouseCode === warehouseCode && b.locationCode === locationCode) {
        map.set(b.partId, b.onHand);
      }
    });
    return map;
  }, [balances, warehouseCode, locationCode]);

  useEffect(() => {
    if (!preselectedPart || lastHandledNonceRef.current === preselectedPart.nonce) return;
    const part = parts.find((p) => p.id === preselectedPart.partId);
    if (!part) return;
    lastHandledNonceRef.current = preselectedPart.nonce;

    const onHand = balMap.get(part.id) ?? 0;
    setSelectedPartId(part.id);
    setSelectedOnHand(onHand);
    if (canCreate) {
      if (onHand >= 1) {
        setItems((prev) => {
          const existing = prev.find((i) => i.partId === part.id);
          if (existing && existing.qty + 1 > onHand) return prev;
          if (existing) {
            const newQty = existing.qty + 1;
            return prev.map((i) =>
              i.partId === part.id
                ? { ...i, qty: newQty, totalPrice: Number((newQty * part.unitPrice).toFixed(2)) }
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
          title: `เพิ่มเข้าใบเบิก: ${part.partCode}`,
          message: `${part.name} (+1 ${part.unit})`,
        });
      } else {
        pushToast({
          type: 'info',
          title: `เลือกอะไหล่: ${part.partCode}`,
          message: `คลัง ${warehouseCode}/${locationCode} มียอดคงเหลือ 0 กรุณาเปลี่ยนคลังหรือจุดจัดเก็บ`,
        });
      }
    }
    onConsumePreselected?.();
  }, [
    preselectedPart,
    parts,
    balMap,
    canCreate,
    warehouseCode,
    locationCode,
    pushToast,
    onConsumePreselected,
  ]);

  const handleSelectPart = (part: PartRecord, onHand: number) => {
    setSelectedPartId(part.id);
    setSelectedOnHand(onHand);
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

    const onHand = balMap.get(part.id) ?? 0;
    const alreadyAdded = items.find((i) => i.partId === part.id)?.qty || 0;
    if (alreadyAdded + 1 > onHand) {
      pushToast({
        type: 'error',
        title: 'สต๊อกไม่เพียงพอ',
        message: `${part.partCode} คงเหลือ ${formatQty(onHand)} ${part.unit} ที่ ${warehouseCode}/${locationCode}`,
      });
      return {
        found: false,
        label: `${part.partCode} คงเหลือ ${formatQty(onHand)} ${part.unit} (ไม่พอเบิกเพิ่ม)`,
      };
    }

    setSelectedPartId(part.id);
    setSelectedOnHand(onHand);
    setItems((prev) => {
      const existing = prev.find((i) => i.partId === part.id);
      if (existing) {
        const newQty = existing.qty + 1;
        return prev.map((i) =>
          i.partId === part.id
            ? { ...i, qty: newQty, totalPrice: Number((newQty * part.unitPrice).toFixed(2)) }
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
      title: `สแกนเบิก: ${part.partCode}`,
      message: `${part.name} (+1 ${part.unit} · คงเหลือ ${formatQty(onHand)})`,
    });
    return {
      found: true,
      label: `${part.name} · คงเหลือ ${formatQty(onHand)} ${part.unit} (+1)`,
    };
  };

  const handleAddLine = () => {
    const part = parts.find((p) => p.id === selectedPartId);
    if (!part || lineQty <= 0) return;

    const alreadyAdded = items.find((i) => i.partId === part.id)?.qty || 0;
    if (alreadyAdded + lineQty > selectedOnHand) {
      pushToast({
        type: 'error',
        title: 'สต๊อกไม่เพียงพอ',
        message: `${part.partCode} คงเหลือ ${formatQty(selectedOnHand)} ${part.unit}`,
      });
      return;
    }

    setItems((prev) => {
      const existing = prev.find((i) => i.partId === part.id);
      if (existing) {
        const newQty = existing.qty + lineQty;
        return prev.map((i) =>
          i.partId === part.id
            ? { ...i, qty: newQty, totalPrice: Number((newQty * part.unitPrice).toFixed(2)) }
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
          unitPrice: part.unitPrice,
          totalPrice: Number((lineQty * part.unitPrice).toFixed(2)),
        },
      ];
    });
    setSelectedPartId('');
    setSelectedOnHand(0);
    setLineQty(1);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile || items.length === 0) return;
    setSubmitting(true);
    try {
      const res = await executeStockIssue(
        {
          docNo,
          issueDate,
          warehouseCode,
          locationCode,
          requesterName,
          department,
          machineName,
          reason,
          items,
        },
        userProfile,
        settings.requireIssueApproval
      );
      pushToast({
        type: 'success',
        title:
          res.status === 'pending_approval'
            ? 'ส่งใบเบิกรออนุมัติแล้ว'
            : 'บันทึกเบิกออกอะไหล่สำเร็จ',
        message: `เลขที่เอกสาร ${res.docNo}`,
      });
      setDocNo(generateDocNo('ISS'));
      setReason('');
      setItems([]);
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'บันทึกเบิกออกไม่สำเร็จ',
        message: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleDecision = async (issueId: string, decision: 'approved' | 'rejected') => {
    if (!userProfile) return;
    try {
      await approveOrRejectIssue(
        issueId,
        decision,
        decision === 'rejected' ? 'ไม่อนุมัติโดยผู้อนุมัติ' : '',
        userProfile
      );
      pushToast({
        type: 'success',
        title: decision === 'approved' ? 'อนุมัติและตัดสต๊อกเรียบร้อย' : 'ปฏิเสธใบเบิกแล้ว',
      });
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'ดำเนินการไม่สำเร็จ',
        message: err instanceof Error ? err.message : String(err),
      });
    }
  };

  const handleDownloadPdf = async (iss: StockIssueRecord) => {
    setDownloadingPdfId(iss.id);
    try {
      await downloadIssuePdf(iss, settings);
      pushToast({
        type: 'success',
        title: 'สร้างเอกสาร PDF สำเร็จ',
        message: `ดาวน์โหลดไฟล์ ${iss.docNo}.pdf เรียบร้อยแล้ว`,
      });
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'สร้างเอกสาร PDF ไม่สำเร็จ',
        message: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setDownloadingPdfId(null);
    }
  };

  const filteredIssues = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return issues.filter((i) => {
      if (statusFilter === 'pending_approval' && i.status !== 'pending_approval') {
        return false;
      }
      if (statusFilter === 'approved' && i.status !== 'approved' && i.status !== 'completed') {
        return false;
      }
      if (statusFilter === 'rejected' && i.status !== 'rejected') {
        return false;
      }
      if (!q) return true;
      return (
        i.docNo.toLowerCase().includes(q) ||
        i.requesterName.toLowerCase().includes(q) ||
        i.machineName.toLowerCase().includes(q) ||
        i.department.toLowerCase().includes(q)
      );
    });
  }, [issues, searchText, statusFilter]);

  return (
    <div className="space-y-6">
      {canCreate && (
        <form
          onSubmit={handleSubmit}
          className="bg-white border border-[#E8E5F1] rounded-2xl p-5 sm:p-6 space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E8E5F1] pb-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#DFEAF5] text-[#2B5B84] flex items-center justify-center">
                <ArrowUpFromLine className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-[#333547]">บันทึกใบเบิกอะไหล่ (Stock Issue)</h2>
                <p className="text-xs text-[#666980]">
                  {!canApprove
                    ? 'คำขอเบิกจะถูกส่งในสถานะ รออนุมัติ (Pending Approval) เพื่อให้ผู้อนุมัติตรวจสอบก่อนตัดยอดสต๊อก'
                    : settings.requireIssueApproval
                      ? 'โหมดรออนุมัติเปิดอยู่: ใบเบิกจะถูกส่งเข้ารายการรออนุมัติก่อนตัดยอด'
                      : 'สิทธิ์ผู้อนุมัติ: บันทึกและอนุมัติตัดยอดคงเหลืออัตโนมัติทันที'}
                </p>
              </div>
            </div>
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#F8F7FC] border border-[#E8E5F1] text-xs">
              <span className="text-[#666980]">สถานะการอนุมัติเริ่มต้น:</span>
              {!canApprove || settings.requireIssueApproval ? (
                <span className="font-semibold text-[#8A5A19] inline-flex items-center gap-1">
                  {!canApprove && <Lock className="w-3.5 h-3.5" />}
                  รออนุมัติ (Pending Approval)
                </span>
              ) : (
                <span className="font-semibold text-[#1F6B52]">อนุมัติทันที (Approved)</span>
              )}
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
              <label className="block text-xs font-medium text-[#333547] mb-1">วันที่เบิก *</label>
              <input
                type="date"
                required
                value={issueDate}
                onChange={(e) => setIssueDate(e.target.value)}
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
              <label className="block text-xs font-medium text-[#333547] mb-1">ผู้เบิก *</label>
              <input
                type="text"
                required
                value={requesterName}
                onChange={(e) => setRequesterName(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-[#E8E5F1] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#333547] mb-1">แผนก *</label>
              <input
                type="text"
                required
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-[#E8E5F1] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#333547] mb-1">เครื่องจักรที่นำไปใช้ *</label>
              <input
                type="text"
                required
                value={machineName}
                onChange={(e) => setMachineName(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-[#E8E5F1] text-sm"
              />
            </div>
          </div>

          {/* Line Picker */}
          <div className="p-4 rounded-2xl bg-[#F8F7FC] border border-[#E8E5F1] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold text-[#333547]">เลือกรายการอะไหล่ที่ต้องการเบิก</div>
              <button
                type="button"
                onClick={() => setScannerOpen(true)}
                className="h-9 px-3.5 rounded-xl bg-[#DFEAF5] text-[#2B5B84] text-xs font-semibold hover:bg-[#CEE0F1] inline-flex items-center gap-1.5"
              >
                <ScanBarcode className="w-4 h-4" />
                สแกนบาร์โค้ด / QR ด้วยกล้อง
              </button>
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
              <div className="lg:col-span-7">
                <PartSelector
                  parts={parts}
                  balances={balances}
                  warehouseCode={warehouseCode}
                  locationCode={locationCode}
                  selectedPartId={selectedPartId}
                  onSelect={handleSelectPart}
                />
              </div>
              <div className="lg:col-span-3">
                <label className="block text-xs text-[#666980] mb-1">
                  จำนวนเบิก (คงเหลือ {formatQty(selectedOnHand)})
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
                  className="w-full h-10 px-4 rounded-xl bg-[#2B5B84] text-white text-xs font-semibold hover:bg-[#224A6C] disabled:opacity-40 inline-flex items-center justify-center gap-1.5"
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
                      <th className="py-2 px-3 text-right">จำนวนเบิก</th>
                      <th className="py-2 px-3 text-right">มูลค่าโดยประมาณ</th>
                      <th className="py-2 px-3 text-right">ลบ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E8E5F1]">
                    {items.map((it) => {
                      const maxAvail = balMap.get(it.partId) ?? 0;
                      return (
                        <tr key={it.partId}>
                          <td className="py-2 px-3 font-mono text-xs text-[#5B468A]">{it.partCode}</td>
                          <td className="py-2 px-3">{it.partName}</td>
                          <td className="py-2 px-3 text-right">
                            <div className="inline-flex items-center gap-1.5 justify-end">
                              <input
                                type="number"
                                min="0.01"
                                max={maxAvail > 0 ? maxAvail : undefined}
                                step="0.01"
                                value={it.qty}
                                onChange={(e) => {
                                  const raw = Math.max(0.01, Number(e.target.value) || 0);
                                  const clamped = maxAvail > 0 ? Math.min(raw, maxAvail) : raw;
                                  setItems((prev) =>
                                    prev.map((x) =>
                                      x.partId === it.partId
                                        ? {
                                            ...x,
                                            qty: clamped,
                                            totalPrice: Number((clamped * x.unitPrice).toFixed(2)),
                                          }
                                        : x
                                    )
                                  );
                                }}
                                className="w-20 h-8 px-2 rounded-lg border border-[#E8E5F1] bg-[#F8F7FC] text-right font-mono tabular-nums text-xs font-semibold"
                              />
                              <span className="text-xs text-[#666980]">
                                {it.unit} (คลัง {formatQty(maxAvail)})
                              </span>
                            </div>
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums">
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
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="เหตุผลการเบิก / หมายเลขใบแจ้งซ่อม (Work Order)"
              className="flex-1 h-10 px-3 rounded-xl border border-[#E8E5F1] text-sm"
            />
            <button
              type="submit"
              disabled={submitting || items.length === 0}
              className="h-11 px-6 rounded-xl bg-[#333547] text-white text-sm font-semibold hover:bg-[#464961] disabled:opacity-40 shrink-0"
            >
              {submitting
                ? 'กำลังบันทึก...'
                : !canApprove || settings.requireIssueApproval
                  ? 'ส่งคำขอใบเบิก (รออนุมัติ)'
                  : 'ยืนยันใบเบิกและอนุมัติ'}
            </button>
          </div>
        </form>
      )}

      {/* Issues History & Approval Queue */}
      <div className="bg-white border border-[#E8E5F1] rounded-2xl p-5 sm:p-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 mb-4">
          <h3 className="text-base font-semibold text-[#333547]">ประวัติใบเบิกและรายการรออนุมัติ</h3>
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <select
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(
                  e.target.value as 'ALL' | 'pending_approval' | 'approved' | 'rejected'
                )
              }
              aria-label="กรองตามสถานะการอนุมัติ"
              className="h-9 px-3 rounded-xl border border-[#E8E5F1] bg-[#F8F7FC] text-xs font-medium text-[#333547]"
            >
              <option value="ALL">ทุกสถานะการอนุมัติ</option>
              <option value="pending_approval">รออนุมัติ (Pending)</option>
              <option value="approved">อนุมัติแล้ว (Approved)</option>
              <option value="rejected">ไม่อนุมัติ (Rejected)</option>
            </select>
            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 text-[#666980] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="ค้นหาเลขที่เอกสาร / ผู้เบิก / เครื่องจักร"
                className="w-full h-9 pl-9 pr-3 rounded-xl border border-[#E8E5F1] bg-[#F8F7FC] text-xs"
              />
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-[#E8E5F1] text-xs text-[#666980]">
                <th className="py-2.5 pr-3">เลขที่เอกสาร</th>
                <th className="py-2.5 px-3">วันที่เบิก</th>
                <th className="py-2.5 px-3">ผู้เบิก / แผนก</th>
                <th className="py-2.5 px-3">เครื่องจักร</th>
                <th className="py-2.5 px-3 text-right">รายการ</th>
                <th className="py-2.5 px-3 text-right">สถานะ</th>
                <th className="py-2.5 pl-3 text-right">จัดการ / อนุมัติ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8E5F1]">
              {filteredIssues.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-xs text-[#666980]">
                    ยังไม่มีรายการเบิกออก
                  </td>
                </tr>
              ) : (
                filteredIssues.map((iss) => {
                  const editable = canEditIssueRecord(iss);
                  return (
                    <tr key={iss.id} className="hover:bg-[#F8F7FC]">
                      <td className="py-2.5 pr-3 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => {
                            setIssueModalMode('view');
                            setActiveIssueId(iss.id);
                          }}
                          className="font-mono text-xs font-semibold text-[#2B5B84] hover:underline text-left"
                        >
                          {iss.docNo}
                        </button>
                      </td>
                      <td className="py-2.5 px-3 text-xs whitespace-nowrap">
                        {formatDate(iss.issueDate, settings.dateCalendar)}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-medium text-[#333547]">{iss.requesterName}</div>
                        <div className="text-xs text-[#666980]">{iss.department}</div>
                      </td>
                      <td className="py-2.5 px-3 text-xs text-[#333547]">{iss.machineName}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        {iss.items.length}
                      </td>
                      <td className="py-2.5 px-3 text-right text-xs font-semibold whitespace-nowrap">
                        {iss.status === 'pending_approval' ? (
                          <span className="inline-block px-2 py-0.5 rounded-lg bg-[#FBF1DF] text-[#8A5A19]">
                            รออนุมัติ (Pending)
                          </span>
                        ) : iss.status === 'rejected' ? (
                          <span className="inline-block px-2 py-0.5 rounded-lg bg-[#F7E4E9] text-[#943B52]">
                            ไม่อนุมัติ (Rejected)
                          </span>
                        ) : (
                          <span className="inline-block px-2 py-0.5 rounded-lg bg-[#DDEFE8] text-[#1F6B52]">
                            อนุมัติแล้ว (Approved)
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 pl-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setIssueModalMode('view');
                              setActiveIssueId(iss.id);
                            }}
                            className="p-1.5 rounded-lg text-[#666980] hover:bg-[#E9E2F5] hover:text-[#333547]"
                            title="ดูรายละเอียดใบเบิก"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDownloadPdf(iss)}
                            disabled={downloadingPdfId === iss.id}
                            className="p-1.5 rounded-lg text-[#5B468A] hover:bg-[#E9E2F5] disabled:opacity-40"
                            title="ดาวน์โหลดเอกสาร PDF"
                          >
                            <FileDown className="w-4 h-4" />
                          </button>
                          {editable && (
                            <button
                              type="button"
                              onClick={() => {
                                setIssueModalMode('edit');
                                setActiveIssueId(iss.id);
                              }}
                              className="p-1.5 rounded-lg text-[#666980] hover:bg-[#DFEAF5] hover:text-[#2B5B84]"
                              title="แก้ไขใบเบิก"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                          )}
                          {iss.status === 'pending_approval' && canApprove && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleDecision(iss.id, 'approved')}
                                className="px-2.5 py-1 rounded-lg bg-[#DDEFE8] text-[#1F6B52] text-xs font-semibold hover:bg-[#CBE5DA] inline-flex items-center gap-1"
                              >
                                <Check className="w-3.5 h-3.5" />
                                อนุมัติ
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDecision(iss.id, 'rejected')}
                                className="px-2.5 py-1 rounded-lg bg-[#F7E4E9] text-[#943B52] text-xs font-semibold hover:bg-[#EED2DA] inline-flex items-center gap-1"
                              >
                                <XCircle className="w-3.5 h-3.5" />
                                ปฏิเสธ
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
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
        title="สแกนเบิกออกอะไหล่ (QR / Barcode)"
        subtitle={`ตรวจสอบสต๊อกคลัง ${warehouseCode}/${locationCode} อัตโนมัติขณะสแกน`}
      />

      {userProfile && (
        <IssueDetailEditModal
          issue={activeIssue}
          initialMode={issueModalMode}
          onClose={() => setActiveIssueId(null)}
          parts={parts}
          balances={balances}
          warehouses={warehouses}
          userProfile={userProfile}
          settings={settings}
          canApprove={Boolean(canApprove)}
          canEdit={Boolean(activeIssue && canEditIssueRecord(activeIssue))}
          onDecision={handleDecision}
          pushToast={pushToast}
        />
      )}
    </div>
  );
};
