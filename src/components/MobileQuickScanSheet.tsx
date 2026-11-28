import React, { useMemo } from 'react';
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Eye,
  Package,
  ScanBarcode,
  Warehouse,
  X,
} from 'lucide-react';
import { useInventory } from '../contexts/InventoryContext';
import { formatCurrency, formatQty } from '../lib/formatters';
import { canAccessRoute, hasPermission } from '../lib/permissions';
import { NavRoute, PartRecord } from '../types/inventory';

interface Props {
  part: PartRecord | null;
  scannedCode?: string;
  onClose: () => void;
  onRescan: () => void;
  onAction: (route: NavRoute, partId: string) => void;
}

export const MobileQuickScanSheet: React.FC<Props> = ({
  part,
  scannedCode,
  onClose,
  onRescan,
  onAction,
}) => {
  const { balances, warehouses, userProfile } = useInventory();

  const partBalances = useMemo(() => {
    if (!part) return [];
    return balances.filter((b) => b.partId === part.id && Number(b.onHand) > 0);
  }, [balances, part]);

  const totalOnHand = useMemo(() => {
    if (!part) return 0;
    return balances
      .filter((b) => b.partId === part.id)
      .reduce((sum, b) => sum + Number(b.onHand || 0), 0);
  }, [balances, part]);

  if (!part) return null;

  const canAddReceipt = hasPermission(userProfile, 'receipts.create');
  const canCreateIssue = hasPermission(userProfile, 'issues.create');
  const canViewParts = canAccessRoute(userProfile, 'parts');

  const isOut = totalOnHand <= 0;
  const isLow = totalOnHand > 0 && totalOnHand <= part.minStock;

  return (
    <div className="no-print fixed inset-0 z-50 lg:hidden flex flex-col justify-end">
      <div
        className="fixed inset-0 bg-[#333547]/50 backdrop-blur-xs"
        onClick={onClose}
      />

      <div className="relative z-10 bg-white/95 backdrop-blur-md rounded-t-3xl border-t border-[#E8E5F1] shadow-2xl max-h-[85vh] flex flex-col pb-[max(1rem,env(safe-area-inset-bottom))]">
        {/* Drag Handle */}
        <div className="pt-3 pb-1 flex justify-center shrink-0">
          <div className="w-10 h-1.5 rounded-full bg-[#D8D3E8]" />
        </div>

        {/* Header */}
        <div className="px-5 pt-2 pb-4 border-b border-[#E8E5F1] flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-[#E9E2F5] text-[#5B468A] flex items-center justify-center shrink-0">
              <Package className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs font-semibold text-[#5B468A]">
                  {part.partCode}
                </span>
                {scannedCode && scannedCode !== part.partCode && (
                  <span className="font-mono text-[11px] text-[#666980] truncate">
                    ({scannedCode})
                  </span>
                )}
              </div>
              <h3 className="text-base font-bold text-[#333547] leading-snug mt-0.5">
                {part.name}
              </h3>
              <p className="text-xs text-[#666980] mt-0.5 truncate">
                {part.categoryName} · {part.machineName || 'ทั่วไป'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="min-w-[44px] min-h-[44px] -mr-2 -mt-1 rounded-xl flex items-center justify-center text-[#666980] hover:bg-[#F8F7FC]"
            aria-label="ปิดหน้าต่าง"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="px-5 py-4 space-y-4 overflow-y-auto">
          {/* Summary Strip */}
          <div className="grid grid-cols-3 gap-2.5">
            <div
              className={`p-3 rounded-2xl border ${
                isOut
                  ? 'bg-[#F7E4E9]/60 border-[#E7C2CC]'
                  : isLow
                    ? 'bg-[#FBF1DF]/70 border-[#EBD2A4]'
                    : 'bg-[#DDEFE8]/60 border-[#BBDCCB]'
              }`}
            >
              <div className="text-[11px] text-[#666980]">คงเหลือรวม</div>
              <div
                className={`text-lg font-bold font-mono tabular-nums mt-0.5 ${
                  isOut
                    ? 'text-[#943B52]'
                    : isLow
                      ? 'text-[#8A5A19]'
                      : 'text-[#1F6B52]'
                }`}
              >
                {formatQty(totalOnHand)}
              </div>
              <div className="text-[11px] text-[#666980]">{part.unit}</div>
            </div>

            <div className="p-3 rounded-2xl bg-[#F8F7FC] border border-[#E8E5F1]">
              <div className="text-[11px] text-[#666980]">จุดสั่งซื้อ (Min)</div>
              <div className="text-lg font-bold font-mono tabular-nums text-[#333547] mt-0.5">
                {formatQty(part.minStock)}
              </div>
              <div className="text-[11px] text-[#666980]">{part.unit}</div>
            </div>

            <div className="p-3 rounded-2xl bg-[#F8F7FC] border border-[#E8E5F1]">
              <div className="text-[11px] text-[#666980]">ราคา/หน่วย</div>
              <div className="text-base font-bold font-mono tabular-nums text-[#333547] mt-1 truncate">
                {formatCurrency(part.unitPrice)}
              </div>
              <div className="text-[11px] text-[#666980]">
                คลัง {part.defaultWarehouse}/{part.defaultLocation}
              </div>
            </div>
          </div>

          {/* Warehouse Stock Breakdown */}
          <div className="rounded-2xl border border-[#E8E5F1] bg-white overflow-hidden">
            <div className="px-3.5 py-2.5 bg-[#F8F7FC] border-b border-[#E8E5F1] flex items-center gap-2 text-xs font-semibold text-[#333547]">
              <Warehouse className="w-3.5 h-3.5 text-[#5B468A]" />
              <span>ยอดคงเหลือแยกตามคลังสินค้า</span>
            </div>
            {partBalances.length === 0 ? (
              <div className="px-3.5 py-3 text-xs text-[#943B52]">
                ยังไม่มียอดคงเหลือในคลังสินค้า
              </div>
            ) : (
              <div className="divide-y divide-[#E8E5F1]">
                {partBalances.map((b) => {
                  const whName =
                    warehouses.find((w) => w.code === b.warehouseCode)?.name || b.warehouseCode;
                  return (
                    <div
                      key={b.id}
                      className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <span className="font-mono font-semibold text-[#5B468A]">
                          {b.warehouseCode}/{b.locationCode}
                        </span>
                        <span className="text-[#666980] ml-2 truncate">{whName}</span>
                      </div>
                      <span className="font-mono tabular-nums font-bold text-[#333547] shrink-0">
                        {formatQty(b.onHand)} {part.unit}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* One-Thumb Action Footer */}
        <div className="px-5 pt-3 border-t border-[#E8E5F1] space-y-2.5 bg-white shrink-0">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {canAddReceipt && (
              <button
                type="button"
                onClick={() => onAction('receipts', part.id)}
                className="w-full min-h-[48px] px-4 rounded-xl bg-[#1F6B52] text-white text-sm font-semibold active:scale-[0.98] transition-transform inline-flex items-center justify-center gap-2 whitespace-nowrap shadow-sm"
              >
                <ArrowDownToLine className="w-4 h-4 shrink-0" />
                <span>รับเข้าอะไหล่นี้ (Add Receipt)</span>
              </button>
            )}

            {canCreateIssue && (
              <button
                type="button"
                onClick={() => onAction('issues', part.id)}
                className="w-full min-h-[48px] px-4 rounded-xl bg-[#333547] text-white text-sm font-semibold active:scale-[0.98] transition-transform inline-flex items-center justify-center gap-2 whitespace-nowrap shadow-sm"
              >
                <ArrowUpFromLine className="w-4 h-4 shrink-0" />
                <span>เบิกออกอะไหล่นี้ (Issue)</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-2.5">
            {canViewParts && (
              <button
                type="button"
                onClick={() => onAction('parts', part.id)}
                className="flex-1 min-h-[44px] px-3 rounded-xl border border-[#E8E5F1] bg-[#F8F7FC] text-xs font-semibold text-[#333547] active:scale-[0.98] transition-transform inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
              >
                <Eye className="w-4 h-4 text-[#5B468A] shrink-0" />
                <span>ดูข้อมูล / พิมพ์ QR</span>
              </button>
            )}

            <button
              type="button"
              onClick={onRescan}
              className="flex-1 min-h-[44px] px-3 rounded-xl bg-[#E9E2F5] text-xs font-semibold text-[#5B468A] active:scale-[0.98] transition-transform inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <ScanBarcode className="w-4 h-4 shrink-0" />
              <span>สแกนชิ้นถัดไป</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
