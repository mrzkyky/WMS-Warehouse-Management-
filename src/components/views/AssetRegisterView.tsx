import React, { useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Cpu,
  Edit3,
  Eye,
  Plus,
  QrCode,
  Search,
  ShieldAlert,
  Wrench,
} from 'lucide-react';
import {
  Asset,
  AssetAssignment,
  AssetCondition,
  AssetStatus,
  Branch,
  Department,
  ItemCategory,
  MaintenanceRecord,
  UserProfile,
  Warehouse,
} from '../../types/wms';
import { registerAsset, updateAssetMetadata } from '../../services/wmsService';
import { Modal } from '../Modal';
import { DetailDrawer } from '../DetailDrawer';
import { StatusText } from '../StatusText';
import { AssetLabelCard } from '../AssetLabelCard';
import { formatIDR, formatTimestamp } from './NationalDashboard';

interface AssetRegisterViewProps {
  profile: UserProfile;
  isAdmin: boolean;
  canOperateAssets: boolean;
  branches: Branch[];
  departments: Department[];
  warehouses: Warehouse[];
  categories: ItemCategory[];
  assets: Asset[];
  assignments: AssetAssignment[];
  maintenanceRecords: MaintenanceRecord[];
  onQuickAssign: (assetId: string) => void;
  onQuickMaintenance: (assetId: string) => void;
}

