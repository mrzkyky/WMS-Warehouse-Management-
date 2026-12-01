import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  Compass,
  Cpu,
  Package,
  QrCode,
  Search,
  Truck,
  X,
} from 'lucide-react';
import { Asset, DistributionOrder, ItemMaster, NavModuleId, Shipment } from '../types/wms';
import { StatusText } from './StatusText';

interface BarcodeDetectorResultLike {
  rawValue?: string;
}

interface BarcodeDetectorLike {
  detect: (source: HTMLVideoElement) => Promise<BarcodeDetectorResultLike[]>;
}

interface QrScannerModalProps {
  open: boolean;
  onClose: () => void;
  assets: Asset[];
  items: ItemMaster[];
  shipments: Shipment[];
  distributionOrders: DistributionOrder[];
  onNavigate: (moduleId: NavModuleId) => void;
}

interface LookupMatch {
  kind: 'ASSET' | 'ITEM' | 'SHIPMENT' | 'DO';
  code: string;
  title: string;
  subtitle: string;
  status: string;
  targetModule: NavModuleId;
}

export const QrScannerModal: React.FC<QrScannerModalProps> = ({
  open,
  onClose,
  assets,
  items,
  shipments,
  distributionOrders,
  onNavigate,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [barcodeApiSupported, setBarcodeApiSupported] = useState<boolean>(false);
  const [scanInput, setScanInput] = useState('');

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  }, []);

  const startCamera = useCallback(async () => {
    setCameraError(null);
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setCameraError('Peramban tidak mendukung akses kamera. Gunakan input manual / scanner USB.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraActive(true);

      const win = window as unknown as {
        BarcodeDetector?: new (opts: { formats: string[] }) => BarcodeDetectorLike;
      };
      if (win.BarcodeDetector) {
        setBarcodeApiSupported(true);
        const detector = new win.BarcodeDetector({
          formats: ['qr_code', 'code_128', 'code_39', 'ean_13', 'ean_8', 'data_matrix'],
        });

        let lastScan = 0;
        const tick = async (ts: number) => {
          if (!streamRef.current || !videoRef.current) return;
          if (ts - lastScan > 350 && videoRef.current.readyState >= 2) {
            lastScan = ts;
            try {
              const detected = await detector.detect(videoRef.current);
              const first = detected.find((d) => d.rawValue && d.rawValue.trim().length > 0);
              if (first?.rawValue) {
                setScanInput(first.rawValue.trim());
                stopCamera();
                return;
              }
            } catch {
              // Keep polling on transient frame detection errors
            }
          }
          rafRef.current = requestAnimationFrame(tick);
        };
        rafRef.current = requestAnimationFrame(tick);
      } else {
        setBarcodeApiSupported(false);
      }
    } catch (err) {
      setCameraError(
        err instanceof Error
          ? `Akses kamera ditolak atau tidak tersedia (${err.message}). Gunakan kolom input kode di bawah.`
          : 'Tidak dapat mengakses kamera perangkat.'
      );
      stopCamera();
    }
  }, [stopCamera]);

  useEffect(() => {
    if (!open) {
      stopCamera();
    }
    return () => {
      stopCamera();
    };
  }, [open, stopCamera]);

  const matches = useMemo<LookupMatch[]>(() => {
    const q = scanInput.trim().toLowerCase();
    if (!q) return [];

    const results: LookupMatch[] = [];

    for (const a of assets) {
      if (
        a.assetCode.toLowerCase().includes(q) ||
        a.serialNumber.toLowerCase().includes(q) ||
        a.qrPayload.toLowerCase().includes(q) ||
        a.name.toLowerCase().includes(q)
      ) {
        results.push({
          kind: 'ASSET',
          code: a.assetCode,
          title: a.name,
          subtitle: `SN: ${a.serialNumber} · ${a.branchName} · ${a.locationLabel}`,
          status: a.status,
          targetModule: 'asset-register',
        });
      }
    }

    for (const i of items) {
      if (
        i.sku.toLowerCase().includes(q) ||
        i.itemCode.toLowerCase().includes(q) ||
        i.name.toLowerCase().includes(q)
      ) {
        results.push({
          kind: 'ITEM',
          code: i.sku,
          title: i.name,
          subtitle: `${i.itemCode} · ${i.categoryName} · ${i.brand}`,
          status: i.status,
          targetModule: 'stock-overview',
        });
      }
    }

    for (const s of shipments) {
      if (
        s.trackingNo.toLowerCase().includes(q) ||
        s.shipmentNo.toLowerCase().includes(q) ||
        s.doNo.toLowerCase().includes(q)
      ) {
        results.push({
          kind: 'SHIPMENT',
          code: s.shipmentNo,
          title: `Resi ${s.trackingNo} (${s.carrierName})`,
          subtitle: `${s.fromWarehouseName} -> ${s.toBranchName}`,
          status: s.status,
          targetModule: 'shipment-tracking',
        });
      }
    }

    for (const d of distributionOrders) {
      if (
        d.doNo.toLowerCase().includes(q) ||
        d.suratJalanNo.toLowerCase().includes(q) ||
        (d.requestNo || '').toLowerCase().includes(q)
      ) {
        results.push({
          kind: 'DO',
          code: d.doNo,
          title: `Surat Jalan ${d.suratJalanNo}`,
          subtitle: `${d.fromWarehouseName} -> ${d.toBranchName}`,
          status: d.status,
          targetModule: 'distribution-orders',
        });
      }
    }

    return results.slice(0, 12);
  }, [assets, distributionOrders, items, scanInput, shipments]);

  if (!open) return null;

  const sampleCodes = [
    assets[0]?.assetCode,
    items[0]?.sku,
    shipments[0]?.trackingNo,
    distributionOrders[0]?.doNo,
  ].filter((v): v is string => Boolean(v));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
      <div className="w-full max-w-2xl bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden max-h-[90vh] flex flex-col">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <QrCode className="w-5 h-5 text-[#0F4C81]" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Pemindai QR &amp; Barcode Lapangan (PWA)
              </h3>
              <p className="text-xs text-slate-500">
                Lacak aset, SKU inventaris, resi pengiriman, atau Surat Jalan secara instan.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onClose();
            }}
            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
            aria-label="Tutup pemindai QR"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto">
          {/* Camera Feed Section */}
          <div className="bg-slate-950 rounded-xl overflow-hidden border border-slate-200 relative min-h-[190px] flex items-center justify-center">
            <video
              ref={videoRef}
              playsInline
              muted
              className={`w-full max-h-[240px] object-cover ${cameraActive ? 'block' : 'hidden'}`}
            />
            {!cameraActive && (
              <div className="p-6 text-center space-y-3">
                <Camera className="w-8 h-8 text-slate-400 mx-auto" />
                <p className="text-xs text-slate-300 max-w-sm mx-auto">
                  Aktifkan kamera belakang perangkat untuk memindai label QR aset atau barcode Code-128 secara langsung.
                </p>
                <button
                  type="button"
                  onClick={startCamera}
                  className="min-h-[40px] inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0F4C81] hover:bg-[#0B3A63] rounded-lg cursor-pointer"
                >
                  <Camera className="w-4 h-4" />
                  <span>Aktifkan Kamera Scanner</span>
                </button>
              </div>
            )}

            {cameraActive && (
              <div className="absolute inset-x-0 bottom-0 p-3 bg-gradient-to-t from-slate-950/90 to-transparent flex items-center justify-between gap-2">
                <span className="text-[11px] text-white">
                  {barcodeApiSupported
                    ? 'Arahkan kamera ke kode QR / Barcode...'
                    : 'Kamera aktif (deteksi otomatis tidak didukung browser ini; ketik kode di bawah).'}
                </span>
                <button
                  type="button"
                  onClick={stopCamera}
                  className="min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium text-white bg-red-600 hover:bg-red-700 rounded-lg cursor-pointer"
                >
                  <CameraOff className="w-3.5 h-3.5" />
                  <span>Matikan</span>
                </button>
              </div>
            )}
          </div>

          {cameraError && (
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-800">
              {cameraError}
            </div>
          )}

          {/* Manual / USB Scanner Input */}
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Input Kode QR / Barcode / Serial Number / Resi (Dukung Zebra USB &amp; Input Manual)
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={scanInput}
                onChange={(e) => setScanInput(e.target.value)}
                placeholder="Contoh: AST-2026-0001, SKU-NET-001, JNE-..., DO-2026-..."
                className="w-full h-10 pl-9 pr-9 text-xs font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
                autoFocus
              />
              {scanInput && (
                <button
                  type="button"
                  onClick={() => setScanInput('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                  aria-label="Hapus kode"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
            {sampleCodes.length > 0 && !scanInput && (
              <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                <span>Uji cepat:</span>
                {sampleCodes.map((code) => (
                  <button
                    key={code}
                    type="button"
                    onClick={() => setScanInput(code)}
                    className="font-mono text-[#0F4C81] hover:underline cursor-pointer"
                  >
                    {code}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Lookup Results */}
          <div className="border border-slate-200 rounded-xl divide-y divide-slate-100">
            {!scanInput.trim() ? (
              <div className="p-6 text-center text-xs text-slate-500">
                Pindai QR/Barcode dengan kamera atau masukkan kode untuk mencari data di database WMS PUSAT.
              </div>
            ) : matches.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                Tidak ada aset, SKU, resi, atau Surat Jalan yang cocok dengan &ldquo;{scanInput}&rdquo;.
              </div>
            ) : (
              matches.map((m, idx) => {
                const Icon =
                  m.kind === 'ASSET'
                    ? Cpu
                    : m.kind === 'ITEM'
                    ? Package
                    : m.kind === 'SHIPMENT'
                    ? Compass
                    : Truck;
                return (
                  <div
                    key={`${m.kind}-${m.code}-${idx}`}
                    className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <Icon className="w-4 h-4 text-[#0F4C81] mt-0.5 shrink-0" />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-semibold text-slate-900">
                            {m.code}
                          </span>
                          <span className="text-[11px] text-slate-400">·</span>
                          <StatusText status={m.status} />
                        </div>
                        <div className="text-xs font-medium text-slate-800 truncate">{m.title}</div>
                        <div className="text-[11px] text-slate-500 truncate">{m.subtitle}</div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        stopCamera();
                        onClose();
                        onNavigate(m.targetModule);
                      }}
                      className="min-h-[36px] px-3 py-1.5 text-xs font-semibold text-[#0F4C81] border border-slate-200 bg-white hover:bg-sky-50 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Buka Modul
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
