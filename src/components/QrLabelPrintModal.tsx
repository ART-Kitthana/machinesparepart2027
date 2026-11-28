import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Minus, Plus, Printer, QrCode, X } from 'lucide-react';
import { generateQrDataUrl, playScanBeep } from '../lib/codeScanner';
import { formatCurrency } from '../lib/formatters';
import { PartRecord } from '../types/inventory';

type LabelSize = 'small' | 'medium' | 'large';

interface Props {
  open: boolean;
  partsToPrint: PartRecord[];
  onClose: () => void;
}

const SIZE_CONFIG: Record<
  LabelSize,
  {
    label: string;
    colsClass: string;
    cardClass: string;
    qrSizeClass: string;
  }
> = {
  small: {
    label: 'เล็ก 50×30 มม. (4 คอลัมน์)',
    colsClass: 'grid-cols-2 sm:grid-cols-4',
    cardClass: 'p-2.5 gap-2',
    qrSizeClass: 'w-14 h-14',
  },
  medium: {
    label: 'มาตรฐาน 70×40 มม. (3 คอลัมน์)',
    colsClass: 'grid-cols-1 sm:grid-cols-3',
    cardClass: 'p-3.5 gap-3',
    qrSizeClass: 'w-20 h-20',
  },
  large: {
    label: 'ป้ายชั้นวาง 100×60 มม. (2 คอลัมน์)',
    colsClass: 'grid-cols-1 sm:grid-cols-2',
    cardClass: 'p-4 gap-4',
    qrSizeClass: 'w-24 h-24',
  },
};

