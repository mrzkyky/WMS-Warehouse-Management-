import React, { useMemo, useState } from 'react';
import { CheckCircle2, Edit3, MapPin, Plus, Search } from 'lucide-react';
import {
  Branch,
  NavModuleId,
  UserProfile,
  Warehouse,
  WarehouseLocation,
  WarehouseType,
} from '../../types/wms';
import {
  createWarehouse,
  createWarehouseLocation,
  updateWarehouse,
} from '../../services/wmsService';
import { formatWmsError } from '../../lib/firebase';
import { Modal } from '../Modal';
import { StatusText } from '../StatusText';

interface WarehouseViewProps {
  mode: 'directory' | 'locations';
  profile: UserProfile;
  isAdmin: boolean;
  branches: Branch[];
  warehouses: Warehouse[];
  locations: WarehouseLocation[];
  onNavigate?: (id: NavModuleId) => void;
}

const WH_TYPE_LABELS: Record<WarehouseType, string> = {
  NATIONAL_WAREHOUSE: 'Gudang Pusat Nasional',
  REGIONAL_WAREHOUSE: 'Gudang Regional',
  BRANCH_WAREHOUSE: 'Gudang Cabang',
};

export const WarehouseView: React.FC<WarehouseViewProps> = ({
  mode,
  profile,
  isAdmin,
  branches,
  warehouses,
  locations,
  onNavigate,
}) => {
  const [search, setSearch] = useState('');
  const [selectedWhFilter, setSelectedWhFilter] = useState('ALL');
  const [whModal, setWhModal] = useState<{ open: boolean; editing?: Warehouse }>({ open: false });
  const [locModal, setLocModal] = useState(false);
  const [saving, setSaving] = useState(false);
  const [whError, setWhError] = useState<string | null>(null);
  const [locError, setLocError] = useState<string | null>(null);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);

  const canManageWarehouses = useMemo(
    () =>
      isAdmin ||
      ['manager', 'warehouse_manager', 'regional_manager', 'branch_manager'].includes(profile.roleId),
    [isAdmin, profile.roleId]
  );

  const canViewAllBranches = isAdmin || ['manager', 'regional_manager'].includes(profile.roleId);

  // Warehouse form
  const [wCode, setWCode] = useState('');
  const [wName, setWName] = useState('');
  const [wType, setWType] = useState<WarehouseType>('BRANCH_WAREHOUSE');
  const [wBranchId, setWBranchId] = useState('');
  const [wAddress, setWAddress] = useState('');
  const [wManager, setWManager] = useState('');
  const [wCap, setWCap] = useState('1500');
  const [wStatus, setWStatus] = useState<Warehouse['status']>('ACTIVE');

  // Location form
  const [lWhId, setLWhId] = useState('');
  const [lZone, setLZone] = useState('ZONE-A');
  const [lAisle, setLAisle] = useState('01');
  const [lRack, setLRack] = useState('R1');
  const [lBin, setLBin] = useState('B1');
  const [lCap, setLCap] = useState('250');

  const openWhModal = (editing?: Warehouse) => {
    setWhError(null);
    if (editing) {
      setWCode(editing.code);
      setWName(editing.name);
      setWType(editing.warehouseType);
      setWBranchId(editing.branchId);
      setWAddress(editing.address);
      setWManager(editing.managerName);
      setWCap(String(editing.capacitySqm));
      setWStatus(editing.status);
    } else {
      const ownBranch = branches.find((b) => b.id === profile.branchId);
      setWCode('');
      setWName('');
      setWType('BRANCH_WAREHOUSE');
      setWBranchId(ownBranch?.id || branches[0]?.id || '');
      setWAddress('');
      setWManager(profile.fullName || '');
      setWCap('1500');
      setWStatus('ACTIVE');
    }
    setWhModal({ open: true, editing });
  };

  const handleSaveWh = async (e: React.FormEvent) => {
    e.preventDefault();
    setWhError(null);
    const br = branches.find((b) => b.id === wBranchId);
    if (!br) {
      setWhError('Pilih cabang pemilik terlebih dahulu (buat Cabang di Manajemen Organisasi jika masih kosong).');
      return;
    }
    if (wCode.trim().length < 2 || wName.trim().length < 2 || wManager.trim().length < 2) {
      setWhError('Kode gudang, nama gudang, dan nama kepala gudang minimal 2 karakter.');
      return;
    }
    if (wAddress.trim().length < 4) {
      setWhError('Alamat gudang minimal 4 karakter.');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        code: wCode,
        name: wName,
        warehouseType: wType,
        branchId: br.id,
        branchName: br.name,
        regionId: br.regionId,
        address: wAddress,
        managerName: wManager,
        capacitySqm: Number(wCap) || 0,
        status: wStatus,
      };
      if (whModal.editing) {
        await updateWarehouse(whModal.editing.id, whModal.editing, payload, profile);
        setSuccessNotice(`Data gudang ${payload.code.trim().toUpperCase()} berhasil diperbarui.`);
      } else {
        const created = await createWarehouse(payload, profile);
        setSuccessNotice(`Gudang baru ${created.code} — ${created.name} berhasil ditambahkan.`);
      }
      setWhModal({ open: false });
    } catch (err) {
      setWhError(formatWmsError(err, 'Gagal menyimpan data gudang.'));
    } finally {
      setSaving(false);
    }
  };

  const handleSaveLocation = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocError(null);
    const wh = warehouses.find((w) => w.id === lWhId);
    if (!wh) {
      setLocError('Pilih gudang terlebih dahulu (tambahkan Gudang jika belum tersedia).');
      return;
    }
    if (!lZone.trim() || !lAisle.trim() || !lRack.trim() || !lBin.trim()) {
      setLocError('Zona, lorong, rak, dan bin wajib diisi.');
      return;
    }
    setSaving(true);
    try {
      const shortPrefix = wh.code.split('-')[1] || wh.code.slice(0, 3);
      const locationCode = `${shortPrefix}-${lZone.replace(/[^A-Z0-9]/gi, '').slice(0, 4)}-${lAisle}-${lRack}-${lBin}`.toUpperCase();
      await createWarehouseLocation(
        {
          warehouseId: wh.id,
          branchId: wh.branchId,
          locationCode,
          zone: lZone,
          aisle: lAisle,
          rack: lRack,
          bin: lBin,
          capacityUnits: Number(lCap) || 0,
          status: 'ACTIVE',
        },
        profile
      );
      setLocModal(false);
      setSuccessNotice(`Lokasi rak/bin ${locationCode} berhasil ditambahkan ke ${wh.name}.`);
    } catch (err) {
      setLocError(formatWmsError(err, 'Gagal menyimpan lokasi rak/bin.'));
    } finally {
      setSaving(false);
    }
  };

  const filteredWarehouses = useMemo(() => {
    const q = search.toLowerCase();
    return warehouses.filter((w) => {
      if (!canViewAllBranches && w.branchId !== profile.branchId) return false;
      if (!q) return true;
      return (
        w.code.toLowerCase().includes(q) ||
        w.name.toLowerCase().includes(q) ||
        w.branchName.toLowerCase().includes(q) ||
        w.managerName.toLowerCase().includes(q)
      );
    });
  }, [warehouses, canViewAllBranches, profile.branchId, search]);

  const filteredLocations = useMemo(() => {
    const q = search.toLowerCase();
    return locations.filter((l) => {
      if (!canViewAllBranches && l.branchId !== profile.branchId) return false;
      if (selectedWhFilter !== 'ALL' && l.warehouseId !== selectedWhFilter) return false;
      if (!q) return true;
      return l.locationCode.toLowerCase().includes(q) || l.zone.toLowerCase().includes(q);
    });
  }, [locations, canViewAllBranches, profile.branchId, selectedWhFilter, search]);

  const selectableBranches = useMemo(
    () =>
      canViewAllBranches
        ? branches
        : branches.filter((b) => b.id === profile.branchId).length > 0
        ? branches.filter((b) => b.id === profile.branchId)
        : branches,
    [branches, canViewAllBranches, profile.branchId]
  );

  const selectableWarehouses = useMemo(
    () =>
      canViewAllBranches
        ? warehouses
        : warehouses.filter((w) => w.branchId === profile.branchId).length > 0
        ? warehouses.filter((w) => w.branchId === profile.branchId)
        : warehouses,
    [warehouses, canViewAllBranches, profile.branchId]
  );

  return (
    <div className="space-y-5">
      {successNotice && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-3 flex items-center justify-between gap-3 text-xs text-emerald-800">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{successNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setSuccessNotice(null)}
            className="text-emerald-700 hover:underline font-medium shrink-0 cursor-pointer"
          >
            Tutup
          </button>
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 flex-1">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={
                mode === 'directory'
                  ? 'Cari kode gudang, nama, atau manajer...'
                  : 'Cari kode lokasi bin atau zona...'
              }
              className="w-full h-9 pl-9 pr-3 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
            />
          </div>

          {mode === 'locations' && (
            <select
              value={selectedWhFilter}
              onChange={(e) => setSelectedWhFilter(e.target.value)}
              className="h-9 px-3 text-xs border border-slate-200 rounded-lg bg-white text-slate-700 focus:outline-none focus:border-[#0F4C81]"
            >
              <option value="ALL">Semua Gudang</option>
              {selectableWarehouses.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.code} — {w.name}
                </option>
              ))}
            </select>
          )}
        </div>

        {canManageWarehouses && (
          <button
            type="button"
            onClick={() => {
              if (mode === 'directory') {
                openWhModal();
              } else {
                setLocError(null);
                setLWhId(selectableWarehouses[0]?.id || '');
                setLocModal(true);
              }
            }}
            className="min-h-[38px] inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-white bg-[#0F4C81] hover:bg-[#0B3A63] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{mode === 'directory' ? 'Tambah Gudang' : 'Tambah Lokasi Rak/Bin'}</span>
          </button>
        )}
      </div>

      {mode === 'directory' ? (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                  <th className="py-2.5 px-4">Kode</th>
                  <th className="py-2.5 px-4">Nama Gudang &amp; Alamat</th>
                  <th className="py-2.5 px-4">Klasifikasi</th>
                  <th className="py-2.5 px-4">Cabang Pemilik</th>
                  <th className="py-2.5 px-4">Kepala Gudang</th>
                  <th className="py-2.5 px-4 text-right">Luas (m²)</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredWarehouses.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-slate-500">
                      Belum ada fasilitas gudang terdaftar.
                    </td>
                  </tr>
                ) : (
                  filteredWarehouses.map((wh) => (
                    <tr key={wh.id} className="hover:bg-slate-50/80">
                      <td className="py-3 px-4 font-mono font-semibold text-[#0F4C81] whitespace-nowrap">
                        {wh.code}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">{wh.name}</div>
                        <div className="text-[11px] text-slate-500 truncate max-w-[260px]">{wh.address}</div>
                      </td>
                      <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                        {WH_TYPE_LABELS[wh.warehouseType]}
                      </td>
                      <td className="py-3 px-4 text-slate-700">{wh.branchName}</td>
                      <td className="py-3 px-4 text-slate-700">{wh.managerName}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-800">
                        {wh.capacitySqm.toLocaleString('id-ID')}
                      </td>
                      <td className="py-3 px-4">
                        <StatusText status={wh.status} />
                      </td>
                      <td className="py-3 px-4 text-right">
                        {canManageWarehouses && (
                          <button
                            type="button"
                            onClick={() => openWhModal(wh)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-md cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>Ubah</span>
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
                  <th className="py-2.5 px-4">Kode Lokasi</th>
                  <th className="py-2.5 px-4">Gudang</th>
                  <th className="py-2.5 px-4">Zona</th>
                  <th className="py-2.5 px-4">Lorong / Rak / Bin</th>
                  <th className="py-2.5 px-4 text-right">Kapasitas Unit</th>
                  <th className="py-2.5 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredLocations.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-slate-500">
                      Belum ada lokasi penyimpanan terdaftar.
                    </td>
                  </tr>
                ) : (
                  filteredLocations.map((loc) => {
                    const wh = warehouses.find((w) => w.id === loc.warehouseId);
                    return (
                      <tr key={loc.id} className="hover:bg-slate-50/80">
                        <td className="py-3 px-4 font-mono font-semibold text-[#0F4C81] whitespace-nowrap">
                          <span className="inline-flex items-center gap-1.5">
                            <MapPin className="w-3.5 h-3.5 text-slate-400" />
                            {loc.locationCode}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-slate-800">{wh ? wh.name : loc.warehouseId}</td>
                        <td className="py-3 px-4 font-mono text-slate-700">{loc.zone}</td>
                        <td className="py-3 px-4 font-mono text-slate-600">
                          Aisle {loc.aisle} · Rack {loc.rack} · Bin {loc.bin}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-800">
                          {loc.capacityUnits.toLocaleString('id-ID')}
                        </td>
                        <td className="py-3 px-4">
                          <StatusText status={loc.status} />
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Warehouse Modal */}
      <Modal
        open={whModal.open}
        onClose={() => setWhModal({ open: false })}
        title={whModal.editing ? 'Ubah Data Gudang' : 'Daftarkan Gudang Baru'}
      >
        <form onSubmit={handleSaveWh} className="space-y-4 text-xs">
          {whError && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-700">
              {whError}
            </div>
          )}

          {branches.length === 0 && (
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-amber-800 flex flex-wrap items-center justify-between gap-2">
              <span>Belum ada data Cabang / Unit induk. Tambahkan Cabang terlebih dahulu sebelum membuat Gudang.</span>
              {onNavigate && (
                <button
                  type="button"
                  onClick={() => {
                    setWhModal({ open: false });
                    onNavigate('organization-management');
                  }}
                  className="px-2.5 py-1 bg-amber-700 text-white rounded font-medium cursor-pointer"
                >
                  Buka Tambah Cabang
                </button>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Kode Gudang</label>
              <input
                required
                minLength={2}
                value={wCode}
                onChange={(e) => setWCode(e.target.value)}
                placeholder="WH-CAB-06"
                className="w-full h-9 px-3 border border-slate-200 rounded-lg font-mono uppercase focus:outline-none focus:border-[#0F4C81]"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Tipe Gudang</label>
              <select
                value={wType}
                onChange={(e) => setWType(e.target.value as WarehouseType)}
                className="w-full h-9 px-3 border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-[#0F4C81]"
              >
                <option value="NATIONAL_WAREHOUSE">National Warehouse (Pusat)</option>
                <option value="REGIONAL_WAREHOUSE">Regional Warehouse</option>
                <option value="BRANCH_WAREHOUSE">Branch Warehouse</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Nama Gudang</label>
            <input
              required
              minLength={2}
              value={wName}
              onChange={(e) => setWName(e.target.value)}
              placeholder="Gudang Cabang Balikpapan"
              className="w-full h-9 px-3 border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Cabang Pemilik</label>
            <select
              required
              value={wBranchId}
              onChange={(e) => setWBranchId(e.target.value)}
              className="w-full h-9 px-3 border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-[#0F4C81]"
            >
              {selectableBranches.length === 0 ? (
                <option value="">Belum ada cabang</option>
              ) : (
                selectableBranches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.code} — {b.name}
                  </option>
                ))
              )}
            </select>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Alamat Lokasi</label>
            <input
              required
              minLength={4}
              value={wAddress}
              onChange={(e) => setWAddress(e.target.value)}
              placeholder="Kawasan Industri Kariangau, Balikpapan"
              className="w-full h-9 px-3 border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Kepala Gudang</label>
              <input
                required
                minLength={2}
                value={wManager}
                onChange={(e) => setWManager(e.target.value)}
                placeholder="Nama Manajer"
                className="w-full h-9 px-3 border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Kapasitas (m²)</label>
              <input
                type="number"
                min={0}
                required
                value={wCap}
                onChange={(e) => setWCap(e.target.value)}
                className="w-full h-9 px-3 border border-slate-200 rounded-lg font-mono focus:outline-none focus:border-[#0F4C81]"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Status</label>
              <select
                value={wStatus}
                onChange={(e) => setWStatus(e.target.value as Warehouse['status'])}
                className="w-full h-9 px-3 border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-[#0F4C81]"
              >
                <option value="ACTIVE">Aktif</option>
                <option value="MAINTENANCE">Pemeliharaan</option>
                <option value="INACTIVE">Nonaktif</option>
              </select>
            </div>
          </div>
          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setWhModal({ open: false })}
              className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving || branches.length === 0}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#0F4C81] hover:bg-[#0B3A63] rounded-lg disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Menyimpan...' : 'Simpan Gudang'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Location Modal */}
      <Modal
        open={locModal}
        onClose={() => setLocModal(false)}
        title="Tambah Lokasi Penyimpanan (Zone / Rack / Bin)"
      >
        <form onSubmit={handleSaveLocation} className="space-y-4 text-xs">
          {locError && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-700">
              {locError}
            </div>
          )}
          <div>
            <label className="block font-medium text-slate-700 mb-1">Gudang</label>
            <select
              required
              value={lWhId}
              onChange={(e) => setLWhId(e.target.value)}
              className="w-full h-9 px-3 border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-[#0F4C81]"
            >
              {selectableWarehouses.length === 0 ? (
                <option value="">Belum ada gudang</option>
              ) : (
                selectableWarehouses.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.code} — {w.name}
                  </option>
                ))
              )}
            </select>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Zona</label>
              <input
                required
                value={lZone}
                onChange={(e) => setLZone(e.target.value)}
                className="w-full h-9 px-3 border border-slate-200 rounded-lg font-mono uppercase focus:outline-none focus:border-[#0F4C81]"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Lorong</label>
              <input
                required
                value={lAisle}
                onChange={(e) => setLAisle(e.target.value)}
                className="w-full h-9 px-3 border border-slate-200 rounded-lg font-mono uppercase focus:outline-none focus:border-[#0F4C81]"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Rak</label>
              <input
                required
                value={lRack}
                onChange={(e) => setLRack(e.target.value)}
                className="w-full h-9 px-3 border border-slate-200 rounded-lg font-mono uppercase focus:outline-none focus:border-[#0F4C81]"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Bin</label>
              <input
                required
                value={lBin}
                onChange={(e) => setLBin(e.target.value)}
                className="w-full h-9 px-3 border border-slate-200 rounded-lg font-mono uppercase focus:outline-none focus:border-[#0F4C81]"
              />
            </div>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Kapasitas Maksimum (Unit)</label>
            <input
              type="number"
              min={1}
              required
              value={lCap}
              onChange={(e) => setLCap(e.target.value)}
              className="w-full h-9 px-3 border border-slate-200 rounded-lg font-mono focus:outline-none focus:border-[#0F4C81]"
            />
          </div>
          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setLocModal(false)}
              className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving || selectableWarehouses.length === 0}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#0F4C81] hover:bg-[#0B3A63] rounded-lg disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Menyimpan...' : 'Simpan Lokasi'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