export const AssetRegisterView: React.FC<AssetRegisterViewProps> = ({
  profile,
  isAdmin,
  canOperateAssets,
  branches,
  departments,
  warehouses,
  categories,
  assets,
  assignments,
  maintenanceRecords,
  onQuickAssign,
  onQuickMaintenance,
}) => {
  const [search, setSearch] = useState('');
  const [branchFilter, setBranchFilter] = useState('ALL');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [conditionFilter, setConditionFilter] = useState('ALL');

  // Register Modal State
  const [createOpen, setCreateOpen] = useState(false);
  const [assetCode, setAssetCode] = useState('');
  const [name, setName] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [brand, setBrand] = useState('');
  const [model, setModel] = useState('');
  const [serialNumber, setSerialNumber] = useState('');
  const [purchaseDate, setPurchaseDate] = useState(new Date().toISOString().slice(0, 10));
  const [purchasePrice, setPurchasePrice] = useState('');
  const [condition, setCondition] = useState<AssetCondition>('GOOD');
  const [status, setStatus] = useState<AssetStatus>('AVAILABLE');
  const [branchId, setBranchId] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [warehouseId, setWarehouseId] = useState('');
  const [locationLabel, setLocationLabel] = useState('');
  const [custodianName, setCustodianName] = useState('');
  const [custodianEmail, setCustodianEmail] = useState('');
  const [warrantyUntil, setWarrantyUntil] = useState('');
  const [warrantyProvider, setWarrantyProvider] = useState('');
  const [documentRef, setDocumentRef] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Edit Metadata Modal State
  const [editingAsset, setEditingAsset] = useState<Asset | null>(null);
  const [editCond, setEditCond] = useState<AssetCondition>('GOOD');
  const [editStatus, setEditStatus] = useState<AssetStatus>('AVAILABLE');
  const [editLocation, setEditLocation] = useState('');
  const [editWarrantyUntil, setEditWarrantyUntil] = useState('');
  const [editWarrantyProvider, setEditWarrantyProvider] = useState('');
  const [editDocRef, setEditDocRef] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  // Detail Drawer
  const [selectedAsset, setSelectedAsset] = useState<Asset | null>(null);
  const [drawerTab, setDrawerTab] = useState<'INFO' | 'HISTORY' | 'MAINT'>('INFO');

  const assetCategories = useMemo(() => {
    const preferred = categories.filter(
      (c) => c.status === 'ACTIVE' && (c.categoryType === 'ASSET' || c.categoryType === 'BOTH')
    );
    return preferred.length > 0 ? preferred : categories.filter((c) => c.status === 'ACTIVE');
  }, [categories]);

  const scopedAssets = useMemo(() => {
    return assets.filter((a) => {
      if (!isAdmin && a.branchId !== profile.branchId) return false;
      if (branchFilter !== 'ALL' && a.branchId !== branchFilter) return false;
      if (categoryFilter !== 'ALL' && a.categoryId !== categoryFilter) return false;
      if (statusFilter !== 'ALL' && a.status !== statusFilter) return false;
      if (conditionFilter !== 'ALL' && a.condition !== conditionFilter) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        return (
          a.assetCode.toLowerCase().includes(q) ||
          a.name.toLowerCase().includes(q) ||
          a.serialNumber.toLowerCase().includes(q) ||
          a.brand.toLowerCase().includes(q) ||
          a.model.toLowerCase().includes(q) ||
          (a.custodianName || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [
    assets,
    isAdmin,
    profile.branchId,
    branchFilter,
    categoryFilter,
    statusFilter,
    conditionFilter,
    search,
  ]);

  const metrics = useMemo(() => {
    const base = isAdmin ? assets : assets.filter((a) => a.branchId === profile.branchId);
    const totalValuation = base
      .filter((a) => a.status !== 'DISPOSED')
      .reduce((s, a) => s + a.purchasePrice, 0);
    const inUse = base.filter((a) => a.status === 'IN_USE' || a.status === 'ASSIGNED').length;
    const attention = base.filter(
      (a) => a.status === 'UNDER_MAINTENANCE' || a.status === 'DAMAGED' || a.condition === 'DAMAGED'
    ).length;
    return {
      total: base.length,
      totalValuation,
      inUse,
      attention,
    };
  }, [assets, isAdmin, profile.branchId]);

  const activeBranchDepts = useMemo(
    () => departments.filter((d) => d.branchId === branchId && d.status === 'ACTIVE'),
    [departments, branchId]
  );

  const activeBranchWarehouses = useMemo(
    () => warehouses.filter((w) => w.branchId === branchId && w.status === 'ACTIVE'),
    [warehouses, branchId]
  );

  const selectedAssetAssignments = useMemo(() => {
    if (!selectedAsset) return [];
    return assignments.filter((a) => a.assetId === selectedAsset.id);
  }, [assignments, selectedAsset]);

  const selectedAssetMaint = useMemo(() => {
    if (!selectedAsset) return [];
    return maintenanceRecords.filter((m) => m.assetId === selectedAsset.id);
  }, [maintenanceRecords, selectedAsset]);

  const openCreateModal = () => {
    const defaultBranch =
      (isAdmin ? branches[0]?.id : profile.branchId) || branches[0]?.id || '';
    setAssetCode('');
    setName('');
    setCategoryId(assetCategories[0]?.id || '');
    setBrand('');
    setModel('');
    setSerialNumber('');
    setPurchaseDate(new Date().toISOString().slice(0, 10));
    setPurchasePrice('0');
    setCondition('GOOD');
    setStatus('AVAILABLE');
    setBranchId(defaultBranch);
    setDepartmentId('');
    setWarehouseId('');
    setLocationLabel('');
    setCustodianName('');
    setCustodianEmail('');
    setWarrantyUntil('');
    setWarrantyProvider('');
    setDocumentRef('');
    setNotes('');
    setFormError(null);
    setCreateOpen(true);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const cat = assetCategories.find((c) => c.id === categoryId) || categories.find((c) => c.id === categoryId);
    const br = branches.find((b) => b.id === branchId);
    if (!cat || !br) {
      setFormError('Pilih kategori dan cabang pemilik terlebih dahulu.');
      return;
    }

    setSaving(true);
    try {
      const dept = departments.find((d) => d.id === departmentId) || null;
      const wh = warehouses.find((w) => w.id === warehouseId) || null;
      await registerAsset({
        assetCode: assetCode || undefined,
        name,
        category: cat,
        brand,
        model,
        serialNumber,
        purchaseDate,
        purchasePrice: Number(purchasePrice) || 0,
        condition,
        status: custodianName.trim() && status === 'AVAILABLE' ? 'IN_USE' : status,
        branch: br,
        department: dept,
        warehouse: wh,
        locationLabel,
        custodianName: custodianName || undefined,
        custodianEmail: custodianEmail || undefined,
        warrantyUntil: warrantyUntil || undefined,
        warrantyProvider: warrantyProvider || undefined,
        documentRef: documentRef || undefined,
        notes: notes || undefined,
        actor: profile,
      });
      setCreateOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal mendaftarkan aset.');
    } finally {
      setSaving(false);
    }
  };

  const openEditModal = (asset: Asset) => {
    setEditingAsset(asset);
    setEditCond(asset.condition);
    setEditStatus(asset.status);
    setEditLocation(asset.locationLabel);
    setEditWarrantyUntil(asset.warrantyUntil || '');
    setEditWarrantyProvider(asset.warrantyProvider || '');
    setEditDocRef(asset.documentRef || '');
    setEditNotes(asset.notes || '');
    setEditError(null);
  };

  const handleEditSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAsset) return;
    setEditError(null);
    setEditSaving(true);
    try {
      await updateAssetMetadata({
        asset: editingAsset,
        condition: editCond,
        status: editStatus,
        locationLabel: editLocation,
        warrantyUntil: editWarrantyUntil,
        warrantyProvider: editWarrantyProvider,
        documentRef: editDocRef,
        notes: editNotes,
        actor: profile,
      });
      setEditingAsset(null);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Gagal memperbarui aset.');
    } finally {
      setEditSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Total Aset Terdaftar</span>
            <Cpu className="w-4 h-4 text-[#0F4C81]" />
          </div>
          <p className="mt-2 font-display text-xl font-bold text-slate-900 tabular-nums">
            {metrics.total} Unit
          </p>
          <p className="mt-1 text-xs text-slate-500">Teridentifikasi QR &amp; Serial Number</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Nilai Perolehan Aset</span>
            <QrCode className="w-4 h-4 text-[#0F4C81]" />
          </div>
          <p className="mt-2 font-display text-xl font-bold text-slate-900 tabular-nums">
            {formatIDR(metrics.totalValuation)}
          </p>
          <p className="mt-1 text-xs text-slate-500">Akumulasi nilai buku aktif nasional</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Aktif Digunakan / PIC</span>
            <ArrowLeftRight className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="mt-2 font-display text-xl font-bold text-slate-900 tabular-nums">
            {metrics.inUse} Unit
          </p>
          <p className="mt-1 text-xs text-slate-500">Memiliki penanggung jawab cabang</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Dalam Servis / Rusak</span>
            <ShieldAlert className="w-4 h-4 text-amber-600" />
          </div>
          <p className="mt-2 font-display text-xl font-bold text-slate-900 tabular-nums">
            {metrics.attention} Unit
          </p>
          <p className="mt-1 text-xs text-slate-500">Memerlukan tindakan pemeliharaan</p>
        </div>
      </div>

      {/* Filter & Action Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari kode aset, nama, SN, atau PIC..."
              className="w-full h-9 pl-8 pr-3 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
            />
          </div>

          {isAdmin && (
            <select
              value={branchFilter}
              onChange={(e) => setBranchFilter(e.target.value)}
              aria-label="Filter cabang aset"
              className="h-9 px-3 text-xs bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:border-[#0F4C81]"
            >
              <option value="ALL">Semua Cabang</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.code} — {b.name}
                </option>
              ))}
            </select>
          )}

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label="Filter kategori aset"
            className="h-9 px-3 text-xs bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:border-[#0F4C81]"
          >
            <option value="ALL">Semua Kategori</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter status aset"
            className="h-9 px-3 text-xs bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:border-[#0F4C81]"
          >
            <option value="ALL">Semua Status</option>
            <option value="AVAILABLE">Tersedia</option>
            <option value="ASSIGNED">Diserahterimakan</option>
            <option value="IN_USE">Digunakan</option>
            <option value="UNDER_MAINTENANCE">Dalam Servis</option>
            <option value="DAMAGED">Rusak</option>
            <option value="LOST">Hilang</option>
            <option value="DISPOSED">Dihapusbukukan</option>
          </select>

          <select
            value={conditionFilter}
            onChange={(e) => setConditionFilter(e.target.value)}
            aria-label="Filter kondisi aset"
            className="h-9 px-3 text-xs bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:border-[#0F4C81]"
          >
            <option value="ALL">Semua Kondisi</option>
            <option value="GOOD">Baik</option>
            <option value="FAIR">Cukup Baik</option>
            <option value="POOR">Kurang Baik</option>
            <option value="DAMAGED">Rusak</option>
          </select>
        </div>

        {canOperateAssets && (
          <button
            type="button"
            onClick={openCreateModal}
            className="min-h-[40px] inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0F4C81] hover:bg-[#0B3A63] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Registrasi Aset Baru</span>
          </button>
        )}
      </div>

      {/* Asset Register Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                <th className="py-3 px-4">Kode Aset &amp; Nama</th>
                <th className="py-3 px-4">Serial Number</th>
                <th className="py-3 px-4">Cabang &amp; Lokasi</th>
                <th className="py-3 px-4">Penanggung Jawab</th>
                <th className="py-3 px-4">Kondisi</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Nilai Beli</th>
                <th className="py-3 px-4 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {scopedAssets.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 px-4 text-center text-slate-500">
                    Belum ada aset yang sesuai dengan filter saat ini.
                  </td>
                </tr>
              ) : (
                scopedAssets.map((asset) => (
                  <tr key={asset.id} className="hover:bg-slate-50/80">
                    <td className="py-3 px-4">
                      <div className="font-mono text-[11px] font-semibold text-[#0F4C81] tabular-nums">
                        {asset.assetCode}
                      </div>
                      <div className="font-medium text-slate-900">{asset.name}</div>
                      <div className="text-[11px] text-slate-500">
                        {asset.brand} {asset.model} · {asset.categoryName}
                      </div>
                    </td>
                    <td className="py-3 px-4 font-mono text-[11px] text-slate-700">
                      {asset.serialNumber}
                    </td>
                    <td className="py-3 px-4">
                      <div className="text-slate-800 font-medium">{asset.branchName}</div>
                      <div className="text-[11px] text-slate-500">
                        {asset.departmentName ? `${asset.departmentName} · ` : ''}
                        {asset.locationLabel}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-slate-700">
                      {asset.custodianName ? (
                        <div>
                          <div className="font-medium text-slate-800">{asset.custodianName}</div>
                          {asset.custodianEmail && (
                            <div className="text-[11px] text-slate-400">{asset.custodianEmail}</div>
                          )}
                        </div>
                      ) : (
                        <span className="text-slate-400">Gudang / Belum Assigned</span>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <StatusText status={asset.condition} />
                    </td>
                    <td className="py-3 px-4">
                      <StatusText status={asset.status} />
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-800">
                      {formatIDR(asset.purchasePrice)}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedAsset(asset);
                            setDrawerTab('INFO');
                          }}
                          className="min-h-[32px] inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-[#0F4C81] bg-sky-50 hover:bg-sky-100 rounded-md cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>QR &amp; Detail</span>
                        </button>
                        {canOperateAssets && (
                          <button
                            type="button"
                            onClick={() => openEditModal(asset)}
                            className="min-h-[32px] inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md cursor-pointer"
                            title="Perbarui kondisi atau garansi"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Register Asset Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Registrasi Aset Perusahaan Baru"
        subtitle="Setiap aset otomatis memperoleh Kode Aset unik dan QR Code terstruktur."
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleCreate} className="space-y-4">
          {formError && (
            <div className="p-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Nama Aset *
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Contoh: Barcode Scanner Zebra DS2208"
                className="w-full h-10 px-3 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Kode Aset (Opsional, auto jika kosong)
              </label>
              <input
                type="text"
                value={assetCode}
                onChange={(e) => setAssetCode(e.target.value)}
                placeholder="AST-2026-XXXXX"
                className="w-full h-10 px-3 text-xs font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Kategori *</label>
              <select
                required
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="w-full h-10 px-3 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
              >
                <option value="">-- Pilih Kategori --</option>
                {assetCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code} — {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Serial Number *
              </label>
              <input
                type="text"
                required
                value={serialNumber}
                onChange={(e) => setSerialNumber(e.target.value)}
                placeholder="SN-ZBR-882910"
                className="w-full h-10 px-3 text-xs font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Merek / Brand *</label>
              <input
                type="text"
                required
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
                placeholder="Zebra / Cisco / Toyota"
                className="w-full h-10 px-3 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Tipe / Model *</label>
              <input
                type="text"
                required
                value={model}
                onChange={(e) => setModel(e.target.value)}
                placeholder="DS2208-SR"
                className="w-full h-10 px-3 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Tanggal Pembelian *
              </label>
              <input
                type="date"
                required
                value={purchaseDate}
                onChange={(e) => setPurchaseDate(e.target.value)}
                className="w-full h-10 px-3 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Harga Perolehan (IDR) *
              </label>
              <input
                type="number"
                min={0}
                required
                value={purchasePrice}
                onChange={(e) => setPurchasePrice(e.target.value)}
                className="w-full h-10 px-3 text-xs font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Kondisi Awal *</label>
              <select
                value={condition}
                onChange={(e) => setCondition(e.target.value as AssetCondition)}
                className="w-full h-10 px-3 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
              >
                <option value="GOOD">Baik (GOOD)</option>
                <option value="FAIR">Cukup Baik (FAIR)</option>
                <option value="POOR">Kurang Baik (POOR)</option>
                <option value="DAMAGED">Rusak (DAMAGED)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Status Awal *</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as AssetStatus)}
                className="w-full h-10 px-3 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
              >
                <option value="AVAILABLE">Tersedia di Gudang</option>
                <option value="IN_USE">Langsung Digunakan</option>
                <option value="ASSIGNED">Diserahterimakan</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Cabang Pemilik *
              </label>
              <select
                required
                disabled={!isAdmin}
                value={branchId}
                onChange={(e) => {
                  setBranchId(e.target.value);
                  setDepartmentId('');
                  setWarehouseId('');
                }}
                className="w-full h-10 px-3 text-xs border border-slate-200 rounded-lg disabled:bg-slate-50 focus:outline-none focus:border-[#0F4C81]"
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
                Departemen (Opsional)
              </label>
              <select
                value={departmentId}
                onChange={(e) => setDepartmentId(e.target.value)}
                className="w-full h-10 px-3 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
              >
                <option value="">-- Tidak Terikat Departemen --</option>
                {activeBranchDepts.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.code} — {d.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Gudang Penyimpanan (Opsional)
              </label>
              <select
                value={warehouseId}
                onChange={(e) => setWarehouseId(e.target.value)}
                className="w-full h-10 px-3 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
              >
                <option value="">-- Ruang Kantor / Non-Gudang --</option>
                {activeBranchWarehouses.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.code} — {w.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Lokasi Penempatan Detail *
              </label>
              <input
                type="text"
                required
                value={locationLabel}
                onChange={(e) => setLocationLabel(e.target.value)}
                placeholder="Contoh: Ruang Server Lt. 2 / Rak Asset-A1"
                className="w-full h-10 px-3 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Penanggung Jawab / PIC (Opsional)
              </label>
              <input
                type="text"
                value={custodianName}
                onChange={(e) => setCustodianName(e.target.value)}
                placeholder="Nama staf penerima"
                className="w-full h-10 px-3 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Email PIC (Opsional)
              </label>
              <input
                type="email"
                value={custodianEmail}
                onChange={(e) => setCustodianEmail(e.target.value)}
                placeholder="pic@perusahaan.co.id"
                className="w-full h-10 px-3 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Garansi Berlaku Hingga
              </label>
              <input
                type="date"
                value={warrantyUntil}
                onChange={(e) => setWarrantyUntil(e.target.value)}
                className="w-full h-10 px-3 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Penyedia Garansi / Vendor
              </label>
              <input
                type="text"
                value={warrantyProvider}
                onChange={(e) => setWarrantyProvider(e.target.value)}
                placeholder="PT Mitra Teknologi Nusantara"
                className="w-full h-10 px-3 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                No. Dokumen PO / Faktur Pendukung
              </label>
              <input
                type="text"
                value={documentRef}
                onChange={(e) => setDocumentRef(e.target.value)}
                placeholder="PO-2026-0419 / INV-991"
                className="w-full h-10 px-3 text-xs font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Catatan</label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Kelengkapan aksesoris / keterangan tambahan"
                className="w-full h-10 px-3 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
              />
            </div>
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
              {saving ? 'Menyimpan...' : 'Simpan & Terbitkan QR Aset'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Edit Asset Metadata Modal */}
      <Modal
        open={!!editingAsset}
        onClose={() => setEditingAsset(null)}
        title={`Perbarui Kondisi & Garansi — ${editingAsset?.assetCode || ''}`}
        subtitle={editingAsset?.name}
      >
        <form onSubmit={handleEditSave} className="space-y-4">
          {editError && (
            <div className="p-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg">
              {editError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Kondisi Fisik</label>
              <select
                value={editCond}
                onChange={(e) => setEditCond(e.target.value as AssetCondition)}
                className="w-full h-10 px-3 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
              >
                <option value="GOOD">Baik (GOOD)</option>
                <option value="FAIR">Cukup Baik (FAIR)</option>
                <option value="POOR">Kurang Baik (POOR)</option>
                <option value="DAMAGED">Rusak (DAMAGED)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Status Siklus Hidup</label>
              <select
                value={editStatus}
                onChange={(e) => setEditStatus(e.target.value as AssetStatus)}
                className="w-full h-10 px-3 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
              >
                <option value="AVAILABLE">Tersedia</option>
                <option value="ASSIGNED">Diserahterimakan</option>
                <option value="IN_USE">Digunakan</option>
                <option value="UNDER_MAINTENANCE">Dalam Servis</option>
                <option value="DAMAGED">Rusak</option>
                <option value="LOST">Hilang</option>
                <option value="DISPOSED">Dihapusbukukan</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Lokasi Penempatan</label>
            <input
              type="text"
              required
              value={editLocation}
              onChange={(e) => setEditLocation(e.target.value)}
              className="w-full h-10 px-3 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Garansi Hingga</label>
              <input
                type="date"
                value={editWarrantyUntil}
                onChange={(e) => setEditWarrantyUntil(e.target.value)}
                className="w-full h-10 px-3 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Penyedia Garansi</label>
              <input
                type="text"
                value={editWarrantyProvider}
                onChange={(e) => setEditWarrantyProvider(e.target.value)}
                className="w-full h-10 px-3 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Referensi Dokumen</label>
            <input
              type="text"
              value={editDocRef}
              onChange={(e) => setEditDocRef(e.target.value)}
              className="w-full h-10 px-3 text-xs font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Catatan Pembaruan</label>
            <textarea
              rows={2}
              value={editNotes}
              onChange={(e) => setEditNotes(e.target.value)}
              className="w-full p-3 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
            />
          </div>

          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditingAsset(null)}
              className="min-h-[40px] px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={editSaving}
              className="min-h-[40px] px-4 py-2 text-xs font-semibold text-white bg-[#0F4C81] hover:bg-[#0B3A63] disabled:opacity-50 rounded-lg cursor-pointer"
            >
              {editSaving ? 'Menyimpan...' : 'Simpan Perubahan'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Asset Detail & QR/History Drawer */}
      <DetailDrawer
        open={!!selectedAsset}
        onClose={() => setSelectedAsset(null)}
        title={selectedAsset ? `${selectedAsset.assetCode} — ${selectedAsset.name}` : ''}
        subtitle={selectedAsset ? `${selectedAsset.brand} ${selectedAsset.model} · SN ${selectedAsset.serialNumber}` : ''}
      >
        {selectedAsset && (
          <div className="space-y-5">
            {/* Sub-navigation Tabs */}
            <div className="flex items-center gap-1 border-b border-slate-200">
              <button
                type="button"
                onClick={() => setDrawerTab('INFO')}
                className={`px-3 py-2 text-xs font-medium border-b-2 transition-colors cursor-pointer ${
                  drawerTab === 'INFO'
                    ? 'border-[#0F4C81] text-[#0F4C81]'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                Label QR &amp; Spesifikasi
              </button>
              <button
                type="button"
                onClick={() => setDrawerTab('HISTORY')}
                className={`px-3 py-2 text-xs font-medium border-b-2 transition-colors cursor-pointer ${
                  drawerTab === 'HISTORY'
                    ? 'border-[#0F4C81] text-[#0F4C81]'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                Riwayat Mutasi ({selectedAssetAssignments.length})
              </button>
              <button
                type="button"
                onClick={() => setDrawerTab('MAINT')}
                className={`px-3 py-2 text-xs font-medium border-b-2 transition-colors cursor-pointer ${
                  drawerTab === 'MAINT'
                    ? 'border-[#0F4C81] text-[#0F4C81]'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                Riwayat Servis ({selectedAssetMaint.length})
              </button>
            </div>

            {drawerTab === 'INFO' && (
              <div className="space-y-5">
                <AssetLabelCard asset={selectedAsset} />

                <div className="grid grid-cols-2 gap-3 text-xs bg-slate-50 border border-slate-200 rounded-xl p-4">
                  <div>
                    <div className="text-slate-400">Status Aset</div>
                    <div className="mt-1">
                      <StatusText status={selectedAsset.status} />
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-400">Kondisi Fisik</div>
                    <div className="mt-1">
                      <StatusText status={selectedAsset.condition} />
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-400">Kategori</div>
                    <div className="mt-0.5 font-medium text-slate-800">{selectedAsset.categoryName}</div>
                  </div>
                  <div>
                    <div className="text-slate-400">Harga Perolehan</div>
                    <div className="mt-0.5 font-mono font-semibold text-slate-900 tabular-nums">
                      {formatIDR(selectedAsset.purchasePrice)}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-400">Tanggal Pembelian</div>
                    <div className="mt-0.5 font-mono text-slate-800">{selectedAsset.purchaseDate}</div>
                  </div>
                  <div>
                    <div className="text-slate-400">Garansi</div>
                    <div className="mt-0.5 text-slate-800">
                      {selectedAsset.warrantyUntil
                        ? `${selectedAsset.warrantyUntil}${selectedAsset.warrantyProvider ? ` (${selectedAsset.warrantyProvider})` : ''}`
                        : 'Tidak tercatat'}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-400">Cabang &amp; Departemen</div>
                    <div className="mt-0.5 font-medium text-slate-800">
                      {selectedAsset.branchName}
                      {selectedAsset.departmentName ? ` · ${selectedAsset.departmentName}` : ''}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-400">Penanggung Jawab</div>
                    <div className="mt-0.5 font-medium text-slate-800">
                      {selectedAsset.custodianName || 'Gudang / Belum Assigned'}
                    </div>
                  </div>
                  <div className="col-span-2">
                    <div className="text-slate-400">Dokumen Pendukung &amp; Catatan</div>
                    <div className="mt-0.5 text-slate-700">
                      {selectedAsset.documentRef ? `Ref: ${selectedAsset.documentRef} · ` : ''}
                      {selectedAsset.notes || '-'}
                    </div>
                  </div>
                </div>

                {canOperateAssets && selectedAsset.status !== 'DISPOSED' && selectedAsset.status !== 'LOST' && (
                  <div className="flex flex-wrap items-center gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        const id = selectedAsset.id;
                        setSelectedAsset(null);
                        onQuickAssign(id);
                      }}
                      className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0F4C81] hover:bg-[#0B3A63] rounded-lg cursor-pointer"
                    >
                      <ArrowLeftRight className="w-3.5 h-3.5" />
                      <span>Serah Terima / Mutasi</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const id = selectedAsset.id;
                        setSelectedAsset(null);
                        onQuickMaintenance(id);
                      }}
                      className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
                    >
                      <Wrench className="w-3.5 h-3.5" />
                      <span>Jadwalkan Servis</span>
                    </button>
                  </div>
                )}
              </div>
            )}

            {drawerTab === 'HISTORY' && (
              <div className="space-y-3">
                {selectedAssetAssignments.length === 0 ? (
                  <p className="py-8 text-center text-xs text-slate-500">
                    Belum ada catatan serah terima atau perpindahan untuk aset ini.
                  </p>
                ) : (
                  selectedAssetAssignments.map((log) => (
                    <div key={log.id} className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-semibold text-[#0F4C81]">{log.handoverNo}</span>
                        <StatusText status={log.assignmentType} />
                      </div>
                      <div className="mt-1.5 font-medium text-slate-900">
                        {log.fromBranchName} → {log.toBranchName} ({log.toLocationLabel})
                      </div>
                      <div className="mt-1 text-slate-600">
                        PIC: {log.fromCustodian || 'Gudang'} →{' '}
                        <span className="font-semibold text-slate-800">{log.toCustodian}</span>
                      </div>
                      {log.notes && <div className="mt-1 text-slate-500">Catatan: {log.notes}</div>}
                      <div className="mt-1.5 text-[11px] text-slate-400">
                        {log.actorEmail} · {formatTimestamp(log.assignedAt)}
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}

            {drawerTab === 'MAINT' && (
              <div className="space-y-3">
                {selectedAssetMaint.length === 0 ? (
                  <p className="py-8 text-center text-xs text-slate-500">
                    Belum ada riwayat pemeliharaan atau perbaikan untuk aset ini.
                  </p>
                ) : (
                  selectedAssetMaint.map((m) => (
                    <div key={m.id} className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-semibold text-[#0F4C81]">{m.ticketNo}</span>
                        <StatusText status={m.status} />
                      </div>
                      <div className="mt-1.5 flex items-center gap-2 text-slate-800 font-medium">
                        <StatusText status={m.maintenanceType} />
                        <span aria-hidden="true">·</span>
                        <span>{m.vendorName}</span>
                      </div>
                      <p className="mt-1 text-slate-600">{m.issueDescription}</p>
                      {m.resolutionNotes && (
                        <p className="mt-1 text-emerald-700">Hasil: {m.resolutionNotes}</p>
                      )}
                      <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-500">
                        <span>Jadwal: {m.scheduledDate}</span>
                        <span className="font-mono tabular-nums font-semibold text-slate-800">
                          {m.status === 'COMPLETED'
                            ? `Aktual: ${formatIDR(m.actualCost)}`
                            : `Est: ${formatIDR(m.estimatedCost)}`}
                        </span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        )}
      </DetailDrawer>
    </div>
  );
};
