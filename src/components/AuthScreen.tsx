import React, { useState } from 'react';
import { signInWithPopup } from 'firebase/auth';
import { ArrowRight, Building2, Layers, ShieldCheck, Zap } from 'lucide-react';
import { auth, googleProvider } from '../lib/firebase';
import { PWAInstallButton } from './PWAControls';

export const AuthScreen: React.FC = () => {
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSignIn = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal masuk dengan akun Google.';
      setErrorMsg(msg);
      setLoading(false);
    }
  };

  const handleStandaloneLogin = () => {
    localStorage.setItem('wms_standalone_mode', 'true');
    window.location.reload();
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="w-full border-b border-slate-200 bg-white px-6 py-4 flex items-center justify-between gap-8">
        <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
          WMS PUSAT
        </span>
        <div className="flex items-center gap-3 shrink-0">
          <PWAInstallButton />
        </div>
      </header>

      <main className="flex-1 grid grid-cols-1 lg:grid-cols-12 items-stretch">
        <div className="lg:col-span-5 flex flex-col justify-center px-6 py-12 sm:px-12 lg:px-16 bg-white border-b lg:border-b-0 lg:border-r border-slate-200">
          <div className="max-w-md w-full mx-auto">
            <p className="text-xs font-medium text-[#0F4C81] tracking-wide">
              National Warehouse &amp; Asset Platform
            </p>
            <h1 className="mt-2 font-display text-3xl font-bold tracking-tight text-slate-900 text-balance">
              Kendali Inventaris &amp; Aset Perusahaan Terpusat
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-slate-600">
              Platform operasional nasional untuk sinkronisasi stok gudang pusat, gudang regional, dan kantor cabang dengan pencatatan berbasis ledger dan jejak audit penuh.
            </p>

            <div className="mt-8 space-y-4 border-t border-slate-200 pt-6">
              <div className="flex items-start gap-3">
                <Building2 className="w-4 h-4 text-[#0F4C81] mt-0.5 shrink-0" />
                <div>
                  <p className="text-sm font-medium text-slate-900">Hierarki Organisasi Nasional</p>
                  <p className="text-xs text-slate-500">Kantor Pusat, Wilayah, Cabang, Unit Operasional, dan Rak Gudang.</p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <Layers className="w-4 h-4 text-[#0F4C81] mt-0.5 shrink-0" />
                <div>
                  <p className="text-sm font-medium text-slate-900">Transparansi Ledger Real-Time</p>
                  <p className="text-xs text-slate-500">Setiap pergerakan stok tercatat permanen tanpa perubahan saldo langsung.</p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <ShieldCheck className="w-4 h-4 text-[#0F4C81] mt-0.5 shrink-0" />
                <div>
                  <p className="text-sm font-medium text-slate-900">Kontrol Akses 11 Peran</p>
                  <p className="text-xs text-slate-500">Otorisasi berbasis peran, wilayah, cabang, dan fasilitas gudang.</p>
                </div>
              </div>
            </div>

            {errorMsg && (
              <div className="mt-6 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
                {errorMsg}
              </div>
            )}

            <div className="mt-8 space-y-3">
              <button
                type="button"
                onClick={handleSignIn}
                disabled={loading}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-3 px-5 py-3 text-sm font-semibold text-white bg-[#0F4C81] hover:bg-[#0B3A63] disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
              >
                <span>{loading ? 'Menghubungkan Akun...' : 'Masuk dengan Google Workspace'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={handleStandaloneLogin}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold text-slate-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 rounded-lg transition-colors cursor-pointer"
              >
                <Zap className="w-4 h-4 text-emerald-600" />
                <span>Masuk Instan (Standalone / Tanpa Firebase)</span>
              </button>

              <p className="mt-2 text-[11px] text-slate-500 text-center">
                Gunakan mode Standalone untuk server lokal/Docker tanpa konfigurasi OAuth domain.
              </p>
            </div>
          </div>
        </div>

        <div className="lg:col-span-7 bg-slate-100 flex flex-col justify-between p-6 sm:p-10 lg:p-12">
          <div className="rounded-xl overflow-hidden border border-slate-200 bg-white shadow-sm flex-1 flex flex-col">
            <div className="relative flex-1 min-h-[280px] bg-slate-200">
              <img
                src="/src/assets/images/wms_national_hub_1796115750448.jpg"
                alt="Ilustrasi arsitektur gudang nasional dan jaringan distribusi WMS PUSAT"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
            <div className="px-6 py-4 bg-white border-t border-slate-200 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-600">
              <span>Phase 1 · Foundation &amp; Master Governance</span>
              <span className="font-mono tabular-nums text-slate-500">Web &amp; Installable Mobile PWA</span>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};
