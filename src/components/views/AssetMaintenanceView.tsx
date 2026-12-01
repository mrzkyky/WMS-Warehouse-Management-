import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Play,
  Plus,
  Search,
  Wrench,
  XCircle,
} from 'lucide-react';
import {
  Asset,
  AssetCondition,
  MaintenanceRecord,
  MaintenanceType,
  RequestPriority,
  UserProfile,
} from '../../types/wms';
import {
  createMaintenanceRecord,
  updateMaintenanceRecord,
} from '../../services/wmsService';
import { Modal } from '../Modal';
import { StatusText } from '../StatusText';
import { formatIDR } from './NationalDashboard';

interface AssetMaintenanceViewProps {
  profile: UserProfile;
  isAdmin: boolean;
  canOperateAssets: boolean;
  assets: Asset[];
  maintenanceRecords: MaintenanceRecord[];
  initialAssetId: string | null;
  onClearInitialAsset: () => void;
}

export const AssetMaintenanceView: React.FC<AssetMaintenanceViewProps> = ({
  profile,
  isAdmin,
  canOperateAssets,
  assets,
  maintenanceRecords,
  initialAssetId,
  onClearInitialAsset,
}) => {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');

  // Create Ticket Modal
  const [createOpen, setCreateOpen] = useState(false);
  const [assetId, setAssetId] = useState('');
  const [maintenanceType, setMaintenanceType] = useState<MaintenanceType>('PREVENTIVE');
  const [priority, setPriority] = useState<RequestPriority>('NORMAL');
  const [scheduledDate, setScheduledDate] = useState(new Date().toISOString().slice(0, 10));
  const [vendorName, setVendorName] = useState('');
  const [technicianName, setTechnicianName] = useState('');
  const [issueDescription, setIssueDescription] = useState('');
  const [estimatedCost, setEstimatedCost] = useState('0');
  const [setUnderMaint, setSetUnderMaint] = useState(true);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Complete / Action Modal
  const [actionRecord, setActionRecord] = useState<MaintenanceRecord | null>(null);
  const [actionMode, setActionMode] = useState<'COMPLETE' | 'CANCEL'>('COMPLETE');
  const [actTechnician, setActTechnician] = useState('');
  const [actDate, setActDate] = useState(new Date().toISOString().slice(0, 10));
  const [actCost, setActCost] = useState('0');
  const [restoredCondition, setRestoredCondition] = useState<AssetCondition>('GOOD');
  const [resolutionNotes, setResolutionNotes] = useState('');
  const [actBusy, setActBusy] = useState(false);
  const [actError, setActError] = useState<string | null>(null);

  const serviceableAssets = useMemo(() => {
    return assets.filter((a) => {
      if (!isAdmin && a.branchId !== profile.branchId) return false;
      return a.status !== 'DISPOSED' && a.status !== 'LOST';
    });
  }, [assets, isAdmin, profile.branchId]);

  const openCreateModal = (presetAssetId?: string) => {
    setAssetId(presetAssetId || serviceableAssets[0]?.id || '');
    setMaintenanceType('PREVENTIVE');
    setPriority('NORMAL');
    setScheduledDate(new Date().toISOString().slice(0, 10));
    setVendorName('');
    setTechnicianName('');
    setIssueDescription('');
    setEstimatedCost('0');
    setSetUnderMaint(true);
    setFormError(null);
    setCreateOpen(true);
  };

  useEffect(() => {
    if (initialAssetId) {
      openCreateModal(initialAssetId);
      onClearInitialAsset();
    }
  }, [initialAssetId]);

  const filteredRecords = useMemo(() => {
    return maintenanceRecords.filter((r) => {
      if (!isAdmin && r.branchId !== profile.branchId) return false;
      if (typeFilter !== 'ALL' && r.maintenanceType !== typeFilter) return false;
      if (statusFilter !== 'ALL' && r.status !== statusFilter) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        return (
          r.ticketNo.toLowerCase().includes(q) ||
          r.assetCode.toLowerCase().includes(q) ||
          r.assetName.toLowerCase().includes(q) ||
          r.vendorName.toLowerCase().includes(q) ||
          r.issueDescription.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [maintenanceRecords, isAdmin, profile.branchId, typeFilter, statusFilter, search]);

  const metrics = useMemo(() => {
    const base = isAdmin
      ? maintenanceRecords
      : maintenanceRecords.filter((r) => r.branchId === profile.branchId);
    return {
      scheduled: base.filter((r) => r.status === 'SCHEDULED').length,
      inProgress: base.filter((r) => r.status === 'IN_PROGRESS').length,
      completed: base.filter((r) => r.status === 'COMPLETED').length,
      totalActualCost: base
        .filter((r) => r.status === 'COMPLETED')
        .reduce((s, r) => s + r.actualCost, 0),
    };
  }, [maintenanceRecords, isAdmin, profile.branchId]);

  const warrantyAlerts = useMemo(() => {
    const today = new Date();
    const thirtyDaysLater = new Date(today.getTime() + 30 * 24 * 60 * 60 * 1000);
    return serviceableAssets
      .filter((a) => {
        if (!a.warrantyUntil) return false;
        const exp = new Date(`${a.warrantyUntil}T00:00:00`);
        return !Number.isNaN(exp.getTime()) && exp <= thirtyDaysLater;
      })
      .slice(0, 6);
  }, [serviceableAssets]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const ast = assets.find((a) => a.id === assetId);
    if (!ast) {
      setFormError('Pilih aset yang akan diservis.');
      return;
    }

    setSaving(true);
    try {
      await createMaintenanceRecord({
        asset: ast,
        maintenanceType,
        priority,
        scheduledDate,
        vendorName,
        technicianName: technicianName || undefined,
        issueDescription,
        estimatedCost: Number(estimatedCost) || 0,
        setAssetUnderMaintenance: setUnderMaint,
        actor: profile,
      });
      setCreateOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal membuat tiket servis.');
    } finally {
      setSaving(false);
    }
  };

  const handleStartProgress = async (rec: MaintenanceRecord) => {
    try {
      await updateMaintenanceRecord({
        record: rec,
        nextStatus: 'IN_PROGRESS',
        actor: profile,
      });
    } catch {
      // Handled by structured error boundary / firestore handler
    }
  };

  const openActionModal = (rec: MaintenanceRecord, mode: 'COMPLETE' | 'CANCEL') => {
    setActionRecord(rec);
    setActionMode(mode);
    setActTechnician(rec.technicianName || '');
    setActDate(new Date().toISOString().slice(0, 10));
    setActCost(String(rec.estimatedCost || 0));
    setRestoredCondition('GOOD');
    setResolutionNotes('');
    setActError(null);
  };

  const handleActionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actionRecord) return;
    setActError(null);
    setActBusy(true);
    try {
      await updateMaintenanceRecord({
        record: actionRecord,
        nextStatus: actionMode === 'COMPLETE' ? 'COMPLETED' : 'CANCELLED',
        technicianName: actTechnician || undefined,
        resolutionNotes,
        actualCost: actionMode === 'COMPLETE' ? Number(actCost) || 0 : undefined,
        completedDate: actionMode === 'COMPLETE' ? actDate : undefined,
        restoredCondition: actionMode === 'COMPLETE' ? restoredCondition : undefined,
        actor: profile,
      });
      setActionRecord(null);
    } catch (err) {
      setActError(err instanceof Error ? err.message : 'Gagal memperbarui tiket pemeliharaan.');
    } finally {
      setActBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Jadwal Terencana</span>
            <CalendarClock className="w-4 h-4 text-amber-600" />
          </div>
          <p className="mt-2 font-display text-xl font-bold text-slate-900 tabular-nums">
            {metrics.scheduled} Tiket
          </p>
          <p className="mt-1 text-xs text-slate-500">Menunggu pengerjaan teknisi</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Sedang Dikerjakan</span>
            <Wrench className="w-4 h-4 text-[#0F4C81]" />
          </div>
          <p className="mt-2 font-display text-xl font-bold text-slate-900 tabular-nums">
            {metrics.inProgress} Tiket
          </p>
          <p className="mt-1 text-xs text-slate-500">Unit sedang dalam bengkel/vendor</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Servis Selesai</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="mt-2 font-display text-xl font-bold text-slate-900 tabular-nums">
            {metrics.completed} Tiket
          </p>
          <p className="mt-1 text-xs text-slate-500">Status aset telah dipulihkan</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Total Biaya Perawatan Aktual</span>
            <Wrench className="w-4 h-4 text-[#0F4C81]" />
          </div>
          <p className="mt-2 font-display text-xl font-bold text-slate-900 tabular-nums">
            {formatIDR(metrics.totalActualCost)}
          </p>
          <p className="mt-1 text-xs text-slate-500">Akumulasi tiket berstatus Selesai</p>
        </div>
      </div>

      {/* Warranty Watchlist Strip */}
      {warrantyAlerts.length > 0 && (
        <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-amber-900">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>Peringatan Masa Garansi Aset (&le; 30 Hari / Kedaluwarsa)</span>
          </div>
          <div className="mt-2.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {warrantyAlerts.map((ast) => (
              <div
                key={ast.id}
                className="px-3 py-2 bg-white border border-amber-200/80 rounded-lg text-xs flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="font-mono text-[11px] font-semibold text-[#0F4C81]">
                    {ast.assetCode}
                  </div>
                  <div className="truncate font-medium text-slate-800">{ast.name}</div>
                </div>
                <span className="font-mono text-[11px] text-amber-700 shrink-0 tabular-nums">
                  Exp: {ast.warrantyUntil}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Filter & Action Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari no. tiket, aset, atau vendor..."
              className="w-full h-9 pl-8 pr-3 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
            />
          </div>

          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            aria-label="Filter tipe servis"
            className="h-9 px-3 text-xs bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:border-[#0F4C81]"
          >
            <option value="ALL">Semua Tipe Servis</option>
            <option value="PREVENTIVE">Preventif</option>
            <option value="REPAIR">Perbaikan</option>
            <option value="CALIBRATION">Kalibrasi</option>
            <option value="INSPECTION">Inspeksi</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter status servis"
            className="h-9 px-3 text-xs bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:border-[#0F4C81]"
          >
            <option value="ALL">Semua Status</option>
            <option value="SCHEDULED">Terjadwal</option>
            <option value="IN_PROGRESS">Sedang Dikerjakan</option>
            <option value="COMPLETED">Selesai</option>
            <option value="CANCELLED">Dibatalkan</option>
          </select>
        </div>

        {canOperateAssets && (
          <button
            type="button"
            disabled={serviceableAssets.length === 0}
            onClick={() => openCreateModal()}
            className="min-h-[40px] inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0F4C81] hover:bg-[#0B3A63] disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Jadwalkan / Lapor Servis</span>
          </button>
        )}
      </div>

      {/* Maintenance Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                <th className="py-3 px-4">No. Tiket &amp; Tipe</th>
                <th className="py-3 px-4">Aset &amp; Cabang</th>
                <th className="py-3 px-4">Keluhan / Deskripsi Kerja</th>
                <th className="py-3 px-4">Vendor &amp; Teknisi</th>
                <th className="py-3 px-4">Jadwal</th>
                <th className="py-3 px-4 text-right">Biaya (Est / Aktual)</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filteredRecords.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 px-4 text-center text-slate-500">
                    Belum ada tiket pemeliharaan aset yang tercatat.
                  </td>
                </tr>
              ) : (
                filteredRecords.map((rec) => (
                  <tr key={rec.id} className="hover:bg-slate-50/80">
                    <td className="py-3 px-4">
                      <div className="font-mono text-[11px] font-semibold text-[#0F4C81] tabular-nums">
                        {rec.ticketNo}
                      </div>
                      <div className="mt-1 flex items-center gap-1.5">
                        <StatusText status={rec.maintenanceType} />
                      </div>
                      <div className="mt-0.5">
                        <StatusText status={rec.priority} />
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-900">{rec.assetName}</div>
                      <div className="font-mono text-[11px] text-slate-500">
                        {rec.assetCode} · {rec.serialNumber}
                      </div>
                      <div className="text-[11px] text-slate-400">{rec.branchName}</div>
                    </td>
                    <td className="py-3 px-4 max-w-[240px]">
                      <div className="text-slate-800">{rec.issueDescription}</div>
                      {rec.resolutionNotes && (
                        <div className="mt-1 text-[11px] text-emerald-700">
                          Resolusi: {rec.resolutionNotes}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-800">{rec.vendorName}</div>
                      <div className="text-[11px] text-slate-500">
                        Teknisi: {rec.technicianName || '-'}
                      </div>
                    </td>
                    <td className="py-3 px-4 font-mono text-[11px] text-slate-700 tabular-nums">
                      <div>Rencana: {rec.scheduledDate}</div>
                      {rec.completedDate && (
                        <div className="text-emerald-700">Selesai: {rec.completedDate}</div>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      <div className="text-slate-500 text-[11px]">
                        Est: {formatIDR(rec.estimatedCost)}
                      </div>
                      {rec.status === 'COMPLETED' && (
                        <div className="font-semibold text-slate-900">
                          {formatIDR(rec.actualCost)}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <StatusText status={rec.status} />
                    </td>
                    <td className="py-3 px-4 text-right">
                      {canOperateAssets &&
                        rec.status !== 'COMPLETED' &&
                        rec.status !== 'CANCELLED' && (
                          <div className="inline-flex items-center justify-end gap-1">
                            {rec.status === 'SCHEDULED' && (
                              <button
                                type="button"
                                onClick={() => handleStartProgress(rec)}
                                className="min-h-[30px] inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-[#0F4C81] bg-sky-50 hover:bg-sky-100 rounded-md cursor-pointer"
                              >
                                <Play className="w-3 h-3" />
                                <span>Mulai</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openActionModal(rec, 'COMPLETE')}
                              className="min-h-[30px] inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-md cursor-pointer"
                            >
                              <CheckCircle2 className="w-3 h-3" />
                              <span>Selesai</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => openActionModal(rec, 'CANCEL')}
                              className="min-h-[30px] inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-red-700 bg-red-50 hover:bg-red-100 rounded-md cursor-pointer"
                              title="Batalkan tiket"
                            >
                              <XCircle className="w-3 h-3" />
                            </button>
                          </div>
                        )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create Maintenance Ticket Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Jadwalkan Pemeliharaan / Lapor Perbaikan Aset"
        subtitle="Membuat tiket servis resmi dan menyinkronkan status operasional aset."
        maxWidth="max-w-xl"
      >
        <form onSubmit={handleCreate} className="space-y-4">
          {formError && (
            <div className="p-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg">
              {formError}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Aset Target *</label>
            <select
              required
              value={assetId}
              onChange={(e) => setAssetId(e.target.value)}
              className="w-full h-10 px-3 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
            >
              <option value="">-- Pilih Aset --</option>
              {serviceableAssets.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.assetCode} — {a.name} ({a.branchName})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Tipe Servis *</label>
              <select
                value={maintenanceType}
                onChange={(e) => setMaintenanceType(e.target.value as MaintenanceType)}
                className="w-full h-10 px-3 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
              >
                <option value="PREVENTIVE">Preventif</option>
                <option value="REPAIR">Perbaikan</option>
                <option value="CALIBRATION">Kalibrasi</option>
                <option value="INSPECTION">Inspeksi</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Prioritas *</label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as RequestPriority)}
                className="w-full h-10 px-3 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
              >
                <option value="LOW">Rendah</option>
                <option value="NORMAL">Normal</option>
                <option value="HIGH">Tinggi</option>
                <option value="URGENT">Mendesak</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Tanggal Jadwal *
              </label>
              <input
                type="date"
                required
                value={scheduledDate}
                onChange={(e) => setScheduledDate(e.target.value)}
                className="w-full h-10 px-3 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Vendor / Bengkel Servis *
              </label>
              <input
                type="text"
                required
                value={vendorName}
                onChange={(e) => setVendorName(e.target.value)}
                placeholder="PT Servis Mitra Mandiri / Tim IT Internal"
                className="w-full h-10 px-3 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Nama Teknisi (Opsional)
              </label>
              <input
                type="text"
                value={technicianName}
                onChange={(e) => setTechnicianName(e.target.value)}
                placeholder="Nama teknisi lapangan"
                className="w-full h-10 px-3 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Deskripsi Keluhan / Ruang Lingkup Servis *
            </label>
            <textarea
              rows={2}
              required
              value={issueDescription}
              onChange={(e) => setIssueDescription(e.target.value)}
              placeholder="Contoh: Pembersihan head scanner & kalibrasi sensor barcode"
              className="w-full p-3 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Estimasi Biaya (IDR)
              </label>
              <input
                type="number"
                min={0}
                value={estimatedCost}
                onChange={(e) => setEstimatedCost(e.target.value)}
                className="w-full h-10 px-3 text-xs font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
              />
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-700 pt-4 cursor-pointer">
              <input
                type="checkbox"
                checked={setUnderMaint}
                onChange={(e) => setSetUnderMaint(e.target.checked)}
                className="rounded border-slate-300 text-[#0F4C81] focus:ring-[#0F4C81]"
              />
              <span>Tandai status aset menjadi Dalam Servis</span>
            </label>
          </div>

          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="min-h-[40px] px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[40px] px-4 py-2 text-xs font-semibold text-white bg-[#0F4C81] hover:bg-[#0B3A63] disabled:opacity-50 rounded-lg cursor-pointer"
            >
              {saving ? 'Menyimpan...' : 'Buat Tiket Servis'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Complete / Cancel Modal */}
      <Modal
        open={!!actionRecord}
        onClose={() => setActionRecord(null)}
        title={
          actionMode === 'COMPLETE'
            ? `Selesaikan Servis — ${actionRecord?.ticketNo || ''}`
            : `Batalkan Tiket — ${actionRecord?.ticketNo || ''}`
        }
        subtitle={`${actionRecord?.assetCode || ''} · ${actionRecord?.assetName || ''}`}
      >
        <form onSubmit={handleActionSubmit} className="space-y-4">
          {actError && (
            <div className="p-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg">
              {actError}
            </div>
          )}

          {actionMode === 'COMPLETE' && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Tanggal Selesai *
                  </label>
                  <input
                    type="date"
                    required
                    value={actDate}
                    onChange={(e) => setActDate(e.target.value)}
                    className="w-full h-10 px-3 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Biaya Aktual (IDR) *
                  </label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={actCost}
                    onChange={(e) => setActCost(e.target.value)}
                    className="w-full h-10 px-3 text-xs font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Kondisi Aset Pasca Servis *
                  </label>
                  <select
                    value={restoredCondition}
                    onChange={(e) => setRestoredCondition(e.target.value as AssetCondition)}
                    className="w-full h-10 px-3 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
                  >
                    <option value="GOOD">Baik (GOOD) — Pulihkan Status</option>
                    <option value="FAIR">Cukup Baik (FAIR) — Pulihkan Status</option>
                    <option value="POOR">Kurang Baik (POOR)</option>
                    <option value="DAMAGED">Masih Rusak (DAMAGED)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Nama Teknisi Pelaksana
                  </label>
                  <input
                    type="text"
                    value={actTechnician}
                    onChange={(e) => setActTechnician(e.target.value)}
                    className="w-full h-10 px-3 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
                  />
                </div>
              </div>
            </>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              {actionMode === 'COMPLETE' ? 'Catatan Hasil Servis *' : 'Alasan Pembatalan *'}
            </label>
            <textarea
              rows={2}
              required
              value={resolutionNotes}
              onChange={(e) => setResolutionNotes(e.target.value)}
              placeholder={
                actionMode === 'COMPLETE'
                  ? 'Komponen diganti / kalibrasi lulus uji fungsi'
                  : 'Alasan pembatalan jadwal servis'
              }
              className="w-full p-3 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
            />
          </div>

          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setActionRecord(null)}
              className="min-h-[40px] px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Tutup
            </button>
            <button
              type="submit"
              disabled={actBusy}
              className={`min-h-[40px] px-4 py-2 text-xs font-semibold text-white disabled:opacity-50 rounded-lg cursor-pointer ${
                actionMode === 'COMPLETE'
                  ? 'bg-emerald-700 hover:bg-emerald-800'
                  : 'bg-red-700 hover:bg-red-800'
              }`}
            >
              {actBusy
                ? 'Menyimpan...'
                : actionMode === 'COMPLETE'
                ? 'Selesaikan & Pulihkan Aset'
                : 'Konfirmasi Pembatalan'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
