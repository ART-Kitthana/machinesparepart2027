import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import {
  Camera,
  CheckCircle2,
  Flashlight,
  ImageUp,
  Keyboard,
  RefreshCw,
  ScanBarcode,
  X,
} from 'lucide-react';
import { playScanBeep } from '../lib/codeScanner';

interface CameraOption {
  id: string;
  label: string;
}

interface Props {
  open: boolean;
  onClose: () => void;
  onScanCode: (decodedText: string) => { found: boolean; label?: string } | void;
  title?: string;
  subtitle?: string;
  allowContinuous?: boolean;
}

const SUPPORTED_FORMATS: Html5QrcodeSupportedFormats[] = [
  Html5QrcodeSupportedFormats.QR_CODE,
  Html5QrcodeSupportedFormats.CODE_128,
  Html5QrcodeSupportedFormats.CODE_39,
  Html5QrcodeSupportedFormats.CODE_93,
  Html5QrcodeSupportedFormats.EAN_13,
  Html5QrcodeSupportedFormats.EAN_8,
  Html5QrcodeSupportedFormats.UPC_A,
  Html5QrcodeSupportedFormats.UPC_E,
  Html5QrcodeSupportedFormats.ITF,
  Html5QrcodeSupportedFormats.CODABAR,
  Html5QrcodeSupportedFormats.DATA_MATRIX,
];

