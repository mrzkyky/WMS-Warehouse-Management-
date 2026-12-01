import React, { useMemo } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { Printer } from 'lucide-react';
import { Asset } from '../types/wms';

interface AssetLabelCardProps {
  asset: Asset;
}

/**
 * Deterministic Code-128 style crisp SVG bar strip derived from the assetCode + serialNumber
 * paired with a real scannable QRCodeSVG encoding the full WMS structured payload.
 */
function buildBarcodeBars(code: string): Array<{ x: number; w: number }> {
  const clean = code.toUpperCase();
  const bars: Array<{ x: number; w: number }> = [];
  let cursor = 4;

  // Start guard
  bars.push({ x: cursor, w: 2 });
  cursor += 4;
  bars.push({ x: cursor, w: 1 });
  cursor += 3;

  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean.charCodeAt(i);
    const pattern = [
      ((ch >> 5) & 1) + 1,
      ((ch >> 4) & 1) + 1,
      ((ch >> 3) & 1) + 1,
      ((ch >> 2) & 1) + 1,
      ((ch >> 1) & 1) + 1,
      (ch & 1) + 1,
    ];
    for (let j = 0; j < pattern.length; j += 2) {
      bars.push({ x: cursor, w: pattern[j] });
      cursor += pattern[j] + pattern[j + 1];
    }
  }

  // Stop guard
  bars.push({ x: cursor, w: 2 });
  cursor += 3;
  bars.push({ x: cursor, w: 2 });
  return bars;
}

export const AssetLabelCard: React.FC<AssetLabelCardProps> = ({ asset }) => {
  const bars = useMemo(() => buildBarcodeBars(asset.assetCode), [asset.assetCode]);
  const totalWidth = bars.length > 0 ? bars[bars.length - 1].x + bars[bars.length - 1].w + 4 : 180;

  return (
    <div className="space-y-3">
      <div className="bg-white border border-slate-300 rounded-xl p-4 shadow-xs">
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-3">
          <div className="min-w-0">
            <div className="text-[10px] font-bold tracking-wider text-[#0F4C81] uppercase">
              WMS PUSAT · PROPERTY TAG
            </div>
            <div className="mt-1 font-mono text-sm font-bold text-slate-900 tabular-nums">
              {asset.assetCode}
            </div>
            <div className="text-xs font-semibold text-slate-800 truncate">{asset.name}</div>
            <div className="mt-0.5 text-[11px] text-slate-500">
              {asset.brand} {asset.model} · SN:{' '}
              <span className="font-mono text-slate-700">{asset.serialNumber}</span>
            </div>
          </div>

          <div className="p-2 bg-white border border-slate-200 rounded-lg shrink-0">
            <QRCodeSVG
              value={asset.qrPayload}
              size={84}
              level="M"
              bgColor="#FFFFFF"
              fgColor="#0F172A"
            />
          </div>
        </div>

        <div className="pt-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5 text-[11px] text-slate-600">
            <div>
              Cabang: <span className="font-medium text-slate-800">{asset.branchName}</span>
            </div>
            <div>
              Lokasi: <span className="font-medium text-slate-800">{asset.locationLabel}</span>
            </div>
            <div>
              PIC:{' '}
              <span className="font-medium text-slate-800">
                {asset.custodianName || 'Belum ditugaskan'}
              </span>
            </div>
          </div>

          <div className="flex flex-col items-start sm:items-end">
            <svg
              viewBox={`0 0 ${totalWidth} 32`}
              className="h-8 w-44 text-slate-900"
              role="img"
              aria-label={`Barcode ${asset.assetCode}`}
            >
              {bars.map((bar, idx) => (
                <rect key={idx} x={bar.x} y={0} width={bar.w} height={32} fill="currentColor" />
              ))}
            </svg>
            <span className="mt-1 font-mono text-[10px] tracking-widest text-slate-500 tabular-nums">
              *{asset.assetCode}*
            </span>
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between gap-3 text-[11px] text-slate-500 print:hidden">
        <span className="font-mono truncate" title={asset.qrPayload}>
          Payload QR: {asset.qrPayload}
        </span>
        <button
          type="button"
          onClick={() => window.print()}
          className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg shrink-0 cursor-pointer"
        >
          <Printer className="w-3.5 h-3.5" />
          <span>Cetak Label Aset</span>
        </button>
      </div>
    </div>
  );
};
