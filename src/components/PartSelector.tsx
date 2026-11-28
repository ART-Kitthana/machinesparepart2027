import React, { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { PartRecord, StockBalanceRecord } from '../types/inventory';
import { formatQty } from '../lib/formatters';

interface Props {
  parts: PartRecord[];
  balances: StockBalanceRecord[];
  warehouseCode: string;
  locationCode: string;
  selectedPartId: string;
  onSelect: (part: PartRecord, currentOnHand: number) => void;
}

export const PartSelector: React.FC<Props> = ({
  parts,
  balances,
  warehouseCode,
  locationCode,
  selectedPartId,
  onSelect,
}) => {
  const [queryText, setQueryText] = useState('');
  const [open, setOpen] = useState(false);

  const balMap = useMemo(() => {
    const map = new Map<string, number>();
    balances.forEach((b) => {
      if (b.warehouseCode === warehouseCode && b.locationCode === locationCode) {
        map.set(b.partId, b.onHand);
      }
    });
    return map;
  }, [balances, warehouseCode, locationCode]);

  const selectedPart = useMemo(
    () => parts.find((p) => p.id === selectedPartId),
    [parts, selectedPartId]
  );

  const filtered = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    const list = q
      ? parts.filter(
          (p) =>
            p.partCode.toLowerCase().includes(q) ||
            p.name.toLowerCase().includes(q) ||
            (p.machineName || '').toLowerCase().includes(q)
        )
      : parts;
    return list.slice(0, 40);
  }, [parts, queryText]);

  return (
    <div className="relative">
      <div
        onClick={() => setOpen((o) => !o)}
        className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-[#E8E5F1] bg-white text-sm text-[#333547] flex items-center justify-between gap-2 cursor-pointer hover:border-[#5B468A]"
      >
        <div className="truncate">
          {selectedPart ? (
            <span>
              <span className="font-mono font-medium text-[#5B468A] mr-2">
                {selectedPart.partCode}
              </span>
              {selectedPart.name}
            </span>
          ) : (
            <span className="text-[#666980]">ค้นหาและเลือกอะไหล่...</span>
          )}
        </div>
        {selectedPart && (
          <span className="text-xs font-mono tabular-nums text-[#666980] shrink-0">
            คงเหลือ {formatQty(balMap.get(selectedPart.id) ?? 0)} {selectedPart.unit}
          </span>
        )}
      </div>

      {open && (
        <div className="absolute z-40 mt-1.5 w-full bg-white border border-[#E8E5F1] rounded-2xl shadow-lg overflow-hidden">
          <div className="p-2 border-b border-[#E8E5F1] flex items-center gap-2 bg-[#F8F7FC]">
            <Search className="w-4 h-4 text-[#666980] shrink-0 ml-1" />
            <input
              type="text"
              autoFocus
              value={queryText}
              onChange={(e) => setQueryText(e.target.value)}
              placeholder="พิมพ์รหัสสินค้า หรือชื่ออะไหล่..."
              className="w-full bg-transparent text-sm text-[#333547] focus:outline-none py-1"
            />
          </div>
          <div className="max-h-64 overflow-y-auto divide-y divide-[#E8E5F1]">
            {filtered.length === 0 ? (
              <div className="p-4 text-center text-xs text-[#666980]">ไม่พบรายการอะไหล่</div>
            ) : (
              filtered.map((p) => {
                const onHand = balMap.get(p.id) ?? 0;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      onSelect(p, onHand);
                      setOpen(false);
                      setQueryText('');
                    }}
                    className="w-full px-3 py-2.5 text-left hover:bg-[#F8F7FC] flex items-center justify-between gap-3 transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-mono font-semibold text-[#5B468A]">
                        {p.partCode}
                      </div>
                      <div className="text-sm text-[#333547] truncate">{p.name}</div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-xs font-mono tabular-nums font-medium text-[#333547]">
                        {formatQty(onHand)} {p.unit}
                      </div>
                      <div className="text-[11px] font-mono tabular-nums text-[#666980]">
                        ฿{p.unitPrice.toLocaleString()}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
