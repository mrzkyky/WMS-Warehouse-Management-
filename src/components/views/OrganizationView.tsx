import React, { useMemo, useState } from 'react';
import { Building2, CheckCircle2, Edit3, Plus, Search } from 'lucide-react';
import { Branch, Department, OrgType, Region, UserProfile } from '../../types/wms';
import {
  createBranch,
  createDepartment,
  createRegion,
  updateBranch,
  updateDepartment,
  updateRegion,
} from '../../services/wmsService';
import { formatWmsError } from '../../lib/firebase';
import { Modal } from '../Modal';
import { DetailDrawer } from '../DetailDrawer';
import { StatusText } from '../StatusText';

interface OrganizationViewProps {
  profile: UserProfile;
  isAdmin: boolean;
  regions: Region[];
  branches: Branch[];
  departments: Department[];
}

const ORG_TYPE_LABELS: Record<OrgType, string> = {
  HEAD_OFFICE: 'Head Office / Pusat',
  REGIONAL_OFFICE: 'Regional Office',
  BRANCH_OFFICE: 'Branch Office',
  OPERATIONAL_UNIT: 'Operational Unit',
};

export const OrganizationView: React.FC<OrganizationViewProps> = ({
  profile,
  isAdmin,
  regions,
  branches,
  departments,
}) => {
  const [tab, setTab] = useState<'branches' | 'regions' | 'departments'>('branches');
  const [search, setSearch] = useState('');
  const [regionFilter, setRegionFilter] = useState('ALL');

  const [branchModal, setBranchModal] = useState<{ open: boolean; editing?: Branch }>({ open: false });
  const [regionModal, setRegionModal] = useState<{ open: boolean; editing?: Region }>({ open: false });
  const [deptModal, setDeptModal] = useState<{ open: boolean; editing?: Department }>({ open: false });
  const [selectedBranch, setSelectedBranch] = useState<Branch | null>(null);
  const [saving, setSaving] = useState(false);

  const [branchError, setBranchError] = useState<string | null>(null);
  const [regionError, setRegionError] = useState<string | null>(null);
  const [deptError, setDeptError] = useState<string | null>(null);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);

  const canManageRegions = isAdmin;
  const canManageBranches = isAdmin || ['manager', 'regional_manager'].includes(profile.roleId);
  const canManageDepts = isAdmin || ['manager', 'regional_manager', 'branch_manager'].includes(profile.roleId);
  const canSeeAllBranches = isAdmin || ['manager', 'regional_manager'].includes(profile.roleId);

  // Branch form state
  const [bCode, setBCode] = useState('');
  const [bName, setBName] = useState('');
  const [bType, setBType] = useState<OrgType>('BRANCH_OFFICE');
  const [bRegionId, setBRegionId] = useState('');
  const [bCity, setBCity] = useState('');
  const [bAddress, setBAddress] = useState('');
  const [bPic, setBPic] = useState('');
  const [bPhone, setBPhone] = useState('');
  const [bStatus, setBStatus] = useState<'ACTIVE' | 'INACTIVE'>('ACTIVE');

  // Region form state
  const [rCode, setRCode] = useState('');
  const [rName, setRName] = useState('');
  const [rDirector, setRDirector] = useState('');
  const [rStatus, setRStatus] = useState<'ACTIVE' | 'INACTIVE'>('ACTIVE');

  // Department form state
  const [dCode, setDCode] = useState('');
  const [dName, setDName] = useState('');
  const [dBranchId, setDBranchId] = useState('');
  const [dHead, setDHead] = useState('');
  const [dStatus, setDStatus] = useState<'ACTIVE' | 'INACTIVE'>('ACTIVE');

  // Inline quick region creation inside branch modal when regions are empty
  const [inlineRegionOpen, setInlineRegionOpen] = useState(false);

  const openBranchForm = (editing?: Branch) => {
    setBranchError(null);
    setInlineRegionOpen(regions.length === 0 && canManageRegions && !editing);
    if (editing) {
      setBCode(editing.code);
      setBName(editing.name);
      setBType(editing.orgType);
      setBRegionId(editing.regionId);
      setBCity(editing.city);
      setBAddress(editing.address);
      setBPic(editing.picName);
      setBPhone(editing.picPhone || '');
      setBStatus(editing.status);
    } else {
      setBCode('');
      setBName('');
      setBType('BRANCH_OFFICE');
      setBRegionId(regions[0]?.id || '');
      setBCity('');
      setBAddress('');
      setBPic('');
      setBPhone('');
      setBStatus('ACTIVE');
    }
    setBranchModal({ open: true, editing });
  };

  const openRegionForm = (editing?: Region) => {
    setRegionError(null);
    if (editing) {
      setRCode(editing.code);
      setRName(editing.name);
      setRDirector(editing.regionalDirector);
      setRStatus(editing.status);
    } else {
      setRCode('');
      setRName('');
      setRDirector('');
      setRStatus('ACTIVE');
    }
    setRegionModal({ open: true, editing });
  };

  const openDeptForm = (editing?: Department) => {
    setDeptError(null);
    if (editing) {
      setDCode(editing.code);
      setDName(editing.name);
      setDBranchId(editing.branchId);
      setDHead(editing.headName);
      setDStatus(editing.status);
    } else {
      const ownBranch = branches.find((b) => b.id === profile.branchId);
      setDCode('');
      setDName('');
      setDBranchId(ownBranch?.id || branches[0]?.id || '');
      setDHead('');
      setDStatus('ACTIVE');
    }
    setDeptModal({ open: true, editing });
  };

  const handleSaveBranch = async (e: React.FormEvent) => {
    e.preventDefault();
    setBranchError(null);
    if (bCode.trim().length < 2 || bName.trim().length < 2 || bCity.trim().length < 2 || bPic.trim().length < 2) {
      setBranchError('Kode cabang, nama unit/cabang, kota, dan penanggung jawab minimal 2 karakter.');
      return;
    }
    if (bAddress.trim().length < 4) {
      setBranchError('Alamat lengkap minimal 4 karakter.');
      return;
    }
    setSaving(true);
    try {
      let reg = regions.find((r) => r.id === bRegionId);
      if (!reg && inlineRegionOpen && canManageRegions) {
        if (rCode.trim().length < 2 || rName.trim().length < 2 || rDirector.trim().length < 2) {
          setBranchError('Kode wilayah, nama wilayah, dan direktur wilayah minimal 2 karakter.');
          setSaving(false);
          return;
        }
        reg = await createRegion(
          { code: rCode, name: rName, regionalDirector: rDirector, status: 'ACTIVE' },
          profile
        );
        setBRegionId(reg.id);
        setRCode('');
        setRName('');
        setRDirector('');
        setInlineRegionOpen(false);
      }
      if (!reg) {
        setBranchError('Pilih wilayah terlebih dahulu (atau tambahkan Wilayah di tab Wilayah).');
        setSaving(false);
        return;
      }

      const payload = {
        code: bCode,
        name: bName,
        orgType: bType,
        regionId: reg.id,
        regionName: reg.name,
        city: bCity,
        address: bAddress,
        picName: bPic,
        picPhone: bPhone,
        status: bStatus,
      };
      if (branchModal.editing) {
        await updateBranch(branchModal.editing.id, branchModal.editing, payload, profile);
        setSuccessNotice(`Cabang / Unit ${payload.code.trim().toUpperCase()} berhasil diperbarui.`);
      } else {
        const created = await createBranch(payload, profile);
        setSuccessNotice(`Cabang / Unit ${created.code} — ${created.name} berhasil ditambahkan.`);
      }
      setBranchModal({ open: false });
    } catch (err) {
      setBranchError(formatWmsError(err, 'Gagal menyimpan data cabang/unit.'));
    } finally {
      setSaving(false);
    }
  };

  const handleSaveRegion = async (e: React.FormEvent) => {
    e.preventDefault();
    setRegionError(null);
    if (rCode.trim().length < 2 || rName.trim().length < 2 || rDirector.trim().length < 2) {
      setRegionError('Kode wilayah, nama wilayah, dan regional director minimal 2 karakter.');
      return;
    }
    setSaving(true);
    try {
      if (regionModal.editing) {
        await updateRegion(
          regionModal.editing.id,
          regionModal.editing,
          { code: rCode, name: rName, regionalDirector: rDirector, status: rStatus },
          profile
        );
        setSuccessNotice(`Wilayah ${rCode.trim().toUpperCase()} berhasil diperbarui.`);
      } else {
        const created = await createRegion(
          { code: rCode, name: rName, regionalDirector: rDirector, status: rStatus },
          profile
        );
        setSuccessNotice(`Wilayah ${created.code} — ${created.name} berhasil ditambahkan.`);
      }
      setRegionModal({ open: false });
    } catch (err) {
      setRegionError(formatWmsError(err, 'Gagal menyimpan wilayah.'));
    } finally {
      setSaving(false);
    }
  };

  const handleSaveDept = async (e: React.FormEvent) => {
    e.preventDefault();
    setDeptError(null);
    if (!dBranchId) {
      setDeptError('Pilih cabang induk terlebih dahulu.');
      return;
    }
    if (dCode.trim().length < 2 || dName.trim().length < 2 || dHead.trim().length < 2) {
      setDeptError('Kode, nama unit/departemen, dan nama kepala minimal 2 karakter.');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        code: dCode,
        name: dName,
        branchId: dBranchId,
        headName: dHead,
        status: dStatus,
      };
      if (deptModal.editing) {
        await updateDepartment(deptModal.editing.id, deptModal.editing, payload, profile);
        setSuccessNotice(`Unit / Departemen ${payload.code.trim().toUpperCase()} berhasil diperbarui.`);
      } else {
        const created = await createDepartment(payload, profile);
        setSuccessNotice(`Unit / Departemen ${created.code} — ${created.name} berhasil ditambahkan.`);
      }
      setDeptModal({ open: false });
      setDCode('');
      setDName('');
      setDHead('');
    } catch (err) {
      setDeptError(formatWmsError(err, 'Gagal menyimpan unit/departemen.'));
    } finally {
      setSaving(false);
    }
  };

  const filteredBranches = useMemo(() => {
    const q = search.toLowerCase();
    return branches.filter((b) => {
      if (!canSeeAllBranches && b.id !== profile.branchId) return false;
      if (regionFilter !== 'ALL' && b.regionId !== regionFilter) return false;
      if (!q) return true;
      return (
        b.code.toLowerCase().includes(q) ||
        b.name.toLowerCase().includes(q) ||
        b.city.toLowerCase().includes(q) ||
        b.picName.toLowerCase().includes(q)
      );
    });
  }, [branches, canSeeAllBranches, profile.branchId, regionFilter, search]);

  const filteredDepts = useMemo(() => {
    return departments.filter((d) => canSeeAllBranches || d.branchId === profile.branchId);
  }, [departments, canSeeAllBranches, profile.branchId]);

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
      {/* Header & Tabs */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start">
          <button
            type="button"
            onClick={() => setTab('branches')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              tab === 'branches' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Cabang &amp; Unit ({filteredBranches.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('regions')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              tab === 'regions' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Wilayah ({regions.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('departments')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              tab === 'departments' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Departemen / Unit ({filteredDepts.length})
          </button>
        </div>

        <div className="flex items-center gap-2">
          {tab === 'branches' && canManageBranches && (
            <button
              type="button"
              onClick={() => openBranchForm()}
              className="min-h-[38px] inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-white bg-[#0F4C81] hover:bg-[#0B3A63] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Tambah Cabang / Unit</span>
            </button>
          )}
          {tab === 'regions' && canManageRegions && (
            <button
              type="button"
              onClick={() => openRegionForm()}
              className="min-h-[38px] inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-white bg-[#0F4C81] hover:bg-[#0B3A63] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Tambah Wilayah</span>
            </button>
          )}
          {tab === 'departments' && canManageDepts && (
            <button
              type="button"
              onClick={() => openDeptForm()}
              className="min-h-[38px] inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-white bg-[#0F4C81] hover:bg-[#0B3A63] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Tambah Unit / Departemen</span>
            </button>
          )}
        </div>
      </div>

      {/* Branches Tab */}
      {tab === 'branches' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[220px] max-w-sm">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari kode cabang, nama, kota, atau PIC..."
                className="w-full h-9 pl-9 pr-3 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
              />
            </div>
            <select
              value={regionFilter}
              onChange={(e) => setRegionFilter(e.target.value)}
              className="h-9 px-3 text-xs border border-slate-200 rounded-lg text-slate-700 bg-white focus:outline-none focus:border-[#0F4C81]"
            >
              <option value="ALL">Semua Wilayah</option>
              {regions.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.code} — {r.name}
                </option>
              ))}
            </select>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                  <th className="py-2.5 px-4">Kode</th>
                  <th className="py-2.5 px-4">Nama Unit / Cabang</th>
                  <th className="py-2.5 px-4">Tipe Organisasi</th>
                  <th className="py-2.5 px-4">Wilayah &amp; Kota</th>
                  <th className="py-2.5 px-4">Penanggung Jawab</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredBranches.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-500">
                      Belum ada cabang yang cocok dengan filter.
                    </td>
                  </tr>
                ) : (
                  filteredBranches.map((br) => (
                    <tr
                      key={br.id}
                      onClick={() => setSelectedBranch(br)}
                      className="hover:bg-slate-50/90 cursor-pointer"
                    >
                      <td className="py-3 px-4 font-mono font-semibold text-[#0F4C81] whitespace-nowrap">
                        {br.code}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">{br.name}</div>
                        <div className="text-[11px] text-slate-500 truncate max-w-[260px]">{br.address}</div>
                      </td>
                      <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                        {ORG_TYPE_LABELS[br.orgType]}
                      </td>
                      <td className="py-3 px-4">
                        <div className="text-slate-800">{br.city}</div>
                        <div className="text-[11px] text-slate-500">{br.regionName}</div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="text-slate-800">{br.picName}</div>
                        {br.picPhone && <div className="text-[11px] font-mono text-slate-500">{br.picPhone}</div>}
                      </td>
                      <td className="py-3 px-4">
                        <StatusText status={br.status} />
                      </td>
                      <td className="py-3 px-4 text-right" onClick={(e) => e.stopPropagation()}>
                        {canManageBranches && (
                          <button
                            type="button"
                            onClick={() => openBranchForm(br)}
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
      )}

      {/* Regions Tab */}
      {tab === 'regions' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                  <th className="py-2.5 px-4">Kode Wilayah</th>
                  <th className="py-2.5 px-4">Nama Wilayah</th>
                  <th className="py-2.5 px-4">Regional Director</th>
                  <th className="py-2.5 px-4">Jumlah Cabang</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {regions.map((reg) => {
                  const count = branches.filter((b) => b.regionId === reg.id).length;
                  return (
                    <tr key={reg.id} className="hover:bg-slate-50/80">
                      <td className="py-3 px-4 font-mono font-semibold text-[#0F4C81]">{reg.code}</td>
                      <td className="py-3 px-4 font-medium text-slate-900">{reg.name}</td>
                      <td className="py-3 px-4 text-slate-600">{reg.regionalDirector}</td>
                      <td className="py-3 px-4 font-mono tabular-nums text-slate-700">{count} cabang</td>
                      <td className="py-3 px-4">
                        <StatusText status={reg.status} />
                      </td>
                      <td className="py-3 px-4 text-right">
                        {canManageRegions && (
                          <button
                            type="button"
                            onClick={() => openRegionForm(reg)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-md cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>Ubah</span>
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Departments Tab */}
      {tab === 'departments' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                  <th className="py-2.5 px-4">Kode</th>
                  <th className="py-2.5 px-4">Nama Unit / Departemen</th>
                  <th className="py-2.5 px-4">Cabang Induk</th>
                  <th className="py-2.5 px-4">Kepala Unit / Departemen</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredDepts.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-slate-500">
                      Belum ada unit atau departemen terdaftar.
                    </td>
                  </tr>
                ) : (
                  filteredDepts.map((d) => {
                    const br = branches.find((b) => b.id === d.branchId);
                    return (
                      <tr key={d.id} className="hover:bg-slate-50/80">
                        <td className="py-3 px-4 font-mono font-semibold text-[#0F4C81]">{d.code}</td>
                        <td className="py-3 px-4 font-medium text-slate-900">{d.name}</td>
                        <td className="py-3 px-4 text-slate-600">{br ? `${br.code} — ${br.name}` : d.branchId}</td>
                        <td className="py-3 px-4 text-slate-700">{d.headName}</td>
                        <td className="py-3 px-4">
                          <StatusText status={d.status} />
                        </td>
                        <td className="py-3 px-4 text-right">
                          {canManageDepts && (
                            <button
                              type="button"
                              onClick={() => openDeptForm(d)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-md cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              <span>Ubah</span>
                            </button>
                          )}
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

      {/* Branch Detail Drawer */}
      <DetailDrawer
        open={!!selectedBranch}
        onClose={() => setSelectedBranch(null)}
        title={selectedBranch?.name || ''}
        subtitle={selectedBranch?.code}
      >
        {selectedBranch && (
          <div className="space-y-5 text-xs">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200">
              <div className="flex items-center gap-2.5">
                <Building2 className="w-4 h-4 text-[#0F4C81]" />
                <span className="font-medium text-slate-800">{ORG_TYPE_LABELS[selectedBranch.orgType]}</span>
              </div>
              <StatusText status={selectedBranch.status} />
            </div>
            <dl className="space-y-3">
              <div>
                <dt className="text-slate-400">Wilayah Operasional</dt>
                <dd className="mt-0.5 font-medium text-slate-900">{selectedBranch.regionName}</dd>
              </div>
              <div>
                <dt className="text-slate-400">Kota &amp; Alamat</dt>
                <dd className="mt-0.5 text-slate-800">
                  {selectedBranch.city} — {selectedBranch.address}
                </dd>
              </div>
              <div>
                <dt className="text-slate-400">Penanggung Jawab (PIC)</dt>
                <dd className="mt-0.5 font-medium text-slate-900">
                  {selectedBranch.picName} {selectedBranch.picPhone ? `(${selectedBranch.picPhone})` : ''}
                </dd>
              </div>
              <div>
                <dt className="text-slate-400">Departemen Terdaftar</dt>
                <dd className="mt-1 space-y-1.5">
                  {departments.filter((d) => d.branchId === selectedBranch.id).length === 0 ? (
                    <span className="text-slate-500">Belum ada departemen terdaftar.</span>
                  ) : (
                    departments
                      .filter((d) => d.branchId === selectedBranch.id)
                      .map((d) => (
                        <div key={d.id} className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg">
                          <span className="font-mono font-semibold text-[#0F4C81]">{d.code}</span>
                          <span className="mx-1.5 text-slate-400">·</span>
                          <span className="font-medium text-slate-800">{d.name}</span>
                        </div>
                      ))
                  )}
                </dd>
              </div>
            </dl>
          </div>
        )}
      </DetailDrawer>

      {/* Branch Modal */}
      <Modal
        open={branchModal.open}
        onClose={() => setBranchModal({ open: false })}
        title={branchModal.editing ? 'Ubah Data Cabang / Unit' : 'Tambah Cabang / Unit Operasional'}
        subtitle="Kode cabang wajib unik untuk integrasi inventaris nasional"
      >
        <form onSubmit={handleSaveBranch} className="space-y-4 text-xs">
          {branchError && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-700">
              {branchError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Kode Cabang / Unit</label>
              <input
                required
                minLength={2}
                value={bCode}
                onChange={(e) => setBCode(e.target.value)}
                placeholder="CAB-SMG-01"
                className="w-full h-9 px-3 border border-slate-200 rounded-lg font-mono uppercase focus:outline-none focus:border-[#0F4C81]"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Tipe Organisasi</label>
              <select
                value={bType}
                onChange={(e) => setBType(e.target.value as OrgType)}
                className="w-full h-9 px-3 border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-[#0F4C81]"
              >
                <option value="HEAD_OFFICE">Head Office / Pusat</option>
                <option value="REGIONAL_OFFICE">Regional Office</option>
                <option value="BRANCH_OFFICE">Branch Office</option>
                <option value="OPERATIONAL_UNIT">Operational Unit</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Nama Cabang / Unit Operasional</label>
            <input
              required
              minLength={2}
              value={bName}
              onChange={(e) => setBName(e.target.value)}
              placeholder="Kantor Cabang Semarang"
              className="w-full h-9 px-3 border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block font-medium text-slate-700">Wilayah</label>
                {!branchModal.editing && canManageRegions && (
                  <button
                    type="button"
                    onClick={() => setInlineRegionOpen((v) => !v)}
                    className="text-[11px] font-medium text-[#0F4C81] hover:underline cursor-pointer"
                  >
                    {inlineRegionOpen ? 'Pilih Wilayah Ada' : '+ Buat Wilayah Baru'}
                  </button>
                )}
              </div>
              {inlineRegionOpen && canManageRegions && !branchModal.editing ? (
                <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
                  <div className="grid grid-cols-3 gap-2">
                    <input
                      required={inlineRegionOpen}
                      minLength={2}
                      value={rCode}
                      onChange={(e) => setRCode(e.target.value)}
                      placeholder="REG-01"
                      className="h-8 px-2 border border-slate-200 rounded bg-white font-mono uppercase focus:outline-none focus:border-[#0F4C81]"
                    />
                    <input
                      required={inlineRegionOpen}
                      minLength={2}
                      value={rName}
                      onChange={(e) => setRName(e.target.value)}
                      placeholder="Nama Wilayah"
                      className="col-span-2 h-8 px-2 border border-slate-200 rounded bg-white focus:outline-none focus:border-[#0F4C81]"
                    />
                  </div>
                  <input
                    required={inlineRegionOpen}
                    minLength={2}
                    value={rDirector}
                    onChange={(e) => setRDirector(e.target.value)}
                    placeholder="Nama Direktur Wilayah"
                    className="w-full h-8 px-2 border border-slate-200 rounded bg-white focus:outline-none focus:border-[#0F4C81]"
                  />
                </div>
              ) : (
                <select
                  required
                  value={bRegionId}
                  onChange={(e) => setBRegionId(e.target.value)}
                  className="w-full h-9 px-3 border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-[#0F4C81]"
                >
                  {regions.length === 0 ? (
                    <option value="">Belum ada wilayah</option>
                  ) : (
                    regions.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.code} — {r.name}
                      </option>
                    ))
                  )}
                </select>
              )}
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Kota</label>
              <input
                required
                minLength={2}
                value={bCity}
                onChange={(e) => setBCity(e.target.value)}
                placeholder="Semarang"
                className="w-full h-9 px-3 border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
              />
            </div>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Alamat Lengkap</label>
            <input
              required
              minLength={4}
              value={bAddress}
              onChange={(e) => setBAddress(e.target.value)}
              placeholder="Jl. Kaligawe Raya KM 5, Semarang"
              className="w-full h-9 px-3 border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Penanggung Jawab</label>
              <input
                required
                minLength={2}
                value={bPic}
                onChange={(e) => setBPic(e.target.value)}
                placeholder="Nama PIC"
                className="w-full h-9 px-3 border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Telepon PIC</label>
              <input
                value={bPhone}
                onChange={(e) => setBPhone(e.target.value)}
                placeholder="024-7654321"
                className="w-full h-9 px-3 border border-slate-200 rounded-lg font-mono focus:outline-none focus:border-[#0F4C81]"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Status</label>
              <select
                value={bStatus}
                onChange={(e) => setBStatus(e.target.value as 'ACTIVE' | 'INACTIVE')}
                className="w-full h-9 px-3 border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-[#0F4C81]"
              >
                <option value="ACTIVE">Aktif</option>
                <option value="INACTIVE">Nonaktif (Soft Delete)</option>
              </select>
            </div>
          </div>
          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setBranchModal({ open: false })}
              className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#0F4C81] hover:bg-[#0B3A63] rounded-lg disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Menyimpan...' : 'Simpan Cabang / Unit'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Region Modal */}
      <Modal
        open={regionModal.open}
        onClose={() => setRegionModal({ open: false })}
        title={regionModal.editing ? 'Ubah Wilayah' : 'Tambah Wilayah Nasional'}
      >
        <form onSubmit={handleSaveRegion} className="space-y-4 text-xs">
          {regionError && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-700">
              {regionError}
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Kode Wilayah</label>
              <input
                required
                minLength={2}
                value={rCode}
                onChange={(e) => setRCode(e.target.value)}
                placeholder="REG-04"
                className="w-full h-9 px-3 border border-slate-200 rounded-lg font-mono uppercase focus:outline-none focus:border-[#0F4C81]"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Status</label>
              <select
                value={rStatus}
                onChange={(e) => setRStatus(e.target.value as 'ACTIVE' | 'INACTIVE')}
                className="w-full h-9 px-3 border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-[#0F4C81]"
              >
                <option value="ACTIVE">Aktif</option>
                <option value="INACTIVE">Nonaktif</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Nama Wilayah</label>
            <input
              required
              minLength={2}
              value={rName}
              onChange={(e) => setRName(e.target.value)}
              placeholder="Wilayah Jawa Tengah & DIY"
              className="w-full h-9 px-3 border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Regional Director</label>
            <input
              required
              minLength={2}
              value={rDirector}
              onChange={(e) => setRDirector(e.target.value)}
              placeholder="Nama Direktur Wilayah"
              className="w-full h-9 px-3 border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
            />
          </div>
          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setRegionModal({ open: false })}
              className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#0F4C81] hover:bg-[#0B3A63] rounded-lg disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Menyimpan...' : 'Simpan Wilayah'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Department / Unit Modal */}
      <Modal
        open={deptModal.open}
        onClose={() => setDeptModal({ open: false })}
        title={deptModal.editing ? 'Ubah Unit / Departemen' : 'Tambah Unit / Departemen Cabang'}
      >
        <form onSubmit={handleSaveDept} className="space-y-4 text-xs">
          {deptError && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-700">
              {deptError}
            </div>
          )}

          {branches.length === 0 && (
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-amber-800">
              Belum ada Cabang terdaftar. Silakan tambahkan Cabang / Unit pada tab Cabang &amp; Unit terlebih dahulu.
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Kode Unit / Departemen</label>
              <input
                required
                minLength={2}
                value={dCode}
                onChange={(e) => setDCode(e.target.value)}
                placeholder="DEP-FIN"
                className="w-full h-9 px-3 border border-slate-200 rounded-lg font-mono uppercase focus:outline-none focus:border-[#0F4C81]"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Cabang Induk</label>
              <select
                required
                value={dBranchId}
                onChange={(e) => setDBranchId(e.target.value)}
                className="w-full h-9 px-3 border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-[#0F4C81]"
              >
                {branches.length === 0 ? (
                  <option value="">Belum ada cabang</option>
                ) : (
                  branches
                    .filter((b) => canSeeAllBranches || b.id === profile.branchId)
                    .map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.code} — {b.name}
                      </option>
                    ))
                )}
              </select>
            </div>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Nama Unit / Departemen</label>
            <input
              required
              minLength={2}
              value={dName}
              onChange={(e) => setDName(e.target.value)}
              placeholder="Pemeliharaan Aset & Fasilitas"
              className="w-full h-9 px-3 border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Kepala Unit / Departemen</label>
              <input
                required
                minLength={2}
                value={dHead}
                onChange={(e) => setDHead(e.target.value)}
                placeholder="Nama Kepala Unit / Departemen"
                className="w-full h-9 px-3 border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Status</label>
              <select
                value={dStatus}
                onChange={(e) => setDStatus(e.target.value as 'ACTIVE' | 'INACTIVE')}
                className="w-full h-9 px-3 border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-[#0F4C81]"
              >
                <option value="ACTIVE">Aktif</option>
                <option value="INACTIVE">Nonaktif</option>
              </select>
            </div>
          </div>
          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setDeptModal({ open: false })}
              className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving || branches.length === 0}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#0F4C81] hover:bg-[#0B3A63] rounded-lg disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Menyimpan...' : 'Simpan Unit / Departemen'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
