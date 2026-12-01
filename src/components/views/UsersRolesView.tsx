import React, { useMemo, useState } from 'react';
import { Check, Edit3, RefreshCw, Search, Shield, ShieldCheck, UserPlus, XCircle } from 'lucide-react';
import {
  Branch,
  Department,
  Region,
  RoleDefinition,
  RoleId,
  UserInvitation,
  UserProfile,
  Warehouse,
} from '../../types/wms';
import {
  CORE_ROLE_IDS,
  DEFAULT_ROLE_DEFINITIONS,
  MODULE_LABELS,
  ROLE_LABELS,
} from '../../lib/architectureSpec';
import { formatWmsError } from '../../lib/firebase';
import {
  BOOTSTRAP_ADMIN_EMAIL,
  provisionUserAccount,
  revokeUserInvitation,
  syncStandardRoles,
  updateRoleDefinition,
  updateUserAccess,
} from '../../services/wmsService';
import { Modal } from '../Modal';
import { StatusText } from '../StatusText';

interface UsersRolesViewProps {
  mode: 'users' | 'roles';
  profile: UserProfile;
  isAdmin: boolean;
  isBootstrapAdmin?: boolean;
  users: UserProfile[];
  invitations?: UserInvitation[];
  roles: RoleDefinition[];
  regions: Region[];
  branches: Branch[];
  warehouses: Warehouse[];
  departments: Department[];
}

const ROLE_NIP_PREFIX: Record<string, string> = {
  super_admin: 'ADM-HQ',
  manager: 'MGR',
  spv: 'SPV',
  staff: 'STF',
  viewer: 'VWR',
};

const EXTENDED_ROLE_IDS: RoleId[] = (Object.keys(ROLE_LABELS) as RoleId[]).filter(
  (rid) => !CORE_ROLE_IDS.includes(rid)
);

