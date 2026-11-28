import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Edit3,
  Eye,
  Plus,
  Printer,
  QrCode,
  ScanBarcode,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { BarcodeScannerModal } from '../components/BarcodeScannerModal';
import { QrLabelPrintModal } from '../components/QrLabelPrintModal';
import { useInventory } from '../contexts/InventoryContext';
import { findPartByScannedCode } from '../lib/codeScanner';
import {
  exportToCsv,
  exportToExcel,
  formatCurrency,
  formatDateTime,
  formatQty,
} from '../lib/formatters';
import { hasPermission } from '../lib/permissions';
import { removePart, savePart } from '../services/inventoryService';
import { PartRecord } from '../types/inventory';
import { TxTypeText } from './DashboardPage';

interface Props {
  preselectedPart?: { partId: string; nonce: number } | null;
  onConsumePreselected?: () => void;
}

export const PartsPage: React.FC<Props> = ({ preselectedPart, onConsumePreselected }) => {
  const {
    parts,
    balances,
    categories,
    warehouses,
    transactions,
    userProfile,
    settings,
    pushToast,
    triggerSeed492,
  } = useInventory();

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [warehouseFilter, setWarehouseFilter] = useState('ALL');
  const [locationFilter, setLocationFilter] = useState('ALL');
  const [stockFilter, setStockFilter] = useState<'ALL' | 'NORMAL' | 'LOW' | 'OUT'>('ALL');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingPart, setEditingPart] = useState<PartRecord | null>(null);
  const [detailPart, setDetailPart] = useState<PartRecord | null>(null);
  const [saving, setSaving] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [qrPrintParts, setQrPrintParts] = useState<PartRecord[] | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const lastHandledNonceRef = useRef<number | null>(null);

  useEffect(() => {
    if (!preselectedPart || lastHandledNonceRef.current === preselectedPart.nonce) return;
    const part = parts.find((p) => p.id === preselectedPart.partId);
    if (!part) return;
    lastHandledNonceRef.current = preselectedPart.nonce;
    setSearch(part.partCode);
    setPage(1);
    setDetailPart(part);
    onConsumePreselected?.();
  }, [preselectedPart, parts, onConsumePreselected]);

  const [form, setForm] = useState({
    partCode: '',
    name: '',
    categoryId: 'CAT-0702',
    unit: 'ชิ้น',
    machineName: '',
    defaultWarehouse: '0500',
    defaultLocation: 'GEN',
    unitPrice: 0,
    minStock: 5,
    status: 'active' as 'active' | 'inactive',
    initialOnHand: 0,
  });

  const canCreate = hasPermission(userProfile, 'parts.create');
  const canEdit = hasPermission(userProfile, 'parts.edit');
  const canDelete = hasPermission(userProfile, 'parts.delete');

  const stockByPart = useMemo(() => {
    const map = new Map<string, number>();
    balances.forEach((b) => {
      if (warehouseFilter !== 'ALL' && b.warehouseCode !== warehouseFilter) return;
      if (locationFilter !== 'ALL' && b.locationCode !== locationFilter) return;
      map.set(b.partId, (map.get(b.partId) || 0) + Number(b.onHand || 0));
    });
    return map;
  }, [balances, warehouseFilter, locationFilter]);

  const availableLocations = useMemo(() => {
    const locs = new Set<string>();
    warehouses.forEach((w) => w.locations.forEach((l) => locs.add(l)));
    return Array.from(locs);
  }, [warehouses]);

  const filteredParts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return parts.filter((p) => {
      const onHand = stockByPart.get(p.id) ?? 0;
      if (q) {
        const match =
          p.partCode.toLowerCase().includes(q) ||
          p.name.toLowerCase().includes(q) ||
          (p.machineName || '').toLowerCase().includes(q) ||
          p.defaultLocation.toLowerCase().includes(q);
        if (!match) return false;
      }
      if (categoryFilter !== 'ALL' && p.categoryId !== categoryFilter) return false;
      if (warehouseFilter !== 'ALL' && p.defaultWarehouse !== warehouseFilter) return false;
      if (locationFilter !== 'ALL' && p.defaultLocation !== locationFilter) return false;
      if (stockFilter === 'OUT' && onHand > 0) return false;
      if (stockFilter === 'LOW' && !(onHand > 0 && onHand <= p.minStock)) return false;
      if (stockFilter === 'NORMAL' && onHand <= p.minStock) return false;
      return true;
    });
  }, [parts, search, categoryFilter, warehouseFilter, locationFilter, stockFilter, stockByPart]);

  const totalPages = Math.max(1, Math.ceil(filteredParts.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedParts = filteredParts.slice((safePage - 1) * pageSize, safePage * pageSize);

  const selectedPartsList = useMemo(
    () => parts.filter((p) => selectedIds.includes(p.id)),
    [parts, selectedIds]
  );

  const allPageSelected =
    pagedParts.length > 0 && pagedParts.every((p) => selectedIds.includes(p.id));

  const toggleSelectPage = () => {
    if (allPageSelected) {
      const pageSet = new Set(pagedParts.map((p) => p.id));
      setSelectedIds((prev) => prev.filter((id) => !pageSet.has(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...pagedParts.map((p) => p.id)])));
    }
  };

  const toggleSelectOne = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleScanPart = (rawText: string) => {
    const { code, part } = findPartByScannedCode(rawText, parts);
    if (part) {
      setSearch(part.partCode);
      setPage(1);
      setDetailPart(part);
      pushToast({
        type: 'success',
        title: `พบอะไหล่: ${part.partCode}`,
        message: part.name,
      });
      return { found: true, label: `${part.name} (คลัง ${part.defaultWarehouse}/${part.defaultLocation})` };
    }
    if (code) {
      setSearch(code);
      setPage(1);
    }
    pushToast({
      type: 'error',
      title: 'ไม่พบอะไหล่ในทะเบียน',
      message: `รหัสที่สแกน: ${code || rawText}`,
    });
    return { found: false, label: `ไม่พบรหัส ${code || rawText} ในทะเบียนอะไหล่` };
  };

  const openCreateModal = () => {
    setEditingPart(null);
    setForm({
      partCode: '',
      name: '',
      categoryId: categories[0]?.id || 'CAT-0702',
      unit: 'ชิ้น',
      machineName: 'เครื่องจักรสายการผลิตหลัก (General)',
      defaultWarehouse: warehouses[0]?.code || '0500',
      defaultLocation: warehouses[0]?.locations[0] || 'GEN',
      unitPrice: 0,
      minStock: 5,
      status: 'active',
      initialOnHand: 0,
    });
    setModalOpen(true);
  };

  const openEditModal = (p: PartRecord) => {
    setEditingPart(p);
    setForm({
      partCode: p.partCode,
      name: p.name,
      categoryId: p.categoryId,
      unit: p.unit,
      machineName: p.machineName || '',
      defaultWarehouse: p.defaultWarehouse,
      defaultLocation: p.defaultLocation,
      unitPrice: p.unitPrice,
      minStock: p.minStock,
      status: p.status,
      initialOnHand: stockByPart.get(p.id) ?? 0,
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile) return;
    setSaving(true);
    try {
      const cat = categories.find((c) => c.id === form.categoryId);
      await savePart(
        {
          ...form,
          categoryName: cat?.name || 'ทั่วไป',
        },
        Boolean(editingPart),
        userProfile
      );
      pushToast({
        type: 'success',
        title: editingPart ? 'แก้ไขข้อมูลอะไหล่สำเร็จ' : 'เพิ่มอะไหล่ใหม่สำเร็จ',
        message: `${form.partCode} · ${form.name}`,
      });
      setModalOpen(false);
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'บันทึกไม่สำเร็จ',
        message: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (p: PartRecord) => {
    if (!userProfile) return;
    try {
      await removePart(p.id, userProfile);
      pushToast({ type: 'success', title: `ลบอะไหล่ ${p.partCode} แล้ว` });
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'ลบไม่สำเร็จ',
        message: err instanceof Error ? err.message : String(err),
      });
    }
  };

  const buildExportRows = () =>
    filteredParts.map((p) => {
      const onHand = stockByPart.get(p.id) ?? 0;
      return {
        รหัสสินค้า: p.partCode,
        ชื่ออะไหล่: p.name,
        หมวดหมู่: p.categoryName,
        เครื่องจักร: p.machineName || '-',
        คลัง: p.defaultWarehouse,
        ตำแหน่งจัดเก็บ: p.defaultLocation,
        หน่วย: p.unit,
        ราคาต่อหน่วย: p.unitPrice,
        จำนวนขั้นต่ำ: p.minStock,
        ยอดคงเหลือ: onHand,
        มูลค่ารวม: Number((onHand * p.unitPrice).toFixed(2)),
      };
    });

  const detailBalances = useMemo(
    () => (detailPart ? balances.filter((b) => b.partId === detailPart.id) : []),
    [balances, detailPart]
  );

  const detailTxs = useMemo(
    () => (detailPart ? transactions.filter((t) => t.partId === detailPart.id).slice(0, 30) : []),
    [transactions, detailPart]
  );

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="bg-white border border-[#E8E5F1] rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-2 flex-1 max-w-xl">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#666980] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="ค้นหารหัสสินค้า, ชื่ออะไหล่, เครื่องจักร..."
                className="w-full h-10 pl-10 pr-4 rounded-xl border border-[#E8E5F1] bg-[#F8F7FC] text-sm text-[#333547] focus:outline-none focus:border-[#5B468A]"
              />
            </div>
            <button
              type="button"
              onClick={() => setScannerOpen(true)}
              className="h-10 px-3.5 rounded-xl bg-[#E9E2F5] text-[#5B468A] text-xs font-semibold hover:bg-[#DED3F0] inline-flex items-center gap-1.5 shrink-0"
              title="สแกน QR Code หรือ Barcode ด้วยกล้อง"
            >
              <ScanBarcode className="w-4 h-4" />
              <span className="hidden sm:inline">สแกนค้นหา</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {selectedPartsList.length > 0 && (
              <button
                type="button"
                onClick={() => setQrPrintParts(selectedPartsList)}
                className="h-10 px-3.5 rounded-xl bg-[#DFEAF5] text-[#2B5B84] text-xs font-semibold hover:bg-[#CEE0F1] inline-flex items-center gap-1.5"
              >
                <QrCode className="w-4 h-4" />
                พิมพ์ป้าย QR ({selectedPartsList.length})
              </button>
            )}
            <button
              type="button"
              onClick={() => exportToExcel(buildExportRows(), 'spare-parts-catalog', 'Parts')}
              className="h-10 px-3.5 rounded-xl border border-[#E8E5F1] bg-white text-xs font-medium text-[#333547] hover:bg-[#F8F7FC] inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              Excel
            </button>
            <button
              type="button"
              onClick={() => exportToCsv(buildExportRows(), 'spare-parts-catalog')}
              className="h-10 px-3.5 rounded-xl border border-[#E8E5F1] bg-white text-xs font-medium text-[#333547] hover:bg-[#F8F7FC] inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              CSV
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="h-10 px-3.5 rounded-xl border border-[#E8E5F1] bg-white text-xs font-medium text-[#333547] hover:bg-[#F8F7FC] inline-flex items-center gap-1.5"
            >
              <Printer className="w-3.5 h-3.5" />
              พิมพ์ / PDF
            </button>
            {canCreate && parts.length === 0 && (
              <button
                type="button"
                onClick={triggerSeed492}
                className="h-10 px-4 rounded-xl bg-[#E9E2F5] text-[#5B468A] text-xs font-semibold hover:bg-[#DED3F0]"
              >
                นำเข้า 492 รายการ
              </button>
            )}
            {canCreate && (
              <button
                type="button"
                onClick={openCreateModal}
                className="h-10 px-4 rounded-xl bg-[#333547] text-white text-xs font-semibold hover:bg-[#464961] inline-flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                เพิ่มอะไหล่ใหม่
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <select
            value={categoryFilter}
            onChange={(e) => {
              setCategoryFilter(e.target.value);
              setPage(1);
            }}
            className="h-9 px-3 rounded-xl border border-[#E8E5F1] bg-[#F8F7FC] text-xs text-[#333547]"
          >
            <option value="ALL">ทุกหมวดหมู่</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.code} · {c.name}
              </option>
            ))}
          </select>

          <select
            value={warehouseFilter}
            onChange={(e) => {
              setWarehouseFilter(e.target.value);
              setPage(1);
            }}
            className="h-9 px-3 rounded-xl border border-[#E8E5F1] bg-[#F8F7FC] text-xs text-[#333547]"
          >
            <option value="ALL">ทุกคลังสินค้า</option>
            {warehouses.map((w) => (
              <option key={w.id} value={w.code}>
                คลัง {w.code}
              </option>
            ))}
          </select>

          <select
            value={locationFilter}
            onChange={(e) => {
              setLocationFilter(e.target.value);
              setPage(1);
            }}
            className="h-9 px-3 rounded-xl border border-[#E8E5F1] bg-[#F8F7FC] text-xs text-[#333547]"
          >
            <option value="ALL">ทุกตำแหน่งจัดเก็บ</option>
            {availableLocations.map((loc) => (
              <option key={loc} value={loc}>
                Location: {loc}
              </option>
            ))}
          </select>

          <select
            value={stockFilter}
            onChange={(e) => {
              setStockFilter(e.target.value as 'ALL' | 'NORMAL' | 'LOW' | 'OUT');
              setPage(1);
            }}
            className="h-9 px-3 rounded-xl border border-[#E8E5F1] bg-[#F8F7FC] text-xs text-[#333547]"
          >
            <option value="ALL">สถานะสต๊อกทั้งหมด</option>
            <option value="NORMAL">ปกติ</option>
            <option value="LOW">ใกล้หมด (ต่ำกว่า Min)</option>
            <option value="OUT">สินค้าหมด (0)</option>
          </select>
        </div>
      </div>

      {/* Parts Table */}
      <div className="bg-white border border-[#E8E5F1] rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#F8F7FC] border-b border-[#E8E5F1] text-xs font-medium text-[#666980]">
                <th className="no-print py-3 pl-4 pr-2 w-9">
                  <input
                    type="checkbox"
                    checked={allPageSelected}
                    onChange={toggleSelectPage}
                    className="rounded accent-[#5B468A] cursor-pointer"
                    title="เลือกทั้งหมดในหน้านี้"
                  />
                </th>
                <th className="py-3 px-4">รหัสสินค้า</th>
                <th className="py-3 px-4">ชื่ออะไหล่</th>
                <th className="py-3 px-4">หมวดหมู่</th>
                <th className="py-3 px-4">คลัง / จุดเก็บ</th>
                <th className="py-3 px-4 text-right">ราคา/หน่วย</th>
                <th className="py-3 px-4 text-right">ขั้นต่ำ</th>
                <th className="py-3 px-4 text-right">คงเหลือ</th>
                <th className="py-3 px-4 text-right">สถานะ</th>
                <th className="no-print py-3 px-4 text-right">จัดการ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8E5F1] text-sm">
              {pagedParts.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-12 text-center text-sm text-[#666980]">
                    ไม่พบรายการอะไหล่ที่ตรงกับเงื่อนไขการค้นหา
                  </td>
                </tr>
              ) : (
                pagedParts.map((p) => {
                  const onHand = stockByPart.get(p.id) ?? 0;
                  const checked = selectedIds.includes(p.id);
                  return (
                    <tr key={p.id} className="hover:bg-[#F8F7FC]/80 transition-colors">
                      <td className="no-print py-2.5 pl-4 pr-2">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleSelectOne(p.id)}
                          className="rounded accent-[#5B468A] cursor-pointer"
                        />
                      </td>
                      <td className="py-2.5 px-4 font-mono text-xs font-semibold text-[#5B468A] whitespace-nowrap">
                        {p.partCode}
                      </td>
                      <td className="py-2.5 px-4 max-w-[280px]">
                        <div className="font-medium text-[#333547] truncate">{p.name}</div>
                        <div className="text-xs text-[#666980] truncate">{p.machineName || '-'}</div>
                      </td>
                      <td className="py-2.5 px-4 text-xs text-[#666980] max-w-[160px] truncate">
                        {p.categoryName}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-xs text-[#333547] whitespace-nowrap">
                        {p.defaultWarehouse} · {p.defaultLocation}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-xs text-[#333547]">
                        {formatCurrency(p.unitPrice)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-xs text-[#666980]">
                        {formatQty(p.minStock)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-[#333547] whitespace-nowrap">
                        {formatQty(onHand)}{' '}
                        <span className="text-xs font-sans font-normal text-[#666980]">
                          {p.unit}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-right text-xs font-semibold whitespace-nowrap">
                        {onHand <= 0 ? (
                          <span className="text-[#943B52]">หมด</span>
                        ) : onHand <= p.minStock ? (
                          <span className="text-[#8A5A19]">ใกล้หมด</span>
                        ) : (
                          <span className="text-[#1F6B52]">ปกติ</span>
                        )}
                      </td>
                      <td className="no-print py-2.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setQrPrintParts([p])}
                            className="p-1.5 rounded-lg text-[#666980] hover:bg-[#DFEAF5] hover:text-[#2B5B84]"
                            title="สร้าง / พิมพ์ป้าย QR Code"
                          >
                            <QrCode className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDetailPart(p)}
                            className="p-1.5 rounded-lg text-[#666980] hover:bg-[#E9E2F5] hover:text-[#333547]"
                            title="ดู Stock Card"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => openEditModal(p)}
                              className="p-1.5 rounded-lg text-[#666980] hover:bg-[#DFEAF5] hover:text-[#2B5B84]"
                              title="แก้ไข"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => handleDelete(p)}
                              className="p-1.5 rounded-lg text-[#666980] hover:bg-[#F7E4E9] hover:text-[#943B52]"
                              title="ลบ"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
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

        {/* Pagination Footer */}
        <div className="no-print px-4 py-3 border-t border-[#E8E5F1] bg-[#F8F7FC] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-[#666980]">
          <div className="flex items-center gap-2">
            <span>
              แสดง {filteredParts.length === 0 ? 0 : (safePage - 1) * pageSize + 1} -{' '}
              {Math.min(safePage * pageSize, filteredParts.length)} จาก{' '}
              <strong className="text-[#333547] font-mono">{filteredParts.length}</strong> รายการ
            </span>
            <select
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setPage(1);
              }}
              className="h-8 px-2 rounded-lg border border-[#E8E5F1] bg-white text-[#333547]"
            >
              <option value={25}>25 / หน้า</option>
              <option value={50}>50 / หน้า</option>
              <option value={100}>100 / หน้า</option>
            </select>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="h-8 px-2.5 rounded-lg border border-[#E8E5F1] bg-white text-[#333547] disabled:opacity-40 hover:bg-[#E9E2F5]/40"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="px-2 font-mono tabular-nums text-[#333547]">
              {safePage} / {totalPages}
            </span>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="h-8 px-2.5 rounded-lg border border-[#E8E5F1] bg-white text-[#333547] disabled:opacity-40 hover:bg-[#E9E2F5]/40"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Add/Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-[#333547]/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#E8E5F1] rounded-2xl w-full max-w-xl p-6 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-5">
              <h3 className="text-lg font-semibold text-[#333547]">
                {editingPart ? `แก้ไขอำไหล่: ${editingPart.partCode}` : 'เพิ่มรายการอะไหล่ใหม่'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-2 rounded-lg text-[#666980] hover:bg-[#F8F7FC]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#333547] mb-1">รหัสสินค้า *</label>
                  <input
                    type="text"
                    required
                    disabled={Boolean(editingPart)}
                    value={form.partCode}
                    onChange={(e) => setForm({ ...form, partCode: e.target.value })}
                    placeholder="เช่น 0702002699"
                    className="w-full h-10 px-3 rounded-xl border border-[#E8E5F1] bg-white font-mono text-sm disabled:bg-[#F8F7FC]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#333547] mb-1">หมวดหมู่ *</label>
                  <select
                    value={form.categoryId}
                    onChange={(e) => setForm({ ...form, categoryId: e.target.value })}
                    className="w-full h-10 px-3 rounded-xl border border-[#E8E5F1] bg-white text-sm"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#333547] mb-1">ชื่อสินค้า / อะไหล่ *</label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="w-full h-10 px-3 rounded-xl border border-[#E8E5F1] bg-white text-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#333547] mb-1">หน่วยนับ *</label>
                  <input
                    type="text"
                    required
                    value={form.unit}
                    onChange={(e) => setForm({ ...form, unit: e.target.value })}
                    className="w-full h-10 px-3 rounded-xl border border-[#E8E5F1] bg-white text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#333547] mb-1">คลังหลัก *</label>
                  <select
                    value={form.defaultWarehouse}
                    onChange={(e) => setForm({ ...form, defaultWarehouse: e.target.value })}
                    className="w-full h-10 px-3 rounded-xl border border-[#E8E5F1] bg-white text-sm font-mono"
                  >
                    {warehouses.map((w) => (
                      <option key={w.id} value={w.code}>
                        {w.code}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#333547] mb-1">ตำแหน่งจัดเก็บ *</label>
                  <input
                    type="text"
                    required
                    value={form.defaultLocation}
                    onChange={(e) => setForm({ ...form, defaultLocation: e.target.value })}
                    className="w-full h-10 px-3 rounded-xl border border-[#E8E5F1] bg-white text-sm font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#333547] mb-1">เครื่องจักร / สายการผลิต</label>
                <input
                  type="text"
                  value={form.machineName}
                  onChange={(e) => setForm({ ...form, machineName: e.target.value })}
                  className="w-full h-10 px-3 rounded-xl border border-[#E8E5F1] bg-white text-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#333547] mb-1">ราคาต่อหน่วย (฿)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={form.unitPrice}
                    onChange={(e) => setForm({ ...form, unitPrice: Number(e.target.value) })}
                    className="w-full h-10 px-3 rounded-xl border border-[#E8E5F1] bg-white font-mono text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#333547] mb-1">จำนวนขั้นต่ำ (Min)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={form.minStock}
                    onChange={(e) => setForm({ ...form, minStock: Number(e.target.value) })}
                    className="w-full h-10 px-3 rounded-xl border border-[#E8E5F1] bg-white font-mono text-sm"
                  />
                </div>
                {!editingPart && (
                  <div>
                    <label className="block text-xs font-medium text-[#333547] mb-1">ยอดตั้งต้น</label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={form.initialOnHand}
                      onChange={(e) => setForm({ ...form, initialOnHand: Number(e.target.value) })}
                      className="w-full h-10 px-3 rounded-xl border border-[#E8E5F1] bg-white font-mono text-sm"
                    />
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#E8E5F1]">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-[#E8E5F1] text-xs font-medium text-[#666980]"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-xl bg-[#333547] text-white text-xs font-semibold hover:bg-[#464961] disabled:opacity-50"
                >
                  {saving ? 'กำลังบันทึก...' : 'บันทึกข้อมูล'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Stock Card Slide-Over Drawer */}
      {detailPart && (
        <div className="fixed inset-0 z-50 bg-[#333547]/40 backdrop-blur-xs flex justify-end">
          <div className="bg-white w-full max-w-xl h-full overflow-y-auto p-6 border-l border-[#E8E5F1]">
            <div className="flex items-start justify-between gap-4 pb-4 border-b border-[#E8E5F1]">
              <div>
                <div className="text-xs font-mono font-semibold text-[#5B468A]">
                  {detailPart.partCode}
                </div>
                <h3 className="text-lg font-bold text-[#333547] mt-0.5">{detailPart.name}</h3>
                <p className="text-xs text-[#666980] mt-1">
                  {detailPart.categoryName} · {detailPart.machineName || '-'}
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setQrPrintParts([detailPart])}
                  className="h-9 px-3 rounded-xl bg-[#E9E2F5] text-[#5B468A] text-xs font-semibold hover:bg-[#DED3F0] inline-flex items-center gap-1.5"
                >
                  <QrCode className="w-4 h-4" />
                  พิมพ์ป้าย QR
                </button>
                <button
                  type="button"
                  onClick={() => setDetailPart(null)}
                  className="p-2 rounded-lg text-[#666980] hover:bg-[#F8F7FC]"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="mt-5 space-y-6">
              <div>
                <h4 className="text-xs font-semibold text-[#666980] mb-2">
                  ยอดคงเหลือแยกตามคลังและตำแหน่งจัดเก็บ
                </h4>
                <div className="border border-[#E8E5F1] rounded-xl divide-y divide-[#E8E5F1]">
                  {detailBalances.length === 0 ? (
                    <div className="p-4 text-xs text-[#666980]">ยังไม่มียอดคงเหลือ</div>
                  ) : (
                    detailBalances.map((b) => (
                      <div key={b.id} className="px-4 py-3 flex items-center justify-between text-sm">
                        <span className="font-mono text-xs text-[#333547]">
                          คลัง {b.warehouseCode} / {b.locationCode}
                        </span>
                        <span className="font-mono tabular-nums font-bold text-[#333547]">
                          {formatQty(b.onHand)} {detailPart.unit}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div>
                <h4 className="text-xs font-semibold text-[#666980] mb-2">
                  ประวัติ Stock Card (30 รายการล่าสุด)
                </h4>
                <div className="border border-[#E8E5F1] rounded-xl divide-y divide-[#E8E5F1]">
                  {detailTxs.length === 0 ? (
                    <div className="p-4 text-xs text-[#666980]">ยังไม่มีประวัติเคลื่อนไหว</div>
                  ) : (
                    detailTxs.map((tx) => (
                      <div key={tx.id} className="p-3 text-xs space-y-1">
                        <div className="flex items-center justify-between">
                          <TxTypeText type={tx.txType} />
                          <span className="font-mono text-[#666980]">
                            {formatDateTime(tx.createdAt, settings.dateCalendar)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="font-mono text-[#333547]">
                            {tx.docNo} · {tx.warehouseCode}/{tx.locationCode}
                          </span>
                          <span className="font-mono tabular-nums">
                            จำนวน {formatQty(tx.qty)} → คงเหลือ{' '}
                            <strong>{formatQty(tx.balanceAfter)}</strong>
                          </span>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* QR Code Label Print Modal */}
      <QrLabelPrintModal
        open={Boolean(qrPrintParts)}
        partsToPrint={qrPrintParts || []}
        onClose={() => setQrPrintParts(null)}
      />

      {/* Camera Barcode / QR Quick Lookup Scanner */}
      <BarcodeScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onScanCode={handleScanPart}
        title="สแกนค้นหาอะไหล่ (QR / Barcode)"
        subtitle="สแกนป้ายอะไหล่เพื่อเปิดดู Stock Card และยอดคงเหลือทันที"
      />
    </div>
  );
};
