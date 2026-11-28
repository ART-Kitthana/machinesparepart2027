import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Edit3,
  FileDown,
  FileText,
  Plus,
  Save,
  ScanBarcode,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { BarcodeScannerModal } from './BarcodeScannerModal';
import { PartSelector } from './PartSelector';
import { findPartByScannedCode } from '../lib/codeScanner';
import { formatCurrency, formatDate, formatDateTime, formatQty } from '../lib/formatters';
import { downloadIssuePdf } from '../lib/issuePdf';
import { approveOrRejectIssue, updateStockIssue } from '../services/inventoryService';
import {
  DocumentLineItem,
  PartRecord,
  StockBalanceRecord,
  StockIssueRecord,
  SystemSettingsRecord,
  UserProfile,
  WarehouseRecord,
} from '../types/inventory';

interface Props {
  issue: StockIssueRecord | null;
  initialMode?: 'view' | 'edit';
  onClose: () => void;
  parts: PartRecord[];
  balances: StockBalanceRecord[];
  warehouses: WarehouseRecord[];
  userProfile: UserProfile;
  settings: SystemSettingsRecord;
  canApprove: boolean;
  canEdit: boolean;
  onDecision: (issueId: string, decision: 'approved' | 'rejected') => Promise<void>;
  pushToast: (toast: { type: 'success' | 'error' | 'info'; title: string; message?: string }) => void;
}