export const QrLabelPrintModal: React.FC<Props> = ({ open, partsToPrint, onClose }) => {
  const [copiesPerPart, setCopiesPerPart] = useState(1);
  const [labelSize, setLabelSize] = useState<LabelSize>('medium');
  const [showLocation, setShowLocation] = useState(true);
  const [showMachine, setShowMachine] = useState(true);
  const [showPrice, setShowPrice] = useState(false);
  const [qrMap, setQrMap] = useState<Record<string, string>>({});
  const [generating, setGenerating] = useState(false);

  useEffect(() => {
    if (!open || partsToPrint.length === 0) return;
    let cancelled = false;
    setGenerating(true);

    const buildAll = async () => {
      const next: Record<string, string> = {};
      for (const p of partsToPrint) {
        try {
          next[p.id] = await generateQrDataUrl(p.partCode, 220);
        } catch {
          // ignore single item failure
        }
      }
      if (!cancelled) {
        setQrMap(next);
        setGenerating(false);
      }
    };

    buildAll();
    return () => {
      cancelled = true;
    };
  }, [open, partsToPrint]);

  useEffect(() => {
    const cleanup = () => {
      document.body.classList.remove('printing-qr-labels');
    };
    window.addEventListener('afterprint', cleanup);
    return () => {
      window.removeEventListener('afterprint', cleanup);
      cleanup();
    };
  }, []);

  const expandedLabels = useMemo(() => {
    const list: Array<{ key: string; part: PartRecord; copyIndex: number }> = [];
    partsToPrint.forEach((part) => {
      for (let i = 1; i <= copiesPerPart; i += 1) {
        list.push({ key: `${part.id}_${i}`, part, copyIndex: i });
      }
    });
    return list;
  }, [partsToPrint, copiesPerPart]);

  const handlePrintLabels = () => {
    playScanBeep(true);
    document.body.classList.add('printing-qr-labels');
    setTimeout(() => {
      window.print();
      // Fallback cleanup in case afterprint does not fire in certain embedded browsers
      setTimeout(() => {
        document.body.classList.remove('printing-qr-labels');
      }, 1500);
    }, 60);
  };

  if (!open) return null;

  const cfg = SIZE_CONFIG[labelSize];

  const renderLabelCard = (key: string, part: PartRecord) => {
    const qrSrc = qrMap[part.id];
    return (
      <div
        key={key}
        className={`qr-label-card bg-white border border-dashed border-[#C7C2DA] rounded-xl flex items-center ${cfg.cardClass}`}
      >
        <div className={`shrink-0 bg-white border border-[#E8E5F1] rounded-lg p-1 flex items-center justify-center ${cfg.qrSizeClass}`}>
          {qrSrc ? (
            <img src={qrSrc} alt={`QR ${part.partCode}`} className="w-full h-full object-contain" />
          ) : (
            <div className="w-full h-full bg-[#F8F7FC] animate-pulse rounded" />
          )}
        </div>
        <div className="min-w-0 flex-1 space-y-0.5">
          <div className="font-mono font-bold text-[#1E2030] text-xs sm:text-sm tracking-tight break-all">
            {part.partCode}
          </div>
          <div
            className={`font-medium text-[#333547] leading-snug ${
              labelSize === 'small' ? 'text-[10px] line-clamp-2' : 'text-xs line-clamp-2'
            }`}
          >
            {part.name}
          </div>
          {showLocation && (
            <div className="font-mono text-[10px] text-[#5B468A]">
              คลัง {part.defaultWarehouse} / {part.defaultLocation} · {part.unit}
            </div>
          )}
          {showMachine && part.machineName && labelSize !== 'small' && (
            <div className="text-[10px] text-[#666980] truncate">{part.machineName}</div>
          )}
          {showPrice && (
            <div className="font-mono text-[10px] font-semibold text-[#1F6B52]">
              {formatCurrency(part.unitPrice)} / {part.unit}
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <>
      <div className="no-print fixed inset-0 z-50 bg-[#333547]/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
        <div className="bg-white border border-[#E8E5F1] rounded-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden shadow-xl">
          {/* Header */}
          <div className="px-5 py-4 border-b border-[#E8E5F1] bg-[#F8F7FC] flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-[#E9E2F5] text-[#5B468A] flex items-center justify-center shrink-0">
                <QrCode className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h3 className="text-base font-semibold text-[#333547] truncate">
                  สร้างและพิมพ์ป้าย QR Code อะไหล่
                </h3>
                <p className="text-xs text-[#666980]">
                  เลือกแล้ว {partsToPrint.length} รายการ · รวมทั้งหมด {expandedLabels.length} ดวง
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg text-[#666980] hover:bg-white"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Configuration Toolbar */}
          <div className="px-5 py-3.5 border-b border-[#E8E5F1] bg-white flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <div>
                <label className="block text-[11px] text-[#666980] mb-1">ขนาดป้าย / สติกเกอร์</label>
                <select
                  value={labelSize}
                  onChange={(e) => setLabelSize(e.target.value as LabelSize)}
                  className="h-9 px-3 rounded-xl border border-[#E8E5F1] bg-[#F8F7FC] text-xs text-[#333547]"
                >
                  {Object.entries(SIZE_CONFIG).map(([key, val]) => (
                    <option key={key} value={key}>
                      {val.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] text-[#666980] mb-1">จำนวนสำเนา / รายการ</label>
                <div className="inline-flex items-center h-9 rounded-xl border border-[#E8E5F1] bg-[#F8F7FC] overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setCopiesPerPart((c) => Math.max(1, c - 1))}
                    className="h-full px-2.5 hover:bg-[#E9E2F5]/50 text-[#333547]"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <span className="px-3 font-mono text-xs font-semibold text-[#333547]">
                    {copiesPerPart}
                  </span>
                  <button
                    type="button"
                    onClick={() => setCopiesPerPart((c) => Math.min(50, c + 1))}
                    className="h-full px-2.5 hover:bg-[#E9E2F5]/50 text-[#333547]"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-4 text-xs text-[#333547]">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showLocation}
                    onChange={(e) => setShowLocation(e.target.checked)}
                    className="accent-[#5B468A]"
                  />
                  คลัง / จุดเก็บ
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showMachine}
                    onChange={(e) => setShowMachine(e.target.checked)}
                    className="accent-[#5B468A]"
                  />
                  เครื่องจักร
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showPrice}
                    onChange={(e) => setShowPrice(e.target.checked)}
                    className="accent-[#5B468A]"
                  />
                  ราคาต่อหน่วย
                </label>
              </div>
            </div>

            <button
              type="button"
              onClick={handlePrintLabels}
              disabled={generating || expandedLabels.length === 0}
              className="h-10 px-5 rounded-xl bg-[#333547] text-white text-xs font-semibold hover:bg-[#464961] disabled:opacity-40 inline-flex items-center gap-2 shrink-0"
            >
              <Printer className="w-4 h-4" />
              {generating ? 'กำลังสร้าง QR...' : `พิมพ์ป้าย (${expandedLabels.length} ดวง)`}
            </button>
          </div>

          {/* Preview Sheet */}
          <div className="p-5 overflow-y-auto bg-[#F8F7FC] flex-1">
            <div className={`grid ${cfg.colsClass} gap-3`}>
              {expandedLabels.map(({ key, part }) => renderLabelCard(key, part))}
            </div>
          </div>
        </div>
      </div>

      {/* Dedicated Hidden Print Portal (visible only during window.print() with printing-qr-labels) */}
      {createPortal(
        <div className="qr-print-portal hidden print:block">
          <div className={`qr-label-sheet grid ${cfg.colsClass} gap-2.5`}>
            {expandedLabels.map(({ key, part }) => renderLabelCard(key, part))}
          </div>
        </div>,
        document.body
      )}
    </>
  );
};
