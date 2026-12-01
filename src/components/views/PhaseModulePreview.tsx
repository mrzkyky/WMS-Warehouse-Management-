import React from 'react';
import { ArrowRight, Layers } from 'lucide-react';
import { ARCHITECTURE_SPEC, NavItemConfig } from '../../lib/architectureSpec';
import { NavModuleId } from '../../types/wms';

interface PhaseModulePreviewProps {
  item: NavItemConfig;
  onNavigate: (id: NavModuleId) => void;
}

export const PhaseModulePreview: React.FC<PhaseModulePreviewProps> = ({ item, onNavigate }) => {
  const phaseInfo = ARCHITECTURE_SPEC.roadmap.find((r) => r.phase === item.phase);

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-6 max-w-3xl">
      <div className="flex items-start gap-4">
        <div className="w-10 h-10 rounded-lg bg-slate-100 text-[#0F4C81] flex items-center justify-center shrink-0">
          <Layers className="w-5 h-5" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-xs font-mono font-semibold text-[#0F4C81]">
            PHASE {item.phase} · {phaseInfo?.title || 'Scheduled Module'}
          </p>
          <h2 className="mt-1 font-display text-lg font-bold text-slate-900">{item.label}</h2>
          <p className="mt-2 text-sm text-slate-600 leading-relaxed">{item.description}</p>

          <div className="mt-5 p-4 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700 space-y-2">
            <div className="font-semibold text-slate-900">Ruang Lingkup Tahap Implementasi</div>
            <p>{phaseInfo?.scope}</p>
            <p className="text-slate-500">
              Sesuai aturan pengembangan bertahap, modul ini akan diaktifkan setelah Phase 1 (Foundation &amp; Master Governance) selesai diuji dan disetujui.
            </p>
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate('architecture-blueprint')}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0F4C81] hover:bg-[#0B3A63] rounded-lg transition-colors cursor-pointer"
            >
              <span>Lihat Roadmap &amp; Arsitektur</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('national-dashboard')}
              className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
            >
              Kembali ke National Dashboard
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