export const UsersRolesView: React.FC<UsersRolesViewProps> = ({
  mode,
  profile,
  isAdmin,
  isBootstrapAdmin = false,
  users,
  invitations = [],
  roles,
  regions,
  branches,
  warehouses,
  departments,
}) => {
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'ALL' | RoleId>('ALL');
  const [roleTabScope, setRoleTabScope] = useState<'CORE' | 'ALL'>('CORE');
  const [editingUser, setEditingUser] = useState<UserProfile | null>(null);
  const [editingRole, setEditingRole] = useState<RoleDefinition | null>(null);
  const [createUserModal, setCreateUserModal] = useState(false);

  const [saving, setSaving] = useState(false);
  const [syncingRoles, setSyncingRoles] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);

  // User edit form
  const [uEmpId, setUEmpId] = useState('');
  const [uRoleId, setURoleId] = useState<RoleId>('viewer');
  const [uRegionId, setURegionId] = useState('');
  const [uBranchId, setUBranchId] = useState('');
  const [uWarehouseId, setUWarehouseId] = useState('');
  const [uDeptId, setUDeptId] = useState('');
  const [uStatus, setUStatus] = useState<UserProfile['status']>('ACTIVE');

  // Create user / Super Admin form
  const [cEmail, setCEmail] = useState('');
  const [cFullName, setCFullName] = useState('');
  const [cEmpId, setCEmpId] = useState('STF-001');
  const [cEmpTouched, setCEmpTouched] = useState(false);
  const [cRoleId, setCRoleId] = useState<RoleId>('staff');
  const [cRegionId, setCRegionId] = useState('');
  const [cBranchId, setCBranchId] = useState('');
  const [cWarehouseId, setCWarehouseId] = useState('');
  const [cDeptId, setCDeptId] = useState('');

  // Role edit form
  const [rModules, setRModules] = useState<string[]>([]);
  const [rApprove, setRApprove] = useState(false);
  const [rMaster, setRMaster] = useState(false);
  const [rStock, setRStock] = useState(false);
  const [rStatus, setRStatus] = useState<RoleDefinition['status']>('ACTIVE');

  const mergedRoles = useMemo(() => {
    const byId = new Map<string, RoleDefinition>();
    for (const def of DEFAULT_ROLE_DEFINITIONS) {
      byId.set(def.id, { ...def });
    }
    for (const live of roles) {
      byId.set(live.id, live);
    }
    const order = [...CORE_ROLE_IDS, ...EXTENDED_ROLE_IDS];
    return order
      .map((id) => byId.get(id))
      .filter((r): r is RoleDefinition => Boolean(r));
  }, [roles]);

  const missingCoreRoleCount = useMemo(() => {
    const liveIds = new Set(roles.map((r) => r.id));
    return CORE_ROLE_IDS.filter((id) => !liveIds.has(id)).length;
  }, [roles]);

  const displayedRoles = useMemo(() => {
    if (roleTabScope === 'CORE') {
      return mergedRoles.filter((r) => CORE_ROLE_IDS.includes(r.id));
    }
    return mergedRoles;
  }, [mergedRoles, roleTabScope]);

  const superAdminUsers = useMemo(
    () => users.filter((u) => u.roleId === 'super_admin' && u.status === 'ACTIVE'),
    [users]
  );

  const pendingInvitations = useMemo(
    () => invitations.filter((inv) => inv.status === 'PENDING'),
    [invitations]
  );

  const openUserModal = (u: UserProfile) => {
    setUEmpId(u.employeeId);
    setURoleId(u.roleId);
    setURegionId(u.regionId);
    setUBranchId(u.branchId);
    setUWarehouseId(u.warehouseId || '');
    setUDeptId(u.departmentId || '');
    setUStatus(u.status);
    setModalError(null);
    setEditingUser(u);
  };

  const openCreateUserModal = (presetRole: RoleId = 'staff') => {
    const defaultReg = regions.find((r) => r.id === 'REG_NATIONAL')?.id || regions[0]?.id || 'REG_NATIONAL';
    const defaultBr = branches.find((b) => b.id === 'BR_HO_JKT')?.id || branches[0]?.id || 'BR_HO_JKT';
    const prefix = ROLE_NIP_PREFIX[presetRole] || 'EMP';
    const seq = String(users.length + pendingInvitations.length + 1).padStart(3, '0');

    setCEmail('');
    setCFullName('');
    setCRoleId(presetRole);
    setCEmpId(`${prefix}-${seq}`);
    setCEmpTouched(false);
    setCRegionId(defaultReg);
    setCBranchId(defaultBr);
    setCWarehouseId('');
    setCDeptId('');
    setModalError(null);
    setCreateUserModal(true);
  };

  const handleCreateRoleSelect = (nextRole: RoleId) => {
    setCRoleId(nextRole);
    if (!cEmpTouched) {
      const prefix = ROLE_NIP_PREFIX[nextRole] || 'EMP';
      const seq = String(users.length + pendingInvitations.length + 1).padStart(3, '0');
      setCEmpId(`${prefix}-${seq}`);
    }
    if (nextRole === 'super_admin') {
      const hqReg = regions.find((r) => r.id === 'REG_NATIONAL')?.id;
      const hqBr = branches.find((b) => b.id === 'BR_HO_JKT')?.id;
      if (hqReg) setCRegionId(hqReg);
      if (hqBr) setCBranchId(hqBr);
    }
  };

  const openRoleModal = (r: RoleDefinition) => {
    setRModules([...r.modules]);
    setRApprove(r.canApprove);
    setRMaster(r.canMutateMaster);
    setRStock(r.canAdjustStock);
    setRStatus(r.status);
    setModalError(null);
    setEditingRole(r);
  };

  const toggleRoleModule = (modId: string) => {
    setRModules((prev) =>
      prev.includes(modId) ? prev.filter((m) => m !== modId) : [...prev, modId]
    );
  };

  const handleSyncStandardRoles = async () => {
    setSyncingRoles(true);
    setActionError(null);
    setSuccessNotice(null);
    try {
      const added = await syncStandardRoles(profile);
      setSuccessNotice(
        added > 0
          ? `${added} definisi role RBAC standar berhasil disinkronkan ke database.`
          : 'Seluruh definisi role RBAC standar sudah tersinkronisasi di database.'
      );
    } catch (err) {
      setActionError(formatWmsError(err, 'Gagal menyinkronkan definisi role RBAC.'));
    } finally {
      setSyncingRoles(false);
    }
  };

  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    setSaving(true);
    setModalError(null);
    try {
      await updateUserAccess(
        editingUser,
        {
          employeeId: uEmpId,
          roleId: uRoleId,
          regionId: uRegionId,
          branchId: uBranchId,
          warehouseId: uWarehouseId || undefined,
          departmentId: uDeptId || undefined,
          status: uStatus,
        },
        profile
      );
      setSuccessNotice(
        `Hak akses ${editingUser.email} berhasil diperbarui menjadi ${ROLE_LABELS[uRoleId]}.`
      );
      setEditingUser(null);
    } catch (err) {
      setModalError(formatWmsError(err, 'Gagal menyimpan perubahan hak akses pengguna.'));
    } finally {
      setSaving(false);
    }
  };

  const handleCreateUserSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setModalError(null);
    try {
      const res = await provisionUserAccount(
        {
          email: cEmail,
          fullName: cFullName,
          employeeId: cEmpId,
          roleId: cRoleId,
          regionId: cRegionId || 'REG_NATIONAL',
          branchId: cBranchId || 'BR_HO_JKT',
          warehouseId: cWarehouseId || undefined,
          departmentId: cDeptId || undefined,
          existingUsers: users,
        },
        profile
      );
      setSuccessNotice(
        res.mode === 'UPDATED_EXISTING'
          ? `Akun ${res.email} sudah ada dan langsung diperbarui ke role ${ROLE_LABELS[cRoleId]}.`
          : `Akun ${res.email} didaftarkan dengan role ${ROLE_LABELS[cRoleId]}. Hak akses aktif otomatis saat login pertama.`
      );
      setCreateUserModal(false);
    } catch (err) {
      setModalError(formatWmsError(err, 'Gagal mendaftarkan akun pengguna baru.'));
    } finally {
      setSaving(false);
    }
  };

  const handleRevokeInvitation = async (inv: UserInvitation) => {
    setActionError(null);
    setSuccessNotice(null);
    try {
      await revokeUserInvitation(inv, profile);
      setSuccessNotice(`Undangan akun ${inv.email} berhasil dibatalkan.`);
    } catch (err) {
      setActionError(formatWmsError(err, 'Gagal membatalkan undangan akun.'));
    }
  };

  const handleSaveRole = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRole) return;
    if (rModules.length === 0) {
      setModalError('Pilih minimal 1 modul akses untuk role ini.');
      return;
    }
    setSaving(true);
    setModalError(null);
    try {
      await updateRoleDefinition(
        editingRole,
        {
          canApprove: rApprove,
          canMutateMaster: rMaster,
          canAdjustStock: rStock,
          modules: rModules,
          status: rStatus,
        },
        profile
      );
      setSuccessNotice(`Matriks izin untuk role ${editingRole.name} berhasil diperbarui.`);
      setEditingRole(null);
    } catch (err) {
      setModalError(formatWmsError(err, 'Gagal menyimpan konfigurasi role.'));
    } finally {
      setSaving(false);
    }
  };

  const filteredUsers = useMemo(() => {
    const q = search.toLowerCase();
    return users.filter((u) => {
      if (roleFilter !== 'ALL' && u.roleId !== roleFilter) return false;
      if (!q) return true;
      return (
        u.fullName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.employeeId.toLowerCase().includes(q) ||
        u.roleName.toLowerCase().includes(q)
      );
    });
  }, [users, search, roleFilter]);

  const selectedCreateRolePreview = useMemo(
    () => mergedRoles.find((r) => r.id === cRoleId) || mergedRoles[0],
    [mergedRoles, cRoleId]
  );

  const editFilteredBranches = useMemo(
    () => (uRegionId ? branches.filter((b) => b.regionId === uRegionId) : branches),
    [branches, uRegionId]
  );

  const createFilteredBranches = useMemo(
    () => (cRegionId ? branches.filter((b) => b.regionId === cRegionId) : branches),
    [branches, cRegionId]
  );

  return (
    <div className="space-y-5">
      {actionError && (
        <div className="bg-rose-50 border border-rose-200 rounded-xl px-4 py-3 text-xs text-rose-800 flex items-center justify-between gap-3">
          <span>{actionError}</span>
          <button
            type="button"
            onClick={() => setActionError(null)}
            className="font-semibold hover:underline shrink-0 cursor-pointer"
          >
            Tutup
          </button>
        </div>
      )}

      {successNotice && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-3 text-xs text-emerald-800 flex items-center justify-between gap-3">
          <span>{successNotice}</span>
          <button
            type="button"
            onClick={() => setSuccessNotice(null)}
            className="font-semibold hover:underline shrink-0 cursor-pointer"
          >
            Tutup
          </button>
        </div>
      )}

      {mode === 'users' ? (
        <>
          {/* Super Admin Governance Summary Card */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-lg bg-[#0F4C81]/10 text-[#0F4C81] flex items-center justify-center shrink-0">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Otoritas Akun Super Admin
                  </h3>
                  <span className="text-[11px] font-mono text-[#0F4C81]">
                    Root: {BOOTSTRAP_ADMIN_EMAIL}
                  </span>
                </div>
                <p className="text-xs text-slate-600">
                  {superAdminUsers.length > 0 ? (
                    <>
                      Terdapat{' '}
                      <span className="font-semibold text-slate-900 tabular-nums">
                        {superAdminUsers.length}
                      </span>{' '}
                      akun Super Admin aktif:{' '}
                      <span className="font-mono text-slate-800">
                        {superAdminUsers.map((u) => u.email).join(' · ')}
                      </span>
                    </>
                  ) : (
                    <>
                      Akun utama <span className="font-mono">{BOOTSTRAP_ADMIN_EMAIL}</span> otomatis
                      memiliki otoritas Super Admin nasional penuh.
                    </>
                  )}
                </p>
                {!isBootstrapAdmin && isAdmin && (
                  <p className="text-[11px] text-slate-500">
                    Catatan: Anda masuk sebagai Admin delegasi; Anda dapat mendaftarkan akun baru
                    untuk peran Super Admin, Manager, SPV, Staff, maupun Viewer.
                  </p>
                )}
              </div>
            </div>
            {isAdmin && (
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => openCreateUserModal('super_admin')}
                  className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0F4C81] bg-sky-50 hover:bg-sky-100 border border-sky-200 rounded-lg whitespace-nowrap cursor-pointer"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Buat Akun Super Admin</span>
                </button>
                <button
                  type="button"
                  onClick={() => openCreateUserModal('staff')}
                  className="min-h-[36px] inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#0F4C81] hover:bg-[#0B3A63] rounded-lg whitespace-nowrap cursor-pointer"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>Tambah Akun Pengguna</span>
                </button>
              </div>
            )}
          </div>

          {/* Search & Filter Bar */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[260px]">
              <div className="relative flex-1 min-w-[200px] max-w-sm">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Cari nama, email, NIP pegawai, atau role..."
                  className="w-full h-9 pl-9 pr-3 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
                />
              </div>
              <select
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value as 'ALL' | RoleId)}
                className="h-9 px-3 text-xs border border-slate-200 rounded-lg bg-white text-slate-700 focus:outline-none focus:border-[#0F4C81]"
              >
                <option value="ALL">Semua Role ({users.length})</option>
                {CORE_ROLE_IDS.map((rid) => (
                  <option key={rid} value={rid}>
                    {ROLE_LABELS[rid]}
                  </option>
                ))}
                {EXTENDED_ROLE_IDS.map((rid) => (
                  <option key={rid} value={rid}>
                    {ROLE_LABELS[rid]}
                  </option>
                ))}
              </select>
            </div>
            <p className="text-xs text-slate-500">
              Pengguna baru tanpa undangan otomatis terdaftar sebagai{' '}
              <span className="font-medium text-slate-700">Viewer</span> hingga diotorisasi Admin.
            </p>
          </div>

          {/* Active Users Directory */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                    <th className="py-2.5 px-4">NIP &amp; Pengguna</th>
                    <th className="py-2.5 px-4">Role RBAC</th>
                    <th className="py-2.5 px-4">Cabang &amp; Wilayah</th>
                    <th className="py-2.5 px-4">Status</th>
                    <th className="py-2.5 px-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {filteredUsers.map((u) => {
                    const br = branches.find((b) => b.id === u.branchId);
                    const wh = warehouses.find((w) => w.id === u.warehouseId);
                    return (
                      <tr key={u.uid} className="hover:bg-slate-50/80">
                        <td className="py-3 px-4">
                          <div className="font-medium text-slate-900">{u.fullName}</div>
                          <div className="text-[11px] text-slate-500">
                            <span className="font-mono">{u.employeeId}</span> · {u.email}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-[#0F4C81]">
                            {ROLE_LABELS[u.roleId] || u.roleName}
                          </div>
                          <div className="text-[11px] font-mono text-slate-400">{u.roleId}</div>
                        </td>
                        <td className="py-3 px-4 text-slate-700">
                          <div>{br ? `${br.code} — ${br.name}` : u.branchId}</div>
                          {wh && (
                            <div className="text-[11px] text-slate-500">
                              Gudang: {wh.code} — {wh.name}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <StatusText status={u.status} />
                        </td>
                        <td className="py-3 px-4 text-right">
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() => openUserModal(u)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-md whitespace-nowrap cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              <span>Atur Akses</span>
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                  {filteredUsers.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-xs text-slate-500">
                        Tidak ada pengguna yang cocok dengan filter pencarian.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Pre-Provisioned Invitations Table */}
          {isAdmin && invitations.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-slate-50/50">
                <div>
                  <h4 className="text-xs font-semibold text-slate-900">
                    Daftar Pra-Registrasi Akun ({pendingInvitations.length} Menunggu Aktivasi)
                  </h4>
                  <p className="text-[11px] text-slate-500">
                    Akun otomatis aktif sesuai role saat pengguna masuk memakai Google dengan email
                    terdaftar.
                  </p>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                      <th className="py-2.5 px-4">NIP &amp; Email Terdaftar</th>
                      <th className="py-2.5 px-4">Role Target</th>
                      <th className="py-2.5 px-4">Penempatan Cabang</th>
                      <th className="py-2.5 px-4">Status</th>
                      <th className="py-2.5 px-4 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {invitations.map((inv) => {
                      const br = branches.find((b) => b.id === inv.branchId);
                      return (
                        <tr key={inv.id} className="hover:bg-slate-50/80">
                          <td className="py-3 px-4">
                            <div className="font-medium text-slate-900">{inv.fullName}</div>
                            <div className="text-[11px] text-slate-500">
                              <span className="font-mono">{inv.employeeId}</span> · {inv.email}
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-semibold text-[#0F4C81]">
                              {ROLE_LABELS[inv.roleId] || inv.roleName}
                            </div>
                            <div className="text-[11px] font-mono text-slate-400">{inv.roleId}</div>
                          </td>
                          <td className="py-3 px-4 text-slate-700">
                            {br ? `${br.code} — ${br.name}` : inv.branchId}
                          </td>
                          <td className="py-3 px-4">
                            <StatusText status={inv.status} />
                          </td>
                          <td className="py-3 px-4 text-right">
                            {inv.status === 'PENDING' && (
                              <button
                                type="button"
                                onClick={() => handleRevokeInvitation(inv)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50 rounded-md whitespace-nowrap cursor-pointer"
                              >
                                <XCircle className="w-3.5 h-3.5" />
                                <span>Batalkan</span>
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
        </>
      ) : (
        <div className="space-y-4">
          {/* 5 Core Roles Summary Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            {CORE_ROLE_IDS.map((rid) => {
              const roleDef = mergedRoles.find((r) => r.id === rid);
              if (!roleDef) return null;
              return (
                <div
                  key={rid}
                  className="bg-white border border-slate-200 rounded-xl p-3.5 flex flex-col justify-between gap-2"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900">{roleDef.name}</span>
                      <span className="text-[10px] font-mono text-[#0F4C81]">
                        {roleDef.scopeLevel}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-slate-500 leading-relaxed">
                      {roleDef.description}
                    </p>
                  </div>
                  <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-600 tabular-nums">
                    <span>{roleDef.modules.length} modul</span>
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => openRoleModal(roleDef)}
                        className="font-semibold text-[#0F4C81] hover:underline cursor-pointer"
                      >
                        Atur Izin
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-2.5">
                <Shield className="w-4 h-4 text-[#0F4C81]" />
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    Matriks Hak Akses Role-Based (RBAC)
                  </h3>
                  <p className="text-xs text-slate-500">
                    Atur modul terbuka, wewenang persetujuan, mutasi master, dan transaksi stok per
                    role
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex border border-slate-200 rounded-lg overflow-hidden text-xs">
                  <button
                    type="button"
                    onClick={() => setRoleTabScope('CORE')}
                    className={`px-3 py-1.5 font-medium cursor-pointer ${
                      roleTabScope === 'CORE'
                        ? 'bg-[#0F4C81] text-white'
                        : 'bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    5 Role Utama
                  </button>
                  <button
                    type="button"
                    onClick={() => setRoleTabScope('ALL')}
                    className={`px-3 py-1.5 font-medium cursor-pointer ${
                      roleTabScope === 'ALL'
                        ? 'bg-[#0F4C81] text-white'
                        : 'bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    Semua Role ({mergedRoles.length})
                  </button>
                </div>

                {isAdmin && (
                  <button
                    type="button"
                    onClick={handleSyncStandardRoles}
                    disabled={syncingRoles}
                    className="min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0F4C81] bg-sky-50 hover:bg-sky-100 border border-sky-200 rounded-lg whitespace-nowrap cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${syncingRoles ? 'animate-spin' : ''}`} />
                    <span>
                      {missingCoreRoleCount > 0
                        ? `Simpan ${missingCoreRoleCount} Role Baru ke DB`
                        : 'Sinkronkan Role RBAC'}
                    </span>
                  </button>
                )}
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                    <th className="py-2.5 px-4">Role</th>
                    <th className="py-2.5 px-4">Lingkup</th>
                    <th className="py-2.5 px-4">Modul Terbuka</th>
                    <th className="py-2.5 px-4 text-center">Approval</th>
                    <th className="py-2.5 px-4 text-center">Master Data</th>
                    <th className="py-2.5 px-4 text-center">Stok Ledger</th>
                    <th className="py-2.5 px-4">Status</th>
                    <th className="py-2.5 px-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {displayedRoles.map((r) => {
                    const isCore = CORE_ROLE_IDS.includes(r.id);
                    return (
                      <tr key={r.id} className="hover:bg-slate-50/80">
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-slate-900">{r.name}</span>
                            {isCore && (
                              <span className="text-[10px] font-mono uppercase tracking-wide text-[#0F4C81]">
                                · INTI
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500 max-w-xs">{r.description}</div>
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-700">{r.scopeLevel}</td>
                        <td className="py-3 px-4 text-slate-600 max-w-sm">
                          {r.modules.join(' · ')}
                        </td>
                        <td className="py-3 px-4 text-center">
                          {r.canApprove ? (
                            <Check className="w-4 h-4 text-emerald-600 mx-auto" />
                          ) : (
                            <span className="text-slate-300">—</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-center">
                          {r.canMutateMaster ? (
                            <Check className="w-4 h-4 text-emerald-600 mx-auto" />
                          ) : (
                            <span className="text-slate-300">—</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-center">
                          {r.canAdjustStock ? (
                            <Check className="w-4 h-4 text-emerald-600 mx-auto" />
                          ) : (
                            <span className="text-slate-300">—</span>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <StatusText status={r.status} />
                        </td>
                        <td className="py-3 px-4 text-right">
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() => openRoleModal(r)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-md whitespace-nowrap cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              <span>Konfigurasi</span>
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
        </div>
      )}

      {/* Create User / Super Admin Modal */}
      <Modal
        open={createUserModal}
        onClose={() => setCreateUserModal(false)}
        title="Buat & Otorisasi Akun Pengguna"
        subtitle="Tetapkan role (Super Admin, Manager, SPV, Staff, Viewer) untuk email Google pengguna"
      >
        <form onSubmit={handleCreateUserSubmit} className="space-y-4 text-xs">
          {modalError && (
            <div className="bg-rose-50 border border-rose-200 rounded-lg px-3 py-2 text-rose-700">
              {modalError}
            </div>
          )}

          <div>
            <label className="block font-medium text-slate-700 mb-1.5">
              Pilih Role Cepat (5 Role Utama)
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {CORE_ROLE_IDS.map((rid) => (
                <button
                  key={rid}
                  type="button"
                  onClick={() => handleCreateRoleSelect(rid)}
                  className={`px-2.5 py-2 rounded-lg border text-center font-semibold transition-colors cursor-pointer ${
                    cRoleId === rid
                      ? 'border-[#0F4C81] bg-[#0F4C81] text-white'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {rid === 'spv' ? 'SPV' : ROLE_LABELS[rid]}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Email Akun Google</label>
              <input
                type="email"
                required
                value={cEmail}
                onChange={(e) => setCEmail(e.target.value)}
                placeholder="nama.pengguna@gmail.com"
                className="w-full h-9 px-3 border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Nama Lengkap</label>
              <input
                required
                value={cFullName}
                onChange={(e) => setCFullName(e.target.value)}
                placeholder="Contoh: Budi Santoso"
                className="w-full h-9 px-3 border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Nomor Pegawai (NIP)</label>
              <input
                required
                value={cEmpId}
                onChange={(e) => {
                  setCEmpTouched(true);
                  setCEmpId(e.target.value);
                }}
                className="w-full h-9 px-3 border border-slate-200 rounded-lg font-mono focus:outline-none focus:border-[#0F4C81]"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Role RBAC</label>
              <select
                value={cRoleId}
                onChange={(e) => handleCreateRoleSelect(e.target.value as RoleId)}
                className="w-full h-9 px-3 border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-[#0F4C81]"
              >
                <optgroup label="5 Role Inti RBAC">
                  {CORE_ROLE_IDS.map((rid) => (
                    <option key={rid} value={rid}>
                      {ROLE_LABELS[rid]}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Role Spesialis Lanjutan">
                  {EXTENDED_ROLE_IDS.map((rid) => (
                    <option key={rid} value={rid}>
                      {ROLE_LABELS[rid]}
                    </option>
                  ))}
                </optgroup>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Wilayah</label>
              <select
                value={cRegionId}
                onChange={(e) => {
                  const nextReg = e.target.value;
                  setCRegionId(nextReg);
                  const firstBr = branches.find((b) => b.regionId === nextReg);
                  if (firstBr) setCBranchId(firstBr.id);
                }}
                className="w-full h-9 px-3 border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-[#0F4C81]"
              >
                {regions.length === 0 && <option value="REG_NATIONAL">REG_NATIONAL</option>}
                {regions.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.code} — {r.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Cabang Penempatan</label>
              <select
                value={cBranchId}
                onChange={(e) => setCBranchId(e.target.value)}
                className="w-full h-9 px-3 border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-[#0F4C81]"
              >
                {createFilteredBranches.length === 0 && (
                  <option value="BR_HO_JKT">BR_HO_JKT</option>
                )}
                {createFilteredBranches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.code} — {b.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Gudang (Opsional)</label>
              <select
                value={cWarehouseId}
                onChange={(e) => setCWarehouseId(e.target.value)}
                className="w-full h-9 px-3 border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-[#0F4C81]"
              >
                <option value="">Semua Gudang Cabang</option>
                {warehouses.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.code} — {w.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Departemen (Opsional)
              </label>
              <select
                value={cDeptId}
                onChange={(e) => setCDeptId(e.target.value)}
                className="w-full h-9 px-3 border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-[#0F4C81]"
              >
                <option value="">Umum</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.code} — {d.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {selectedCreateRolePreview && (
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-1">
              <div className="font-semibold text-slate-800">
                Ringkasan Hak Akses: {selectedCreateRolePreview.name} (
                {selectedCreateRolePreview.scopeLevel})
              </div>
              <div className="text-[11px] text-slate-600">
                Modul: <span className="font-mono">{selectedCreateRolePreview.modules.join(', ')}</span>
              </div>
              <div className="text-[11px] text-slate-600">
                Approval: {selectedCreateRolePreview.canApprove ? 'Ya' : 'Tidak'} · Master Data:{' '}
                {selectedCreateRolePreview.canMutateMaster ? 'Ya' : 'Tidak'} · Stok Ledger:{' '}
                {selectedCreateRolePreview.canAdjustStock ? 'Ya' : 'Tidak'}
              </div>
            </div>
          )}

          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setCreateUserModal(false)}
              className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#0F4C81] hover:bg-[#0B3A63] rounded-lg cursor-pointer"
            >
              {saving ? 'Menyimpan...' : 'Daftarkan Akun'}
            </button>
          </div>
        </form>
      </Modal>

      {/* User Access Modal */}
      <Modal
        open={!!editingUser}
        onClose={() => setEditingUser(null)}
        title={`Atur Hak Akses — ${editingUser?.fullName || ''}`}
        subtitle={editingUser?.email}
      >
        <form onSubmit={handleSaveUser} className="space-y-4 text-xs">
          {modalError && (
            <div className="bg-rose-50 border border-rose-200 rounded-lg px-3 py-2 text-rose-700">
              {modalError}
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Nomor Pegawai (NIP)</label>
              <input
                required
                value={uEmpId}
                onChange={(e) => setUEmpId(e.target.value)}
                className="w-full h-9 px-3 border border-slate-200 rounded-lg font-mono focus:outline-none focus:border-[#0F4C81]"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Role RBAC</label>
              <select
                value={uRoleId}
                onChange={(e) => setURoleId(e.target.value as RoleId)}
                className="w-full h-9 px-3 border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-[#0F4C81]"
              >
                <optgroup label="5 Role Inti RBAC">
                  {CORE_ROLE_IDS.map((rid) => (
                    <option key={rid} value={rid}>
                      {ROLE_LABELS[rid]}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Role Spesialis Lanjutan">
                  {EXTENDED_ROLE_IDS.map((rid) => (
                    <option key={rid} value={rid}>
                      {ROLE_LABELS[rid]}
                    </option>
                  ))}
                </optgroup>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Wilayah</label>
              <select
                value={uRegionId}
                onChange={(e) => {
                  const nextReg = e.target.value;
                  setURegionId(nextReg);
                  const firstBr = branches.find((b) => b.regionId === nextReg);
                  if (firstBr) setUBranchId(firstBr.id);
                }}
                className="w-full h-9 px-3 border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-[#0F4C81]"
              >
                {regions.length === 0 && <option value="REG_NATIONAL">REG_NATIONAL</option>}
                {regions.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.code} — {r.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Cabang Penempatan</label>
              <select
                value={uBranchId}
                onChange={(e) => setUBranchId(e.target.value)}
                className="w-full h-9 px-3 border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-[#0F4C81]"
              >
                {editFilteredBranches.length === 0 && (
                  <option value="BR_HO_JKT">BR_HO_JKT</option>
                )}
                {editFilteredBranches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.code} — {b.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Gudang (Opsional)</label>
              <select
                value={uWarehouseId}
                onChange={(e) => setUWarehouseId(e.target.value)}
                className="w-full h-9 px-3 border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-[#0F4C81]"
              >
                <option value="">Semua Gudang Cabang</option>
                {warehouses.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.code} — {w.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Departemen (Opsional)</label>
              <select
                value={uDeptId}
                onChange={(e) => setUDeptId(e.target.value)}
                className="w-full h-9 px-3 border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-[#0F4C81]"
              >
                <option value="">Umum</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.code} — {d.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Status Akun</label>
              <select
                value={uStatus}
                onChange={(e) => setUStatus(e.target.value as UserProfile['status'])}
                className="w-full h-9 px-3 border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-[#0F4C81]"
              >
                <option value="ACTIVE">Aktif</option>
                <option value="INACTIVE">Nonaktif</option>
                <option value="SUSPENDED">Ditangguhkan</option>
              </select>
            </div>
          </div>
          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditingUser(null)}
              className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#0F4C81] hover:bg-[#0B3A63] rounded-lg cursor-pointer"
            >
              {saving ? 'Menyimpan...' : 'Simpan Hak Akses'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Role Config Modal */}
      <Modal
        open={!!editingRole}
        onClose={() => setEditingRole(null)}
        title={`Konfigurasi Izin — ${editingRole?.name || ''}`}
        subtitle={editingRole?.description}
      >
        <form onSubmit={handleSaveRole} className="space-y-4 text-xs">
          {modalError && (
            <div className="bg-rose-50 border border-rose-200 rounded-lg px-3 py-2 text-rose-700">
              {modalError}
            </div>
          )}

          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="font-semibold text-slate-800">
                Modul Menu yang Dapat Diakses ({rModules.length}/{MODULE_LABELS.length})
              </label>
              <div className="flex items-center gap-2 text-[11px]">
                <button
                  type="button"
                  onClick={() => setRModules(MODULE_LABELS.map((m) => m.id))}
                  className="text-[#0F4C81] font-medium hover:underline cursor-pointer"
                >
                  Pilih Semua
                </button>
                <span className="text-slate-300">|</span>
                <button
                  type="button"
                  onClick={() => {
                    const def = DEFAULT_ROLE_DEFINITIONS.find((d) => d.id === editingRole?.id);
                    if (def) {
                      setRModules([...def.modules]);
                      setRApprove(def.canApprove);
                      setRMaster(def.canMutateMaster);
                      setRStock(def.canAdjustStock);
                    }
                  }}
                  className="text-slate-600 font-medium hover:underline cursor-pointer"
                >
                  Reset Standar
                </button>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-56 overflow-y-auto pr-1">
              {MODULE_LABELS.map((mod) => {
                const checked = rModules.includes(mod.id);
                return (
                  <label
                    key={mod.id}
                    className={`flex items-start gap-2.5 p-2.5 border rounded-lg cursor-pointer transition-colors ${
                      checked ? 'border-[#0F4C81] bg-sky-50/40' : 'border-slate-200 bg-white'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleRoleModule(mod.id)}
                      className="mt-0.5 rounded border-slate-300"
                    />
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-800">{mod.label}</div>
                      <div className="text-[11px] text-slate-500 leading-snug">
                        {mod.description}
                      </div>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="pt-2 border-t border-slate-100 space-y-2.5">
            <div className="font-semibold text-slate-800">Wewenang Aksi Operasional</div>
            <label className="flex items-center gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={rApprove}
                onChange={(e) => setRApprove(e.target.checked)}
                className="rounded border-slate-300"
              />
              <span className="text-slate-800 font-medium">
                Wewenang Persetujuan (Approval Workflow)
              </span>
            </label>
            <label className="flex items-center gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={rMaster}
                onChange={(e) => setRMaster(e.target.checked)}
                className="rounded border-slate-300"
              />
              <span className="text-slate-800 font-medium">
                Kelola Master Data (Organisasi, Gudang, SKU)
              </span>
            </label>
            <label className="flex items-center gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={rStock}
                onChange={(e) => setRStock(e.target.checked)}
                className="rounded border-slate-300"
              />
              <span className="text-slate-800 font-medium">
                Eksekusi Transaksi Ledger &amp; Penyesuaian Stok
              </span>
            </label>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Status Role</label>
            <select
              value={rStatus}
              onChange={(e) => setRStatus(e.target.value as RoleDefinition['status'])}
              className="w-full h-9 px-3 border border-slate-200 rounded-lg bg-white"
            >
              <option value="ACTIVE">Aktif</option>
              <option value="INACTIVE">Nonaktif</option>
            </select>
          </div>
          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditingRole(null)}
              className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#0F4C81] hover:bg-[#0B3A63] rounded-lg cursor-pointer"
            >
              {saving ? 'Menyimpan...' : 'Simpan Matriks'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
