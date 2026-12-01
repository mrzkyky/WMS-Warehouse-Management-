import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeftRight, Building2, CheckCircle2, History, PackageCheck, Search } from 'lucide-react';
import {
  Asset,
  AssetAssignment,
  AssignmentType,
  Branch,
  Department,
  UserProfile,
  Warehouse,
} from '../../types/wms';
import { assignOrTransferAsset } from '../../services/wmsService';
import { Modal } from '../Modal';
import { StatusText } from '../StatusText';
import { formatTimestamp } from './NationalDashboard';

interface AssetAssignmentViewProps {
  profile: UserProfile;
  isAdmin: boolean;
  canOperateAssets: boolean;
  branches: Branch[];
  departments: Department[];
  warehouses: Warehouse[];
  assets: Asset[];
  assignments: AssetAssignment[];
  initialAssetId: string | null;
  onClearInitialAsset: () => void;
}

export const AssetAssignmentView: React.FC<AssetAssignmentViewProps> = ({
  profile,
  isAdmin,
  canOperateAssets,
  branches,
  departments,
  warehouses,
  assets,
  assignments,
  initialAssetId,
  onClearInitialAsset,
}) => {
  const [activeTab, setActiveTab] = useState<'CUSTODY' | 'HISTORY'>('CUSTODY');
  const [search, setSearch] = useState('');

  // Handover Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [selectedAssetId, setSelectedAssetId] = useState('');
  const [assignmentType, setAssignmentType] = useState<AssignmentType>('ASSIGN');
  const [toBranchId, setToBranchId] = useState('');
  const [toDepartmentId, setToDepartmentId] = useState('');
  const [toWarehouseId, setToWarehouseId] = useState('');
  const [toLocationLabel, setToLocationLabel] = useState('');
  const [toCustodian, setToCustodian] = useState('');
  const [toCustodianEmail, setToCustodianEmail] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const transferableAssets = useMemo(() => {
    return assets.filter((a) => {
      if (!isAdmin && a.branchId !== profile.branchId) return false;
      return a.status !== 'DISPOSED' && a.status !== 'LOST';
    });
  }, [assets, isAdmin, profile.branchId]);

  const openModalForAsset = (asset?: Asset) => {
    const target = asset || transferableAssets[0];
    setSelectedAssetId(target?.id || '');
    setAssignmentType(target?.custodianName ? 'TRANSFER' : 'ASSIGN');
    setToBranchId(target?.branchId || profile.branchId || branches[0]?.id || '');
    setToDepartmentId(target?.departmentId || '');
    setToWarehouseId(target?.warehouseId || '');
    setToLocationLabel(target?.locationLabel || '');
    setToCustodian('');
    setToCustodianEmail('');
    setNotes('');
    setFormError(null);
    setModalOpen(true);
  };

  useEffect(() => {
    if (initialAssetId) {
      const found = assets.find((a) => a.id === initialAssetId);
      if (found) {
        openModalForAsset(found);
      }
      onClearInitialAsset();
    }
  }, [initialAssetId]);

  const filteredCustodyAssets = useMemo(() => {
    return transferableAssets.filter((a) => {
      if (!search.trim()) return true;
      const q = search.trim().toLowerCase();
      return (
        a.assetCode.toLowerCase().includes(q) ||
        a.name.toLowerCase().includes(q) ||
        a.serialNumber.toLowerCase().includes(q) ||
        (a.custodianName || '').toLowerCase().includes(q) ||
        a.branchName.toLowerCase().includes(q)
      );
    });
  }, [transferableAssets, search]);

  const filteredHistory = useMemo(() => {
    return assignments.filter((row) => {
      if (!isAdmin && row.fromBranchId !== profile.branchId && row.toBranchId !== profile.branchId) {
        return false;
      }
      if (!search.trim()) return true;
      const q = search.trim().toLowerCase();
      return (
        row.handoverNo.toLowerCase().includes(q) ||
        row.assetCode.toLowerCase().includes(q) ||
        row.assetName.toLowerCase().includes(q) ||
        row.toCustodian.toLowerCase().includes(q) ||
        row.toBranchName.toLowerCase().includes(q)
      );
    });
  }, [assignments, isAdmin, profile.branchId, search]);

  const metrics = useMemo(() => {
    const assigned = transferableAssets.filter(
      (a) => a.status === 'IN_USE' || a.status === 'ASSIGNED'
    ).length;
    const available = transferableAssets.filter((a) => a.status === 'AVAILABLE').length;
    const transfers = filteredHistory.filter((h) => h.assignmentType === 'TRANSFER').length;
    return {
      totalBast: filteredHistory.length,
      assigned,
      available,
      transfers,
    };
  }, [transferableAssets, filteredHistory]);

  const targetDepts = useMemo(
    () => departments.filter((d) => d.branchId === toBranchId && d.status === 'ACTIVE'),
    [departments, toBranchId]
  );

  const targetWarehouses = useMemo(
    () => warehouses.filter((w) => w.branchId === toBranchId && w.status === 'ACTIVE'),
    [warehouses, toBranchId]
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const asset = assets.find((a) => a.id === selectedAssetId);
    const toBranch = branches.find((b) => b.id === toBranchId);
    if (!asset || !toBranch) {
      setFormError('Pilih aset dan cabang tujuan terlebih dahulu.');
      return;
    }

    setSaving(true);
    try {
      const toDept = departments.find((d) => d.id === toDepartmentId) || null;
      const toWh = warehouses.find((w) => w.id === toWarehouseId) || null;
      await assignOrTransferAsset({
        asset,
        assignmentType,
        toBranch,
        toDepartment: toDept,
        toWarehouse: toWh,
        toLocationLabel,
        toCustodian: assignmentType === 'RETURN' ? toCustodian || 'Gudang Cabang' : toCustodian,
        toCustodianEmail: assignmentType === 'RETURN' ? undefined : toCustodianEmail || undefined,
        notes: notes || undefined,
        actor: profile,
      });
      setModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal memproses serah terima aset.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Total Berita Acara (BAST)</span>
            <History className="w-4 h-4 text-[#0F4C81]" />
          </div>
          <p className="mt-2 font-display text-xl font-bold text-slate-900 tabular-nums">
            {metrics.totalBast} Dokumen
          </p>
          <p className="mt-1 text-xs text-slate-500">Jejak serah terima permanen</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Aset Sedang Dipegang PIC</span>
            <CheckCircle2 className="w-4 h-4 text-[#0F4C81]" />
          </div>
          <p className="mt-2 font-display text-xl font-bold text-slate-900 tabular-nums">
            {metrics.assigned} Unit
          </p>
          <p className="mt-1 text-xs text-slate-500">Berstatus In Use / Assigned</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Tersedia di Gudang</span>
            <PackageCheck className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="mt-2 font-display text-xl font-bold text-slate-900 tabular-nums">
            {metrics.available} Unit
          </p>
          <p className="mt-1 text-xs text-slate-500">Siap diserahkan ke unit kerja</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Mutasi Antar-Cabang</span>
            <Building2 className="w-4 h-4 text-amber-600" />
          </div>
          <p className="mt-2 font-display text-xl font-bold text-slate-900 tabular-nums">
            {metrics.transfers} Transaksi
          </p>
          <p className="mt-1 text-xs text-slate-500">Perpindahan lintas lokasi &amp; cabang</p>
        </div>
      </div>

      {/* Tabs & Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex rounded-lg border border-slate-200 p-0.5 bg-slate-50">
            <button
              type="button"
              onClick={() => setActiveTab('CUSTODY')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                activeTab === 'CUSTODY'
                  ? 'bg-white text-[#0F4C81] shadow-2xs font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Penempatan Aktif ({filteredCustodyAssets.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('HISTORY')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                activeTab === 'HISTORY'
                  ? 'bg-white text-[#0F4C81] shadow-2xs font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Riwayat BAST ({filteredHistory.length})
            </button>
          </div>

          <div className="relative min-w-[220px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari BAST, kode aset, atau PIC..."
              className="w-full h-9 pl-8 pr-3 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
            />
          </div>
        </div>

        {canOperateAssets && (
          <button
            type="button"
            disabled={transferableAssets.length === 0}
            onClick={() => openModalForAsset()}
            className="min-h-[40px] inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0F4C81] hover:bg-[#0B3A63] disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeftRight className="w-4 h-4" />
            <span>Serah Terima / Mutasi Aset</span>
          </button>
        )}
      </div>

      {/* Content Table */}
      {activeTab === 'CUSTODY' ? (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                  <th className="py-3 px-4">Kode Aset &amp; Nama</th>
                  <th className="py-3 px-4">Cabang &amp; Departemen</th>
                  <th className="py-3 px-4">Lokasi Penempatan</th>
                  <th className="py-3 px-4">Penanggung Jawab Saat Ini</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredCustodyAssets.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 px-4 text-center text-slate-500">
                      Tidak ada aset aktif untuk ditampilkan.
                    </td>
                  </tr>
                ) : (
                  filteredCustodyAssets.map((asset) => (
                    <tr key={asset.id} className="hover:bg-slate-50/80">
                      <td className="py-3 px-4">
                        <div className="font-mono text-[11px] font-semibold text-[#0F4C81]">
                          {asset.assetCode}
                        </div>
                        <div className="font-medium text-slate-900">{asset.name}</div>
                        <div className="font-mono text-[11px] text-slate-400">SN: {asset.serialNumber}</div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-800">{asset.branchName}</div>
                        <div className="text-[11px] text-slate-500">
                          {asset.departmentName || 'Lintas Departemen'}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-slate-700">{asset.locationLabel}</td>
                      <td className="py-3 px-4">
                        {asset.custodianName ? (
                          <div>
                            <div className="font-medium text-slate-900">{asset.custodianName}</div>
                            {asset.custodianEmail && (
                              <div className="text-[11px] text-slate-400">{asset.custodianEmail}</div>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-400">Gudang / Bebas Tugas</span>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <StatusText status={asset.status} />
                      </td>
                      <td className="py-3 px-4 text-right">
                        {canOperateAssets && (
                          <button
                            type="button"
                            onClick={() => openModalForAsset(asset)}
                            className="min-h-[32px] inline-flex items-center gap-1.5 px-3 py-1 text-[11px] font-medium text-[#0F4C81] bg-sky-50 hover:bg-sky-100 rounded-md cursor-pointer"
                          >
                            <ArrowLeftRight className="w-3.5 h-3.5" />
                            <span>Serah Terima / Mutasi</span>
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                  <th className="py-3 px-4">No. BAST</th>
                  <th className="py-3 px-4">Jenis</th>
                  <th className="py-3 px-4">Aset &amp; SN</th>
                  <th className="py-3 px-4">Asal → Tujuan</th>
                  <th className="py-3 px-4">PIC Baru</th>
                  <th className="py-3 px-4">Tanggal &amp; Operator</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredHistory.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 px-4 text-center text-slate-500">
                      Belum ada riwayat serah terima BAST tercatat.
                    </td>
                  </tr>
                ) : (
                  filteredHistory.map((row) => (
                    <tr key={row.id} className="hover:bg-slate-50/80">
                      <td className="py-3 px-4 font-mono text-[11px] font-semibold text-[#0F4C81] tabular-nums">
                        {row.handoverNo}
                      </td>
                      <td className="py-3 px-4">
                        <StatusText status={row.assignmentType} />
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">{row.assetName}</div>
                        <div className="font-mono text-[11px] text-slate-500">
                          {row.assetCode} · {row.serialNumber}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="text-slate-800">
                          {row.fromBranchName} → <span className="font-medium">{row.toBranchName}</span>
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {row.toDepartmentName ? `${row.toDepartmentName} · ` : ''}
                          {row.toLocationLabel}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">{row.toCustodian}</div>
                        {row.fromCustodian && (
                          <div className="text-[11px] text-slate-400">Dari: {row.fromCustodian}</div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-[11px] text-slate-500">
                        <div>{formatTimestamp(row.assignedAt)}</div>
                        <div>{row.actorEmail}</div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Handover / Transfer Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Serah Terima & Mutasi Aset (BAST)"
        subtitle="Memperbarui lokasi/penanggung jawab aset secara atomik dan menulis riwayat BAST permanen."
        maxWidth="max-w-xl"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {formError && (
            <div className="p-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg">
              {formError}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Pilih Aset *</label>
            <select
              required
              value={selectedAssetId}
              onChange={(e) => {
                const ast = assets.find((a) => a.id === e.target.value);
                setSelectedAssetId(e.target.value);
                if (ast) {
                  setToBranchId(ast.branchId);
                  setToLocationLabel(ast.locationLabel);
                }
              }}
              className="w-full h-10 px-3 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
            >
              <option value="">-- Pilih Aset --</option>
              {transferableAssets.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.assetCode} — {a.name} ({a.branchName})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Jenis Transaksi BAST *
              </label>
              <select
                value={assignmentType}
                onChange={(e) => {
                  const val = e.target.value as AssignmentType;
                  setAssignmentType(val);
                  if (val === 'RETURN' && !toCustodian) {
                    setToCustodian('Gudang Penyimpanan');
                  }
                }}
                className="w-full h-10 px-3 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
              >
                <option value="ASSIGN">Penyerahan Awal (ASSIGN)</option>
                <option value="TRANSFER">Mutasi Antar-Unit/Cabang (TRANSFER)</option>
                <option value="RETURN">Pengembalian ke Gudang (RETURN)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Cabang Tujuan *</label>
              <select
                required
                value={toBranchId}
                onChange={(e) => {
                  setToBranchId(e.target.value);
                  setToDepartmentId('');
                  setToWarehouseId('');
                }}
                className="w-full h-10 px-3 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
              >
                <option value="">-- Pilih Cabang --</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.code} — {b.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Departemen Tujuan (Opsional)
              </label>
              <select
                value={toDepartmentId}
                onChange={(e) => setToDepartmentId(e.target.value)}
                className="w-full h-10 px-3 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
              >
                <option value="">-- Umum / Lintas Departemen --</option>
                {targetDepts.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.code} — {d.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Gudang Tujuan (Opsional)
              </label>
              <select
                value={toWarehouseId}
                onChange={(e) => setToWarehouseId(e.target.value)}
                className="w-full h-10 px-3 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
              >
                <option value="">-- Kantor / Operasional --</option>
                {targetWarehouses.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.code} — {w.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Lokasi Penempatan Baru *
            </label>
            <input
              type="text"
              required
              value={toLocationLabel}
              onChange={(e) => setToLocationLabel(e.target.value)}
              placeholder="Contoh: Meja Kasir 2 / Gudang Rak A-03"
              className="w-full h-10 px-3 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {assignmentType === 'RETURN' ? 'Penerima di Gudang *' : 'Penanggung Jawab / PIC Baru *'}
              </label>
              <input
                type="text"
                required
                value={toCustodian}
                onChange={(e) => setToCustodian(e.target.value)}
                placeholder="Nama lengkap penanggung jawab"
                className="w-full h-10 px-3 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
              />
            </div>

            {assignmentType !== 'RETURN' && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Email PIC (Opsional)
                </label>
                <input
                  type="email"
                  value={toCustodianEmail}
                  onChange={(e) => setToCustodianEmail(e.target.value)}
                  placeholder="pic@perusahaan.co.id"
                  className="w-full h-10 px-3 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
                />
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Catatan Serah Terima
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Kondisi kelengkapan unit saat serah terima..."
              className="w-full p-3 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
            />
          </div>

          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="min-h-[40px] px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[40px] px-4 py-2 text-xs font-semibold text-white bg-[#0F4C81] hover:bg-[#0B3A63] disabled:opacity-50 rounded-lg cursor-pointer"
            >
              {saving ? 'Memproses...' : 'Terbitkan BAST & Mutasi'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
