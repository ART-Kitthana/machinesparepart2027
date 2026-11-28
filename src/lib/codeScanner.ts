import QRCode from 'qrcode';
import { PartRecord } from '../types/inventory';

/**
 * Extracts a normalized spare part code from QR / Barcode payloads.
 * Supports:
 * - Plain code (e.g. "0702002699")
 * - JSON payloads ({"partCode":"0702002699"} or {"code":"..."})
 * - Prefixed strings ("PART:0702002699", "SPARE:0702002699", "SKU:0702002699")
 * - URL query params (?part=... or ?code=... or ?partCode=...)
 */
export function parseScannedPartCode(rawText: string): string {
  const trimmed = (rawText || '').trim();
  if (!trimmed) return '';

  // 1. JSON payload
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const parsed = JSON.parse(trimmed) as Record<string, unknown>;
      const candidate = parsed.partCode ?? parsed.code ?? parsed.sku ?? parsed.id;
      if (typeof candidate === 'string' && candidate.trim()) {
        return candidate.trim();
      }
    } catch {
      // fall through
    }
  }

  // 2. URL query param
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const url = new URL(trimmed);
      const q =
        url.searchParams.get('partCode') ||
        url.searchParams.get('part') ||
        url.searchParams.get('code');
      if (q && q.trim()) return q.trim();
      const lastSeg = url.pathname.split('/').filter(Boolean).pop();
      if (lastSeg) return lastSeg.trim();
    } catch {
      // fall through
    }
  }

  // 3. Prefix format (PART:xxx / SPARE:xxx / SKU:xxx)
  const prefixMatch = trimmed.match(/^(?:PART|SPARE|SKU|ITEM)[:：\-]\s*(.+)$/i);
  if (prefixMatch?.[1]) {
    return prefixMatch[1].trim();
  }

  // 4. Multi-line label text (take first line token)
  const firstLine = trimmed.split(/\r?\n/)[0]?.trim() || trimmed;
  return firstLine;
}

export function findPartByScannedCode(
  rawText: string,
  parts: PartRecord[]
): { code: string; part: PartRecord | undefined } {
  const code = parseScannedPartCode(rawText);
  if (!code) return { code: '', part: undefined };

  const normalized = code.toLowerCase();
  const exact = parts.find(
    (p) => p.partCode.toLowerCase() === normalized || p.id.toLowerCase() === normalized
  );
  if (exact) return { code, part: exact };

  // Secondary match ignoring leading zeros or dashes if barcode stripped/formatted differently
  const stripped = normalized.replace(/[\s\-_]/g, '');
  const fuzzy = parts.find(
    (p) => p.partCode.toLowerCase().replace(/[\s\-_]/g, '') === stripped
  );
  return { code, part: fuzzy };
}

export async function generateQrDataUrl(text: string, sizePx = 220): Promise<string> {
  return QRCode.toDataURL(text, {
    width: sizePx,
    margin: 1,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#1E2030',
      light: '#FFFFFF',
    },
  });
}

export function playScanBeep(success = true): void {
  try {
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      navigator.vibrate(success ? 65 : [40, 40, 40]);
    }
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(success ? 1180 : 340, ctx.currentTime);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.14);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.15);
    setTimeout(() => {
      ctx.close().catch(() => {});
    }, 250);
  } catch {
    // Ignore audio errors on restricted devices
  }
}