export const IssueDetailEditModal: React.FC<Props> = ({
  issue,
  initialMode = 'view',
  onClose,
  parts,
  balances,
  warehouses,
  userProfile,
  settings,
  canApprove,
  canEdit,
  onDecision,
  pushToast,
}) => {
  const [mode, setMode] = useState<'view' | 'edit'>(initialMode);
  const [saving, setSaving] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  const [issueDate, setIssueDate] = useState('');
  const [warehouseCode, setWarehouseCode] = useState('0500');
  const [locationCode, setLocationCode] = useState('GEN');
  const [requesterName, setRequesterName] = useState('');
  const [department, setDepartment] = useState('');
  const [machineName, setMachineName] = useState('');
  const [reason, setReason] = useState('');
  const [items, setItems] = useState<DocumentLineItem[]>([]);
  const [approvalDecision, setApprovalDecision] = useState<'pending_approval' | 'approved' | 'rejected'>('pending_approval');
  const [rejectReasonInput, setRejectReasonInput] = useState('');

  const [addPartId, setAddPartId] = useState('');
  const [addOnHand, setAddOnHand] = useState(0);
  const [addQty, setAddQty] = useState(1);
  const [scannerOpen, setScannerOpen] = useState(false);

  useEffect(() => {
    if (!issue) return;
    setMode(initialMode);
    setIssueDate(issue.issueDate);
    setWarehouseCode(issue.warehouseCode);
    setLocationCode(issue.locationCode);
    setRequesterName(issue.requesterName);
    setDepartment(issue.department);
    setMachineName(issue.machineName);
    setReason(issue.reason || '');
    setItems(issue.items.map((it) => ({ ...it })));
    setApprovalDecision(
      issue.status === 'rejected'
        ? 'rejected'
        : issue.status === 'approved' || issue.status === 'completed'
          ? 'approved'
          : 'pending_approval'
    );
    setRejectReasonInput(issue.rejectReason || '');
    setAddPartId('');
    setAddOnHand(0);
    setAddQty(1);
  }, [issue, initialMode]);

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

  // Maximum allowed qty for an item during edit (if approved/completed at same warehouse/location, include previously deducted qty)
  const getMaxAllowedQty = (partId: string): number => {
    const currentOnHand = balMap.get(partId) ?? 0;
    if (
      issue &&
      (issue.status === 'approved' || issue.status === 'completed') &&
      issue.warehouseCode === warehouseCode &&
      issue.locationCode === locationCode
    ) {
      const oldQty = issue.items.find((x) => x.partId === partId)?.qty || 0;
      return currentOnHand + oldQty;
    }
    return currentOnHand;
  };

  if (!issue) return null;

  const handleAddLine = () => {
    const part = parts.find((p) => p.id === addPartId);
    if (!part || addQty <= 0) return;

    const maxAllowed = getMaxAllowedQty(part.id);
    const alreadyInList = items.find((i) => i.partId === part.id)?.qty || 0;
    if (alreadyInList + addQty > maxAllowed) {
      pushToast({
        type: 'error',
        title: 'สต๊อกไม่เพียงพอ',
        message: `${part.partCode} เบิกได้สูงสุด ${formatQty(maxAllowed)} ${part.unit}`,
      });
      return;
    }

    setItems((prev) => {
      const existing = prev.find((i) => i.partId === part.id);
      if (existing) {
        const nextQty = existing.qty + addQty;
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
          qty: addQty,
          unitPrice: part.unitPrice,
          totalPrice: Number((addQty * part.unitPrice).toFixed(2)),
        },
      ];
    });
    setAddPartId('');
    setAddOnHand(0);
    setAddQty(1);
  };

  const handleScanInEdit = (rawText: string) => {
    const { code, part } = findPartByScannedCode(rawText, parts);
    if (!part) {
      return { found: false, label: `ไม่พบรหัสอะไหล่ "${code || rawText}" ในทะเบียน` };
    }

    const maxAllowed = getMaxAllowedQty(part.id);
    const alreadyInList = items.find((i) => i.partId === part.id)?.qty || 0;
    if (alreadyInList + 1 > maxAllowed) {
      return {
        found: false,
        label: `${part.partCode} สต๊อกคงเหลือไม่พอ (เบิกได้สูงสุด ${formatQty(maxAllowed)} ${part.unit})`,
      };
    }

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
    return { found: true, label: `${part.name} (+1 ${part.unit})` };
  };

  const handleDownloadPdf = async () => {
    setDownloadingPdf(true);
    try {
      await downloadIssuePdf(issue, settings);
      pushToast({
        type: 'success',
        title: 'ดาวน์โหลด PDF สำเร็จ',
        message: `${issue.docNo}.pdf`,
      });
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'สร้างไฟล์ PDF ไม่สำเร็จ',
        message: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setDownloadingPdf(false);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (items.length === 0) {
      pushToast({ type: 'error', title: 'ต้องมีรายการอะไหล่อย่างน้อย 1 รายการ' });
      return;
    }
    setSaving(true);
    try {
      await updateStockIssue(
        issue.id,
        {
          issueDate,
          warehouseCode,
          locationCode,
          requesterName,
          department,
          machineName,
          reason,
          items,
        },
        userProfile
      );

      if (
        canApprove &&
        issue.status === 'pending_approval' &&
        (approvalDecision === 'approved' || approvalDecision === 'rejected')
      ) {
        await approveOrRejectIssue(
          issue.id,
          approvalDecision,
          approvalDecision === 'rejected'
            ? rejectReasonInput.trim() || 'ไม่อนุมัติโดยผู้อนุมัติ'
            : '',
          userProfile
        );
      }

      pushToast({
        type: 'success',
        title: `บันทึกใบเบิก ${issue.docNo} สำเร็จ`,
        message:
          issue.status === 'approved' || issue.status === 'completed' || approvalDecision === 'approved'
            ? 'อัปเดตรายการและปรับปรุงยอดสต๊อกเรียบร้อย'
            : 'อัปเดตรายการในใบเบิกเรียบร้อย',
      });
      setMode('view');
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'แก้ไขใบเบิกไม่สำเร็จ',
        message: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setSaving(false);
    }
  };

  const editTotalAmount = items.reduce((s, it) => s + it.totalPrice, 0);

  return (
    <div className="no-print fixed inset-0 z-50 bg-[#333547]/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white border border-[#E8E5F1] rounded-2xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden shadow-xl">
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#E8E5F1] bg-[#F8F7FC] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#DFEAF5] text-[#2B5B84] flex items-center justify-center shrink-0">
              <FileText className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-base font-bold font-mono text-[#333547]">{issue.docNo}</h3>
                <span
                  className={`text-xs font-semibold ${
                    issue.status === 'pending_approval'
                      ? 'text-[#8A5A19]'
                      : issue.status === 'rejected'
                        ? 'text-[#943B52]'
                        : 'text-[#1F6B52]'
                  }`}
                >
                  {issue.status === 'pending_approval'
                    ? '· รออนุมัติ (Pending)'
                    : issue.status === 'rejected'
                      ? '· ไม่อนุมัติ (Rejected)'
                      : '· อนุมัติแล้ว (Approved)'}
                </span>
              </div>
              <p className="text-xs text-[#666980] truncate">
                {mode === 'edit' ? 'กำลังแก้ไขรายละเอียดและรายการอะไหล่' : 'รายละเอียดใบเบิกอะไหล่'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-[#666980] hover:bg-white shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        {mode === 'view' ? (
          <div className="p-5 sm:p-6 space-y-5 overflow-y-auto flex-1">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 bg-[#F8F7FC] border border-[#E8E5F1] rounded-2xl p-4 text-xs">
              <div>
                <div className="text-[#666980]">วันที่เบิก</div>
                <div className="font-semibold text-[#333547] mt-0.5">
                  {formatDate(issue.issueDate, settings.dateCalendar)}
                </div>
              </div>
              <div>
                <div className="text-[#666980]">คลัง / จุดจัดเก็บ</div>
                <div className="font-mono font-semibold text-[#333547] mt-0.5">
                  {issue.warehouseCode} / {issue.locationCode}
                </div>
              </div>
              <div>
                <div className="text-[#666980]">ผู้เบิก / แผนก</div>
                <div className="font-semibold text-[#333547] mt-0.5">
                  {issue.requesterName} ({issue.department})
                </div>
              </div>
              <div>
                <div className="text-[#666980]">เครื่องจักรที่นำไปใช้</div>
                <div className="font-semibold text-[#333547] mt-0.5">{issue.machineName}</div>
              </div>
              <div>
                <div className="text-[#666980]">ผู้บันทึกรายการ</div>
                <div className="font-medium text-[#333547] mt-0.5">{issue.createdByName || '-'}</div>
              </div>
              <div>
                <div className="text-[#666980]">ผู้อนุมัติ / อัปเดตล่าสุด</div>
                <div className="font-medium text-[#333547] mt-0.5">
                  {issue.approvedByName || '-'} ·{' '}
                  <span className="text-[#666980]">
                    {formatDateTime(issue.updatedAt, settings.dateCalendar)}
                  </span>
                </div>
              </div>
              {issue.reason && (
                <div className="sm:col-span-2 lg:col-span-3">
                  <div className="text-[#666980]">เหตุผลการเบิก / Work Order</div>
                  <div className="font-medium text-[#333547] mt-0.5">{issue.reason}</div>
                </div>
              )}
              {issue.rejectReason && (
                <div className="sm:col-span-2 lg:col-span-3 text-[#943B52]">
                  <div>เหตุผลที่ไม่อนุมัติ</div>
                  <div className="font-semibold mt-0.5">{issue.rejectReason}</div>
                </div>
              )}
            </div>

            <div>
              <h4 className="text-xs font-semibold text-[#333547] mb-2.5">
                รายการอะไหล่ที่เบิก ({issue.items.length} รายการ)
              </h4>
              <div className="border border-[#E8E5F1] rounded-xl overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="bg-[#F8F7FC] border-b border-[#E8E5F1] text-xs text-[#666980]">
                      <th className="py-2.5 px-3 w-12">#</th>
                      <th className="py-2.5 px-3">รหัสสินค้า</th>
                      <th className="py-2.5 px-3">ชื่ออะไหล่</th>
                      <th className="py-2.5 px-3 text-right">จำนวนเบิก</th>
                      <th className="py-2.5 px-3 text-right">ราคา/หน่วย</th>
                      <th className="py-2.5 px-3 text-right">มูลค่ารวม</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E8E5F1]">
                    {issue.items.map((it, idx) => (
                      <tr key={`${it.partId}_${idx}`} className="hover:bg-[#F8F7FC]/60">
                        <td className="py-2.5 px-3 font-mono text-xs text-[#666980]">{idx + 1}</td>
                        <td className="py-2.5 px-3 font-mono text-xs font-semibold text-[#5B468A] whitespace-nowrap">
                          {it.partCode}
                        </td>
                        <td className="py-2.5 px-3 text-[#333547]">{it.partName}</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold whitespace-nowrap">
                          {formatQty(it.qty)}{' '}
                          <span className="text-xs font-sans font-normal text-[#666980]">{it.unit}</span>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-xs text-[#666980]">
                          {formatCurrency(it.unitPrice)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-[#333547]">
                          {formatCurrency(it.totalPrice)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="bg-[#F8F7FC] border-t border-[#E8E5F1] font-semibold">
                      <td colSpan={5} className="py-2.5 px-3 text-right text-xs text-[#666980]">
                        มูลค่ารวมทั้งเอกสาร
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#333547]">
                        {formatCurrency(issue.totalAmount)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#E8E5F1]">
              <div className="flex flex-wrap items-center gap-2">
                {issue.status === 'pending_approval' && canApprove && (
                  <>
                    <button
                      type="button"
                      onClick={() => onDecision(issue.id, 'approved')}
                      className="h-9 px-3.5 rounded-xl bg-[#DDEFE8] text-[#1F6B52] text-xs font-semibold hover:bg-[#CBE5DA] inline-flex items-center gap-1.5"
                    >
                      <Check className="w-4 h-4" />
                      อนุมัติ (Approved)
                    </button>
                    <button
                      type="button"
                      onClick={() => onDecision(issue.id, 'rejected')}
                      className="h-9 px-3.5 rounded-xl bg-[#F7E4E9] text-[#943B52] text-xs font-semibold hover:bg-[#EED2DA] inline-flex items-center gap-1.5"
                    >
                      <XCircle className="w-4 h-4" />
                      ไม่อนุมัติ (Rejected)
                    </button>
                  </>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 ml-auto">
                <button
                  type="button"
                  onClick={handleDownloadPdf}
                  disabled={downloadingPdf}
                  className="h-9 px-4 rounded-xl bg-[#DFEAF5] text-[#2B5B84] text-xs font-semibold hover:bg-[#CEE0F1] disabled:opacity-50 inline-flex items-center gap-1.5"
                >
                  <FileDown className="w-3.5 h-3.5" />
                  {downloadingPdf ? 'กำลังสร้าง PDF...' : 'ดาวน์โหลด PDF'}
                </button>
                {canEdit && issue.status !== 'rejected' && (
                  <button
                    type="button"
                    onClick={() => setMode('edit')}
                    className="h-9 px-4 rounded-xl bg-[#E9E2F5] text-[#5B468A] text-xs font-semibold hover:bg-[#DED3F0] inline-flex items-center gap-1.5"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    แก้ไขใบเบิก
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  className="h-9 px-4 rounded-xl border border-[#E8E5F1] text-xs font-medium text-[#666980] hover:bg-[#F8F7FC]"
                >
                  ปิดหน้าต่าง
                </button>
              </div>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSaveEdit} className="p-5 sm:p-6 space-y-4 overflow-y-auto flex-1">
            {(issue.status === 'approved' || issue.status === 'completed') && (
              <div className="p-3 rounded-xl bg-[#FBF1DF] border border-[#E8D5AC] text-xs text-[#8A5A19]">
                ใบเบิกนี้อนุมัติและตัดสต๊อกแล้ว หากแก้ไขจำนวนหรือเพิ่ม/ลบรายการ ระบบจะปรับยอดคงเหลือในคลังและบันทึกประวัติ Stock Transaction ให้อัตโนมัติ
              </div>
            )}

            {/* Approval Status Field (Approver only can change Pending -> Approved / Rejected) */}
            <div className="p-3.5 rounded-2xl bg-[#F8F7FC] border border-[#E8E5F1] grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
              <div>
                <label className="block text-xs font-medium text-[#333547] mb-1">
                  สถานะการอนุมัติ (Approval Status)
                </label>
                {canApprove && issue.status === 'pending_approval' ? (
                  <select
                    value={approvalDecision}
                    onChange={(e) =>
                      setApprovalDecision(
                        e.target.value as 'pending_approval' | 'approved' | 'rejected'
                      )
                    }
                    className="w-full h-9 px-3 rounded-xl border border-[#E8E5F1] bg-white text-xs font-semibold text-[#333547]"
                  >
                    <option value="pending_approval">รออนุมัติ (Pending Approval)</option>
                    <option value="approved">อนุมัติแล้ว (Approved · ตัดสต๊อกทันที)</option>
                    <option value="rejected">ไม่อนุมัติ (Rejected)</option>
                  </select>
                ) : (
                  <div className="h-9 px-3 rounded-xl border border-[#E8E5F1] bg-white/80 flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#333547]">
                      {issue.status === 'pending_approval'
                        ? 'รออนุมัติ (Pending Approval)'
                        : issue.status === 'rejected'
                          ? 'ไม่อนุมัติ (Rejected)'
                          : 'อนุมัติแล้ว (Approved)'}
                    </span>
                    <span className="text-[11px] text-[#666980]">
                      {!canApprove ? 'เฉพาะ Approver เปลี่ยนสถานะได้' : 'อนุมัติแล้ว'}
                    </span>
                  </div>
                )}
              </div>

              {canApprove && issue.status === 'pending_approval' && approvalDecision === 'rejected' && (
                <div>
                  <label className="block text-xs font-medium text-[#943B52] mb-1">
                    เหตุผลที่ไม่อนุมัติ
                  </label>
                  <input
                    type="text"
                    value={rejectReasonInput}
                    onChange={(e) => setRejectReasonInput(e.target.value)}
                    placeholder="ระบุเหตุผล (ถ้ามี)"
                    className="w-full h-9 px-3 rounded-xl border border-[#E7C2CC] bg-white text-xs"
                  />
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#333547] mb-1">วันที่เบิก *</label>
                <input
                  type="date"
                  required
                  value={issueDate}
                  onChange={(e) => setIssueDate(e.target.value)}
                  className="w-full h-9 px-3 rounded-xl border border-[#E8E5F1] text-xs"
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
                  className="w-full h-9 px-3 rounded-xl border border-[#E8E5F1] font-mono text-xs"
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
                  className="w-full h-9 px-3 rounded-xl border border-[#E8E5F1] font-mono text-xs"
                >
                  {(selectedWarehouse?.locations || ['GEN', 'ASS']).map((loc) => (
                    <option key={loc} value={loc}>
                      {loc}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#333547] mb-1">ผู้เบิก *</label>
                <input
                  type="text"
                  required
                  value={requesterName}
                  onChange={(e) => setRequesterName(e.target.value)}
                  className="w-full h-9 px-3 rounded-xl border border-[#E8E5F1] text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#333547] mb-1">แผนก *</label>
                <input
                  type="text"
                  required
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                  className="w-full h-9 px-3 rounded-xl border border-[#E8E5F1] text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#333547] mb-1">เครื่องจักร *</label>
                <input
                  type="text"
                  required
                  value={machineName}
                  onChange={(e) => setMachineName(e.target.value)}
                  className="w-full h-9 px-3 rounded-xl border border-[#E8E5F1] text-xs"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#333547] mb-1">
                เหตุผลการเบิก / Work Order
              </label>
              <input
                type="text"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="w-full h-9 px-3 rounded-xl border border-[#E8E5F1] text-xs"
              />
            </div>

            {/* Add extra line item inside Edit Mode */}
            <div className="p-3.5 rounded-2xl bg-[#F8F7FC] border border-[#E8E5F1] space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#333547]">เพิ่มรายการอะไหล่ในใบเบิก</span>
                <button
                  type="button"
                  onClick={() => setScannerOpen(true)}
                  className="h-8 px-3 rounded-xl bg-[#DFEAF5] text-[#2B5B84] text-xs font-semibold hover:bg-[#CEE0F1] inline-flex items-center gap-1.5"
                >
                  <ScanBarcode className="w-3.5 h-3.5" />
                  สแกนเพิ่มรายการ
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                <div className="sm:col-span-7">
                  <PartSelector
                    parts={parts}
                    balances={balances}
                    warehouseCode={warehouseCode}
                    locationCode={locationCode}
                    selectedPartId={addPartId}
                    onSelect={(part, onHand) => {
                      setAddPartId(part.id);
                      setAddOnHand(onHand);
                    }}
                  />
                </div>
                <div className="sm:col-span-3">
                  <label className="block text-[11px] text-[#666980] mb-1">
                    จำนวน (คงเหลือ {formatQty(addOnHand)})
                  </label>
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={addQty}
                    onChange={(e) => setAddQty(Number(e.target.value))}
                    className="w-full h-10 px-2.5 rounded-xl border border-[#E8E5F1] bg-white font-mono text-xs"
                  />
                </div>
                <div className="sm:col-span-2">
                  <button
                    type="button"
                    onClick={handleAddLine}
                    disabled={!addPartId || addQty <= 0}
                    className="w-full h-10 px-3 rounded-xl bg-[#2B5B84] text-white text-xs font-semibold hover:bg-[#224A6C] disabled:opacity-40 inline-flex items-center justify-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    เพิ่ม
                  </button>
                </div>
              </div>
            </div>

            {/* Editable Items Table */}
            <div className="border border-[#E8E5F1] rounded-xl overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-[#F8F7FC] border-b border-[#E8E5F1] text-xs text-[#666980]">
                    <th className="py-2 px-3">รหัส</th>
                    <th className="py-2 px-3">ชื่ออะไหล่</th>
                    <th className="py-2 px-3 text-right">จำนวนเบิก</th>
                    <th className="py-2 px-3 text-right">รวมเงิน</th>
                    <th className="py-2 px-3 text-right">ลบ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E8E5F1]">
                  {items.map((it) => {
                    const maxAllowed = getMaxAllowedQty(it.partId);
                    return (
                      <tr key={it.partId}>
                        <td className="py-2 px-3 font-mono text-xs text-[#5B468A]">{it.partCode}</td>
                        <td className="py-2 px-3 text-xs">{it.partName}</td>
                        <td className="py-2 px-3 text-right">
                          <div className="inline-flex items-center gap-1.5 justify-end">
                            <input
                              type="number"
                              min="0.01"
                              max={maxAllowed > 0 ? maxAllowed : undefined}
                              step="0.01"
                              value={it.qty}
                              onChange={(e) => {
                                const raw = Math.max(0.01, Number(e.target.value) || 0);
                                const clamped = maxAllowed > 0 ? Math.min(raw, maxAllowed) : raw;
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
                            <span className="text-[11px] text-[#666980]">
                              {it.unit} (สูงสุด {formatQty(maxAllowed)})
                            </span>
                          </div>
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums text-xs font-semibold">
                          {formatCurrency(it.totalPrice)}
                        </td>
                        <td className="py-2 px-3 text-right">
                          <button
                            type="button"
                            disabled={items.length <= 1}
                            onClick={() =>
                              setItems((prev) => prev.filter((x) => x.partId !== it.partId))
                            }
                            className="p-1 text-[#943B52] hover:bg-[#F7E4E9] rounded-lg disabled:opacity-30"
                            title={items.length <= 1 ? 'ต้องเหลืออย่างน้อย 1 รายการ' : 'ลบรายการนี้'}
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

            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#E8E5F1]">
              <div className="text-xs text-[#666980]">
                มูลค่ารวมใหม่:{' '}
                <strong className="font-mono text-sm text-[#333547]">
                  {formatCurrency(editTotalAmount)}
                </strong>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setMode('view')}
                  className="h-9 px-4 rounded-xl border border-[#E8E5F1] text-xs font-medium text-[#666980]"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={saving || items.length === 0}
                  className="h-9 px-5 rounded-xl bg-[#333547] text-white text-xs font-semibold hover:bg-[#464961] disabled:opacity-40 inline-flex items-center gap-1.5"
                >
                  <Save className="w-3.5 h-3.5" />
                  {saving ? 'กำลังบันทึก...' : 'บันทึกการแก้ไข'}
                </button>
              </div>
            </div>
          </form>
        )}
      </div>

      <BarcodeScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onScanCode={handleScanInEdit}
        allowContinuous
        title="สแกนเพิ่มอะไหล่เข้าใบเบิก"
        subtitle={`คลัง ${warehouseCode}/${locationCode}`}
      />
    </div>
  );
};