export const BarcodeScannerModal: React.FC<Props> = ({
  open,
  onClose,
  onScanCode,
  title = 'สแกนบาร์โค้ด / คิวอาร์โค้ดด้วยกล้อง',
  subtitle = 'รองรับกล้องมือถือ (กล้องหลัง), กล้องเว็บแคม และสแกนเนอร์แบบพกพา',
  allowContinuous = false,
}) => {
  const reactId = useId().replace(/:/g, '_');
  const readerElementId = `qr_barcode_reader_${reactId}`;

  const scannerRef = useRef<Html5Qrcode | null>(null);
  const lastScanRef = useRef<{ code: string; at: number }>({ code: '', at: 0 });
  const onScanRef = useRef(onScanCode);
  onScanRef.current = onScanCode;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const [cameras, setCameras] = useState<CameraOption[]>([]);
  const [selectedCameraId, setSelectedCameraId] = useState<string>('');
  const [cameraState, setCameraState] = useState<'starting' | 'running' | 'error'>('starting');
  const [errorMessage, setErrorMessage] = useState('');
  const [continuousMode, setContinuousMode] = useState(allowContinuous);
  const continuousRef = useRef(continuousMode);
  continuousRef.current = continuousMode;

  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [manualCode, setManualCode] = useState('');
  const [lastFeedback, setLastFeedback] = useState<{
    code: string;
    found: boolean;
    label?: string;
  } | null>(null);

  const stopScanner = useCallback(async () => {
    const instance = scannerRef.current;
    if (!instance) return;
    try {
      if (instance.isScanning) {
        await instance.stop();
      }
      instance.clear();
    } catch {
      // ignore stop errors on unmount
    }
    scannerRef.current = null;
    setTorchOn(false);
    setTorchSupported(false);
  }, []);

  const handleDecoded = useCallback((decodedText: string) => {
    const clean = decodedText.trim();
    if (!clean) return;

    const now = Date.now();
    // Cooldown 1.6s for identical code to prevent duplicate rapid triggers
    if (lastScanRef.current.code === clean && now - lastScanRef.current.at < 1600) {
      return;
    }
    lastScanRef.current = { code: clean, at: now };

    const result = onScanRef.current(clean);
    const found = result ? result.found : true;
    playScanBeep(found);
    setLastFeedback({
      code: clean,
      found,
      label: result?.label,
    });

    if (found && !continuousRef.current) {
      setTimeout(() => {
        onCloseRef.current();
      }, 280);
    }
  }, []);

  const startScanner = useCallback(
    async (explicitCameraId?: string) => {
      await stopScanner();
      setCameraState('starting');
      setErrorMessage('');

      try {
        const scanner = new Html5Qrcode(readerElementId, {
          formatsToSupport: SUPPORTED_FORMATS,
          experimentalFeatures: { useBarCodeDetectorIfSupported: true },
          verbose: false,
        });
        scannerRef.current = scanner;

        let cameraConfig: string | MediaTrackConstraints = { facingMode: 'environment' };
        if (explicitCameraId) {
          cameraConfig = explicitCameraId;
        } else {
          try {
            const list = await Html5Qrcode.getCameras();
            setCameras(list);
            if (list.length > 0) {
              const rearCam = list.find((c) =>
                /back|rear|environment|กล้องหลัง/i.test(c.label)
              );
              if (rearCam) {
                cameraConfig = rearCam.id;
                setSelectedCameraId(rearCam.id);
              } else if (list.length === 1) {
                cameraConfig = list[0].id;
                setSelectedCameraId(list[0].id);
              }
            }
          } catch {
            // Fall back to facingMode: 'environment'
          }
        }

        await scanner.start(
          cameraConfig,
          {
            fps: 12,
            qrbox: (viewfinderWidth: number, viewfinderHeight: number) => ({
              width: Math.max(180, Math.min(320, Math.floor(viewfinderWidth * 0.82))),
              height: Math.max(130, Math.min(220, Math.floor(viewfinderHeight * 0.65))),
            }),
          },
          (decodedText) => {
            handleDecoded(decodedText);
          },
          () => {
            // Ignore per-frame decode misses
          }
        );

        setCameraState('running');

        // Detect torch capability if supported by mobile rear camera
        try {
          const caps = scanner.getRunningTrackCameraCapabilities();
          const torchFeat = caps?.torchFeature?.();
          setTorchSupported(Boolean(torchFeat?.isSupported()));
        } catch {
          setTorchSupported(false);
        }
      } catch (err) {
        setCameraState('error');
        const msg = err instanceof Error ? err.message : String(err);
        if (/Permission|NotAllowed|denied/i.test(msg)) {
          setErrorMessage(
            'ไม่ได้รับอนุญาตให้เข้าถึงกล้อง กรุณากดอนุญาตกล้องในเบราว์เซอร์ หรือใช้ปุ่มถ่ายรูป/อัปโหลดภาพด้านล่าง'
          );
        } else if (/NotFound|Requested device not found/i.test(msg)) {
          setErrorMessage(
            'ไม่พบกล้องบนอุปกรณ์นี้ ท่านสามารถอัปโหลดภาพบาร์โค้ด/QR หรือกรอกรหัสสินค้าด้านล่างได้ทันที'
          );
        } else {
          setErrorMessage(`ไม่สามารถเปิดกล้องได้: ${msg}`);
        }
      }
    },
    [handleDecoded, readerElementId, stopScanner]
  );

  useEffect(() => {
    if (!open) {
      stopScanner();
      setLastFeedback(null);
      setManualCode('');
      return;
    }
    setContinuousMode(allowContinuous);
    const timer = setTimeout(() => {
      startScanner();
    }, 80);
    return () => {
      clearTimeout(timer);
      stopScanner();
    };
  }, [open, allowContinuous, startScanner, stopScanner]);

  const handleSwitchCamera = async () => {
    if (cameras.length < 2) {
      await startScanner();
      return;
    }
    const idx = cameras.findIndex((c) => c.id === selectedCameraId);
    const next = cameras[(idx + 1) % cameras.length];
    setSelectedCameraId(next.id);
    await startScanner(next.id);
  };

  const handleToggleTorch = async () => {
    const scanner = scannerRef.current;
    if (!scanner || !torchSupported) return;
    try {
      const nextState = !torchOn;
      const caps = scanner.getRunningTrackCameraCapabilities();
      await caps.torchFeature().apply(nextState);
      setTorchOn(nextState);
    } catch {
      setTorchSupported(false);
    }
  };

  const handleImageFileScan = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      // Stop live stream temporarily if running, or use an isolated file scanner instance
      const wasRunning = Boolean(scannerRef.current?.isScanning);
      if (wasRunning) {
        await stopScanner();
      }
      const fileScanner = new Html5Qrcode(readerElementId, {
        formatsToSupport: SUPPORTED_FORMATS,
        verbose: false,
      });
      const decoded = await fileScanner.scanFile(file, false);
      fileScanner.clear();
      handleDecoded(decoded);
      if (wasRunning && continuousRef.current) {
        await startScanner(selectedCameraId || undefined);
      }
    } catch {
      playScanBeep(false);
      setLastFeedback({
        code: file.name,
        found: false,
        label: 'ไม่พบบาร์โค้ดหรือคิวอาร์โค้ดในภาพที่เลือก กรุณาลองถ่ายให้คมชัดขึ้น',
      });
      if (cameraState === 'running') {
        await startScanner(selectedCameraId || undefined);
      }
    }
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualCode.trim()) return;
    handleDecoded(manualCode.trim());
    setManualCode('');
  };

  if (!open) return null;

  return (
    <div className="no-print fixed inset-0 z-50 bg-[#333547]/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white border border-[#E8E5F1] rounded-2xl w-full max-w-lg overflow-hidden shadow-xl flex flex-col max-h-[94vh]">
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#E8E5F1] flex items-start justify-between gap-3 bg-[#F8F7FC]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#E9E2F5] text-[#5B468A] flex items-center justify-center shrink-0">
              <ScanBarcode className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-semibold text-[#333547] truncate">{title}</h3>
              <p className="text-xs text-[#666980] truncate">{subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-[#666980] hover:bg-white hover:text-[#333547] shrink-0"
            aria-label="ปิดหน้าต่างสแกน"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 space-y-4 overflow-y-auto">
          {/* Camera Controls */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {cameras.length > 1 && (
                <button
                  type="button"
                  onClick={handleSwitchCamera}
                  className="h-9 px-3 rounded-xl border border-[#E8E5F1] bg-white text-xs font-medium text-[#333547] hover:bg-[#F8F7FC] inline-flex items-center gap-1.5"
                >
                  <RefreshCw className="w-3.5 h-3.5 text-[#5B468A]" />
                  สลับกล้อง ({cameras.length})
                </button>
              )}
              {torchSupported && (
                <button
                  type="button"
                  onClick={handleToggleTorch}
                  className={`h-9 px-3 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
                    torchOn
                      ? 'bg-[#FBF1DF] border-[#E4C993] text-[#8A5A19]'
                      : 'bg-white border-[#E8E5F1] text-[#333547] hover:bg-[#F8F7FC]'
                  }`}
                >
                  <Flashlight className="w-3.5 h-3.5" />
                  {torchOn ? 'ปิดไฟฉาย' : 'เปิดไฟฉาย'}
                </button>
              )}
            </div>

            {allowContinuous && (
              <label className="inline-flex items-center gap-2 text-xs font-medium text-[#333547] cursor-pointer select-none bg-[#F8F7FC] px-3 py-1.5 rounded-xl border border-[#E8E5F1]">
                <input
                  type="checkbox"
                  checked={continuousMode}
                  onChange={(e) => setContinuousMode(e.target.checked)}
                  className="rounded accent-[#5B468A]"
                />
                สแกนต่อเนื่องหลายชิ้น
              </label>
            )}
          </div>

          {/* Live Camera Viewport */}
          <div className="relative rounded-2xl overflow-hidden bg-[#1B1C26] border border-[#E8E5F1] min-h-[250px] flex items-center justify-center">
            <div id={readerElementId} className="w-full" />

            {cameraState === 'starting' && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#1B1C26]/90 text-white text-xs p-4 text-center">
                <Camera className="w-7 h-7 animate-pulse text-[#E9E2F5]" />
                <span>กำลังเปิดกล้องมือถือ / เว็บแคม...</span>
              </div>
            )}

            {cameraState === 'error' && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#1B1C26]/95 text-white p-5 text-center">
                <Camera className="w-8 h-8 text-[#F7E4E9]" />
                <p className="text-xs leading-relaxed text-white/90 max-w-xs">{errorMessage}</p>
                <button
                  type="button"
                  onClick={() => startScanner(selectedCameraId || undefined)}
                  className="px-4 py-2 rounded-xl bg-[#E9E2F5] text-[#333547] text-xs font-semibold hover:bg-white"
                >
                  ลองเปิดกล้องอีกครั้ง
                </button>
              </div>
            )}
          </div>

          {/* Scan Feedback Banner */}
          {lastFeedback && (
            <div
              className={`p-3 rounded-xl border flex items-start gap-2.5 text-xs ${
                lastFeedback.found
                  ? 'bg-[#DDEFE8] border-[#BBDCCB] text-[#1F6B52]'
                  : 'bg-[#F7E4E9] border-[#E7C2CC] text-[#943B52]'
              }`}
            >
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="min-w-0">
                <div className="font-mono font-semibold break-all">รหัส: {lastFeedback.code}</div>
                {lastFeedback.label && <div className="mt-0.5">{lastFeedback.label}</div>}
              </div>
            </div>
          )}

          {/* Photo Upload / Mobile Capture Fallback + Manual / USB Scanner Input */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <label className="h-10 px-3 rounded-xl border border-dashed border-[#D3CEE3] bg-[#F8F7FC] text-xs font-medium text-[#5B468A] flex items-center justify-center gap-2 cursor-pointer hover:bg-[#E9E2F5]/40">
              <ImageUp className="w-4 h-4 shrink-0" />
              <span>ถ่ายรูป / เลือกภาพสแกน</span>
              <input
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={handleImageFileScan}
              />
            </label>

            <form onSubmit={handleManualSubmit} className="flex items-center gap-1.5">
              <div className="relative flex-1">
                <Keyboard className="w-3.5 h-3.5 text-[#666980] absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={manualCode}
                  onChange={(e) => setManualCode(e.target.value)}
                  placeholder="พิมพ์/ยิงบาร์โค้ด..."
                  className="w-full h-10 pl-8 pr-2.5 rounded-xl border border-[#E8E5F1] bg-white font-mono text-xs text-[#333547] focus:outline-none focus:border-[#5B468A]"
                />
              </div>
              <button
                type="submit"
                disabled={!manualCode.trim()}
                className="h-10 px-3 rounded-xl bg-[#333547] text-white text-xs font-semibold hover:bg-[#464961] disabled:opacity-40 shrink-0"
              >
                ตกลง
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
};
