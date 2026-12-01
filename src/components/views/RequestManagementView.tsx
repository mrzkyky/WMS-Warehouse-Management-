import React, { useEffect, useMemo, useState } from 'react';
import {
  Edit3,
  Eye,
  FilePlus2,
  Plus,
  Search,
  Trash2,
  XCircle,
} from 'lucide-react';
import {
  ApprovalRecord,
  ApprovalWorkflowStep,
  Branch,
  Department,
  ItemMaster,
  RequestPriority,
  RoleId,
  StockRequest,
  StockRequestItem,
  UserProfile,
  Warehouse,
} from '../../types/wms';
import {
  cancelStockRequest,
  createStockRequest,
  reviseAndResubmitRequest,
  subscribeRequestApprovals,
  subscribeRequestItems,
} from '../../services/wmsService';
import { ROLE_LABELS } from '../../lib/architectureSpec';
import { Modal } from '../Modal';
import { DetailDrawer } from '../DetailDrawer';
import { StatusText } from '../StatusText';
import { formatTimestamp } from './NationalDashboard';

interface RequestManagementViewProps {
  profile: UserProfile;
  isAdmin: boolean;
  branches: Branch[];
  departments: Department[];
  warehouses: Warehouse[];
  items: ItemMaster[];
  requests: StockRequest[];
  workflowSteps: ApprovalWorkflowStep[];
}

interface DraftLineInput {
  key: string;
  itemId: string;
  qty: string;
  notes: string;
}

export const RequestManagementView: React.FC<RequestManagementViewProps> = ({
  profile,
  isAdmin,
  branches,
  departments,
  warehouses,
  items,
  requests,
  workflowSteps,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [priorityFilter, setPriorityFilter] = useState('ALL');

  // Create Modal
  const [createOpen, setCreateOpen] = useState(false);
  const [branchId, setBranchId] = useState(profile.branchId);
  const [deptId, setDeptId] = useState('');
  const [targetWhId, setTargetWhId] = useState('');
  const [priority, setPriority] = useState<RequestPriority>('NORMAL');
  const [reason, setReason] = useState('');
  const [notes, setNotes] = useState('');
  const [draftLines, setDraftLines] = useState<DraftLineInput[]>([]);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Detail Drawer + Live Subcollections
  const [selectedReq, setSelectedReq] = useState<StockRequest | null>(null);
  const [detailItems, setDetailItems] = useState<StockRequestItem[]>([]);
  const [detailApprovals, setDetailApprovals] = useState<ApprovalRecord[]>([]);
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  // Revise Modal
  const [reviseOpen, setReviseOpen] = useState(false);
  const [reviseDeptId, setReviseDeptId] = useState('');
  const [reviseWhId, setReviseWhId] = useState('');
  const [revisePriority, setRevisePriority] = useState<RequestPriority>('NORMAL');
  const [reviseReason, setReviseReason] = useState('');
  const [reviseNotes, setReviseNotes] = useState('');
  const [reviseLineQty, setReviseLineQty] = useState<Record<string, string>>({});
  const [reviseLineNotes, setReviseLineNotes] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!selectedReq) {
      setDetailItems([]);
      setDetailApprovals([]);
      return;
    }
    const unsubItems = subscribeRequestItems(selectedReq.id, setDetailItems);
    const unsubApr = subscribeRequestApprovals(selectedReq.id, setDetailApprovals);
    return () => {
      unsubItems();
      unsubApr();
    };
  }, [selectedReq?.id]);

  // Keep selectedReq synced with live updates from requests array
  const liveSelectedReq = useMemo(() => {
    if (!selectedReq) return null;
    return requests.find((r) => r.id === selectedReq.id) || selectedReq;
  }, [selectedReq, requests]);

  const scopedRequests = useMemo(() => {
    const q = search.toLowerCase();
    return requests.filter((r) => {
      if (!isAdmin && r.branchId !== profile.branchId && r.requesterUid !== profile.uid) {
        return false;
      }
      if (statusFilter !== 'ALL' && r.status !== statusFilter) return false;
      if (priorityFilter !== 'ALL' && r.priority !== priorityFilter) return false;
      if (!q) return true;
      return (
        r.requestNo.toLowerCase().includes(q) ||
        r.branchName.toLowerCase().includes(q) ||
        r.departmentName.toLowerCase().includes(q) ||
        r.requesterName.toLowerCase().includes(q) ||
        r.reason.toLowerCase().includes(q)
      );
    });
  }, [requests, isAdmin, profile.branchId, profile.uid, statusFilter, priorityFilter, search]);

  const kpis = useMemo(() => {
    const base = requests.filter(
      (r) => isAdmin || r.branchId === profile.branchId || r.requesterUid === profile.uid
    );
    return {
      total: base.length,
      pending: base.filter((r) => ['SUBMITTED', 'UNDER_REVIEW'].includes(r.status)).length,
      revision: base.filter((r) => r.status === 'REVISION_REQUIRED').length,
      approved: base.filter((r) =>
        ['APPROVED', 'PARTIALLY_APPROVED', 'PROCESSING', 'READY_TO_SHIP', 'SHIPPED', 'COMPLETED'].includes(r.status)
      ).length,
    };
  }, [requests, isAdmin, profile.branchId, profile.uid]);

  const availableDeptsForBranch = useMemo(() => {
    const list = departments.filter((d) => d.branchId === branchId && d.status === 'ACTIVE');
    return list.length > 0 ? list : departments.filter((d) => d.status === 'ACTIVE');
  }, [departments, branchId]);

  const supplyWarehouses = useMemo(() => {
    const preferred = warehouses.filter(
      (w) => w.status === 'ACTIVE' && (w.warehouseType === 'NATIONAL_WAREHOUSE' || w.warehouseType === 'REGIONAL_WAREHOUSE')
    );
    return preferred.length > 0 ? preferred : warehouses.filter((w) => w.status === 'ACTIVE');
  }, [warehouses]);

  const openCreateModal = () => {
    const defaultBranch = isAdmin
      ? branches[0]?.id || profile.branchId
      : profile.branchId;
    const branchDepts = departments.filter((d) => d.branchId === defaultBranch);
    const defaultDept = (branchDepts[0] || departments[0])?.id || '';
    const defaultWh = supplyWarehouses[0]?.id || warehouses[0]?.id || '';

    setBranchId(defaultBranch);
    setDeptId(defaultDept);
    setTargetWhId(defaultWh);
    setPriority('NORMAL');
    setReason('');
    setNotes('');
    setDraftLines(
      items[0]
        ? [{ key: `row_${Date.now()}`, itemId: items[0].id, qty: '5', notes: '' }]
        : []
    );
    setFormError(null);
    setCreateOpen(true);
  };

  const addDraftLine = () => {
    const usedIds = new Set(draftLines.map((l) => l.itemId));
    const nextItem = items.find((i) => !usedIds.has(i.id)) || items[0];
    if (!nextItem) return;
    setDraftLines((prev) => [
      ...prev,
      { key: `row_${Date.now()}_${prev.length}`, itemId: nextItem.id, qty: '1', notes: '' },
    ]);
  };

  const removeDraftLine = (key: string) => {
    setDraftLines((prev) => prev.filter((l) => l.key !== key));
  };

  const handleSubmitCreate = async (submitImmediately: boolean) => {
    const br = branches.find((b) => b.id === branchId);
    const dept = departments.find((d) => d.id === deptId);
    const wh = warehouses.find((w) => w.id === targetWhId);

    if (!br || !dept || !wh) {
      setFormError('Lengkapi cabang, departemen, dan gudang pemasok.');
      return;
    }
    if (draftLines.length === 0) {
      setFormError('Tambahkan minimal 1 SKU barang.');
      return;
    }

    const preparedLines: Array<{ item: ItemMaster; requestedQty: number; notes?: string }> = [];
    const seen = new Set<string>();
    for (const row of draftLines) {
      const itm = items.find((i) => i.id === row.itemId);
      const q = Number(row.qty);
      if (!itm) {
        setFormError('Pilihan SKU tidak valid.');
        return;
      }
      if (seen.has(itm.id)) {
        setFormError(`SKU ${itm.sku} dipilih lebih dari sekali. Gabungkan kuantitasnya pada satu baris.`);
        return;
      }
      seen.add(itm.id);
      if (!Number.isFinite(q) || q < 1) {
        setFormError(`Kuantitas ${itm.sku} harus minimal 1.`);
        return;
      }
      preparedLines.push({ item: itm, requestedQty: Math.floor(q), notes: row.notes });
    }

    setSaving(true);
    setFormError(null);
    try {
      const newReqId = await createStockRequest({
        branch: br,
        department: dept,
        targetWarehouse: wh,
        priority,
        reason,
        notes,
        lines: preparedLines,
        submitImmediately,
        workflowSteps,
        actor: profile,
      });
      setCreateOpen(false);
      // Wait for snapshot or select optimistically when snapshot arrives
      const created = requests.find((r) => r.id === newReqId);
      if (created) setSelectedReq(created);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal membuat pengajuan barang.');
    } finally {
      setSaving(false);
    }
  };

  const openReviseModal = (req: StockRequest) => {
    setReviseDeptId(req.departmentId);
    setReviseWhId(req.targetWarehouseId);
    setRevisePriority(req.priority);
    setReviseReason(req.reason);
    setReviseNotes(req.notes || '');
    const qMap: Record<string, string> = {};
    const nMap: Record<string, string> = {};
    detailItems.forEach((line) => {
      qMap[line.id] = String(line.requestedQty);
      nMap[line.id] = line.notes || '';
    });
    setReviseLineQty(qMap);
    setReviseLineNotes(nMap);
    setFormError(null);
    setReviseOpen(true);
  };

  const handleSaveRevision = async (submitNow: boolean) => {
    if (!liveSelectedReq) return;
    const dept = departments.find((d) => d.id === reviseDeptId);
    const wh = warehouses.find((w) => w.id === reviseWhId);
    if (!dept || !wh) {
      setFormError('Departemen atau gudang pemasok tidak valid.');
      return;
    }

    const updates = detailItems.map((line) => ({
      line,
      requestedQty: Math.floor(Number(reviseLineQty[line.id] ?? line.requestedQty)),
      notes: reviseLineNotes[line.id] ?? line.notes ?? '',
    }));

    setSaving(true);
    setFormError(null);
    try {
      await reviseAndResubmitRequest({
        request: liveSelectedReq,
        department: dept,
        targetWarehouse: wh,
        priority: revisePriority,
        reason: reviseReason,
        notes: reviseNotes,
        lineUpdates: updates,
        submitNow,
        actor: profile,
      });
      setReviseOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal memperbarui pengajuan.');
    } finally {
      setSaving(false);
    }
  };

  const handleCancelRequest = async (req: StockRequest) => {
    setActionBusy(true);
    setActionError(null);
    try {
      await cancelStockRequest(req, 'Dibatalkan oleh pemohon dari modul Request Management', profile);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Gagal membatalkan pengajuan.');
    } finally {
      setActionBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Total Pengajuan</div>
          <div className="mt-1 font-display text-lg font-bold text-slate-900 tabular-nums">
            {kpis.total}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Dalam Alur Persetujuan</div>
          <div className="mt-1 font-display text-lg font-bold text-[#0F4C81] tabular-nums">
            {kpis.pending}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Dikembalikan untuk Revisi</div>
          <div className="mt-1 font-display text-lg font-bold text-amber-700 tabular-nums">
            {kpis.revision}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Disetujui / Siap Distribusi</div>
          <div className="mt-1 font-display text-lg font-bold text-emerald-700 tabular-nums">
            {kpis.approved}
          </div>
        </div>
      </div>

      {/* Filters & Primary CTA */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nomor request, cabang, atau alasan..."
              className="w-full h-9 pl-9 pr-3 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-9 px-3 text-xs border border-slate-200 rounded-lg bg-white text-slate-700"
          >
            <option value="ALL">Semua Status</option>
            <option value="DRAFT">Draf</option>
            <option value="SUBMITTED">Diajukan</option>
            <option value="UNDER_REVIEW">Dalam Persetujuan</option>
            <option value="REVISION_REQUIRED">Perlu Revisi</option>
            <option value="APPROVED">Disetujui</option>
            <option value="PARTIALLY_APPROVED">Disetujui Sebagian</option>
            <option value="PROCESSING">Diproses Gudang</option>
            <option value="READY_TO_SHIP">Siap Kirim</option>
            <option value="SHIPPED">Dikirim</option>
            <option value="COMPLETED">Selesai</option>
            <option value="REJECTED">Ditolak</option>
            <option value="CANCELLED">Dibatalkan</option>
          </select>

          <select
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
            className="h-9 px-3 text-xs border border-slate-200 rounded-lg bg-white text-slate-700"
          >
            <option value="ALL">Semua Prioritas</option>
            <option value="URGENT">Mendesak</option>
            <option value="HIGH">Tinggi</option>
            <option value="NORMAL">Normal</option>
            <option value="LOW">Rendah</option>
          </select>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          disabled={branches.length === 0 || warehouses.length === 0 || items.length === 0}
          className="min-h-[38px] inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-white bg-[#0F4C81] hover:bg-[#0B3A63] disabled:opacity-50 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
        >
          <FilePlus2 className="w-3.5 h-3.5" />
          <span>Buat Pengajuan Barang</span>
        </button>
      </div>

      {/* Requests Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                <th className="py-2.5 px-4">No. Pengajuan &amp; Waktu</th>
                <th className="py-2.5 px-4">Cabang &amp; Pemohon</th>
                <th className="py-2.5 px-4">Gudang Pemasok</th>
                <th className="py-2.5 px-4">Prioritas</th>
                <th className="py-2.5 px-4 text-right">SKU / Unit</th>
                <th className="py-2.5 px-4">Status &amp; Tahap</th>
                <th className="py-2.5 px-4 text-right">Detail</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {scopedRequests.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-500">
                    Belum ada pengajuan barang yang sesuai filter. Klik &ldquo;Buat Pengajuan Barang&rdquo; untuk memulai permintaan stok cabang.
                  </td>
                </tr>
              ) : (
                scopedRequests.map((req) => (
                  <tr
                    key={req.id}
                    onClick={() => {
                      setActionError(null);
                      setSelectedReq(req);
                    }}
                    className="hover:bg-slate-50/80 cursor-pointer align-top"
                  >
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="font-mono font-semibold text-[#0F4C81]">
                        {req.requestNo}
                      </div>
                      <div className="font-mono text-[11px] text-slate-400">
                        {formatTimestamp(req.createdAt)}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-900">{req.branchName}</div>
                      <div className="text-[11px] text-slate-500">
                        {req.departmentName} · {req.requesterName}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-slate-700">
                      {req.targetWarehouseName}
                    </td>
                    <td className="py-3 px-4">
                      <StatusText status={req.priority} />
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      <div className="font-semibold text-slate-900">
                        {req.totalLines} SKU · {req.totalRequestedQty} unit
                      </div>
                      {req.totalApprovedQty > 0 && (
                        <div className="text-[11px] text-emerald-700">
                          Disetujui: {req.totalApprovedQty} unit
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <StatusText status={req.status} />
                      {['SUBMITTED', 'UNDER_REVIEW'].includes(req.status) && (
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          Tahap {req.currentStepIndex + 1}/{req.approvalChainRoles.length} ·{' '}
                          {ROLE_LABELS[req.currentApproverRole as RoleId] || req.currentApproverRole}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setActionError(null);
                          setSelectedReq(req);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-[#0F4C81] hover:bg-sky-50 rounded-md cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Lacak</span>
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create Request Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Buat Pengajuan Barang Cabang"
        subtitle="Pengajuan otomatis mengikuti matriks persetujuan bertingkat yang dikonfigurasi"
        maxWidth="max-w-2xl"
      >
        <div className="space-y-4 text-xs">
          {formError && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-700">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Cabang Pemohon</label>
              <select
                value={branchId}
                disabled={!isAdmin}
                onChange={(e) => {
                  const nextBr = e.target.value;
                  setBranchId(nextBr);
                  const matched = departments.find((d) => d.branchId === nextBr);
                  if (matched) setDeptId(matched.id);
                }}
                className="w-full h-9 px-3 border border-slate-200 rounded-lg bg-white disabled:bg-slate-50 focus:outline-none focus:border-[#0F4C81]"
              >
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.code} — {b.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">Departemen</label>
              <select
                value={deptId}
                onChange={(e) => setDeptId(e.target.value)}
                className="w-full h-9 px-3 border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-[#0F4C81]"
              >
                {availableDeptsForBranch.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.code} — {d.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Gudang Pemasok Tujuan</label>
              <select
                value={targetWhId}
                onChange={(e) => setTargetWhId(e.target.value)}
                className="w-full h-9 px-3 border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-[#0F4C81]"
              >
                {warehouses.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.code} — {w.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">Prioritas Kebutuhan</label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as RequestPriority)}
                className="w-full h-9 px-3 border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-[#0F4C81]"
              >
                <option value="LOW">LOW (Terjadwal)</option>
                <option value="NORMAL">NORMAL (Operasional Rutin)</option>
                <option value="HIGH">HIGH (Stok Menipis)</option>
                <option value="URGENT">URGENT (Stok Kritis / Gangguan)</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block font-medium text-slate-700 mb-1">Alasan Pengajuan</label>
            <input
              required
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Contoh: Pemenuhan stok kritis switch untuk instalasi node jaringan cabang"
              className="w-full h-9 px-3 border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
            />
          </div>

          {/* Line Items Builder */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="font-semibold text-slate-800">Daftar Barang Diminta</label>
              <button
                type="button"
                onClick={addDraftLine}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-[#0F4C81] border border-slate-200 hover:bg-sky-50 rounded-md cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                <span>Tambah Baris SKU</span>
              </button>
            </div>

            <div className="border border-slate-200 rounded-lg divide-y divide-slate-100">
              {draftLines.map((row) => (
                <div key={row.key} className="p-2.5 grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                  <div className="sm:col-span-6">
                    <select
                      value={row.itemId}
                      onChange={(e) =>
                        setDraftLines((prev) =>
                          prev.map((l) => (l.key === row.key ? { ...l, itemId: e.target.value } : l))
                        )
                      }
                      className="w-full h-8 px-2 border border-slate-200 rounded-md bg-white text-xs"
                    >
                      {items.map((i) => (
                        <option key={i.id} value={i.id}>
                          {i.sku} — {i.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <input
                      type="number"
                      min={1}
                      value={row.qty}
                      onChange={(e) =>
                        setDraftLines((prev) =>
                          prev.map((l) => (l.key === row.key ? { ...l, qty: e.target.value } : l))
                        )
                      }
                      className="w-full h-8 px-2 text-right font-mono border border-slate-200 rounded-md text-xs"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <input
                      type="text"
                      value={row.notes}
                      onChange={(e) =>
                        setDraftLines((prev) =>
                          prev.map((l) => (l.key === row.key ? { ...l, notes: e.target.value } : l))
                        )
                      }
                      placeholder="Catatan item..."
                      className="w-full h-8 px-2 border border-slate-200 rounded-md text-xs"
                    />
                  </div>
                  <div className="sm:col-span-1 flex justify-end">
                    <button
                      type="button"
                      disabled={draftLines.length <= 1}
                      onClick={() => removeDraftLine(row.key)}
                      className="p-1.5 text-slate-400 hover:text-red-600 disabled:opacity-30 cursor-pointer"
                      title="Hapus baris"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div>
            <label className="block font-medium text-slate-700 mb-1">Catatan Tambahan (Opsional)</label>
            <input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Contoh: Mohon diprioritaskan pengiriman minggu ini"
              className="w-full h-9 px-3 border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
            />
          </div>

          <div className="pt-2 flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => handleSubmitCreate(false)}
              className="px-4 py-2 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg disabled:opacity-50 cursor-pointer"
            >
              Simpan Draf
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => handleSubmitCreate(true)}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#0F4C81] hover:bg-[#0B3A63] rounded-lg disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Mengirim...' : 'Ajukan ke Approval Center'}
            </button>
          </div>
        </div>
      </Modal>

      {/* Revise / Edit Draft Modal */}
      <Modal
        open={reviseOpen}
        onClose={() => setReviseOpen(false)}
        title={`Revisi Pengajuan ${liveSelectedReq?.requestNo || ''}`}
        subtitle="Perbarui rincian permintaan atau kuantitas lalu ajukan ulang"
        maxWidth="max-w-2xl"
      >
        <div className="space-y-4 text-xs">
          {formError && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-700">
              {formError}
            </div>
          )}

          {liveSelectedReq?.lastDecisionNotes && (
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-amber-800">
              <div className="font-semibold">Catatan Approver:</div>
              <div className="mt-0.5">{liveSelectedReq.lastDecisionNotes}</div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Departemen</label>
              <select
                value={reviseDeptId}
                onChange={(e) => setReviseDeptId(e.target.value)}
                className="w-full h-9 px-3 border border-slate-200 rounded-lg bg-white"
              >
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Gudang Pemasok</label>
              <select
                value={reviseWhId}
                onChange={(e) => setReviseWhId(e.target.value)}
                className="w-full h-9 px-3 border border-slate-200 rounded-lg bg-white"
              >
                {warehouses.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Prioritas</label>
              <select
                value={revisePriority}
                onChange={(e) => setRevisePriority(e.target.value as RequestPriority)}
                className="w-full h-9 px-3 border border-slate-200 rounded-lg bg-white"
              >
                <option value="LOW">LOW</option>
                <option value="NORMAL">NORMAL</option>
                <option value="HIGH">HIGH</option>
                <option value="URGENT">URGENT</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block font-medium text-slate-700 mb-1">Alasan Pengajuan</label>
            <input
              value={reviseReason}
              onChange={(e) => setReviseReason(e.target.value)}
              className="w-full h-9 px-3 border border-slate-200 rounded-lg"
            />
          </div>

          <div className="border border-slate-200 rounded-lg divide-y divide-slate-100">
            {detailItems.map((line) => (
              <div key={line.id} className="p-2.5 grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                <div className="sm:col-span-6">
                  <div className="font-medium text-slate-900">{line.itemName}</div>
                  <div className="font-mono text-[11px] text-[#0F4C81]">{line.sku}</div>
                </div>
                <div className="sm:col-span-2">
                  <input
                    type="number"
                    min={1}
                    value={reviseLineQty[line.id] ?? String(line.requestedQty)}
                    onChange={(e) =>
                      setReviseLineQty((p) => ({ ...p, [line.id]: e.target.value }))
                    }
                    className="w-full h-8 px-2 text-right font-mono border border-slate-200 rounded-md"
                  />
                </div>
                <div className="sm:col-span-4">
                  <input
                    type="text"
                    value={reviseLineNotes[line.id] ?? ''}
                    onChange={(e) =>
                      setReviseLineNotes((p) => ({ ...p, [line.id]: e.target.value }))
                    }
                    placeholder="Catatan item..."
                    className="w-full h-8 px-2 border border-slate-200 rounded-md"
                  />
                </div>
              </div>
            ))}
          </div>

          <div>
            <label className="block font-medium text-slate-700 mb-1">Catatan Tambahan</label>
            <input
              value={reviseNotes}
              onChange={(e) => setReviseNotes(e.target.value)}
              className="w-full h-9 px-3 border border-slate-200 rounded-lg"
            />
          </div>

          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setReviseOpen(false)}
              className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => handleSaveRevision(true)}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#0F4C81] hover:bg-[#0B3A63] rounded-lg disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Menyimpan...' : 'Simpan & Ajukan Ulang'}
            </button>
          </div>
        </div>
      </Modal>

      {/* Request Tracking Detail Drawer */}
      <DetailDrawer
        open={Boolean(liveSelectedReq)}
        onClose={() => setSelectedReq(null)}
        title={liveSelectedReq?.requestNo || ''}
        subtitle={
          liveSelectedReq
            ? `${liveSelectedReq.branchName} · ${liveSelectedReq.departmentName}`
            : undefined
        }
      >
        {liveSelectedReq && (
          <div className="space-y-5 text-xs">
            {actionError && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-700">
                {actionError}
              </div>
            )}

            <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <StatusText status={liveSelectedReq.status} />
              <StatusText status={liveSelectedReq.priority} />
            </div>

            <div className="space-y-1.5">
              <div className="text-slate-500">
                Pemohon: <strong className="text-slate-900">{liveSelectedReq.requesterName}</strong> ({liveSelectedReq.requesterEmail})
              </div>
              <div className="text-slate-500">
                Gudang Pemasok: <strong className="text-slate-900">{liveSelectedReq.targetWarehouseName}</strong>
              </div>
              <div className="text-slate-700 pt-1">
                <span className="text-slate-500">Alasan: </span>
                {liveSelectedReq.reason}
              </div>
              {liveSelectedReq.notes && (
                <div className="text-slate-600">
                  <span className="text-slate-500">Catatan: </span>
                  {liveSelectedReq.notes}
                </div>
              )}
              {liveSelectedReq.lastDecisionNotes && (
                <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-700 mt-2">
                  <span className="font-semibold">Keputusan Terakhir: </span>
                  {liveSelectedReq.lastDecisionNotes}
                </div>
              )}
            </div>

            {/* Multi-Tier Approval Progress */}
            <div>
              <h4 className="font-semibold text-slate-900 mb-2">Alur Persetujuan Bertingkat</h4>
              <div className="space-y-1.5">
                {liveSelectedReq.approvalChainRoles.map((roleId, idx) => {
                  const isDone =
                    [
                      'APPROVED',
                      'PARTIALLY_APPROVED',
                      'PROCESSING',
                      'READY_TO_SHIP',
                      'SHIPPED',
                      'COMPLETED',
                    ].includes(liveSelectedReq.status) ||
                    (['SUBMITTED', 'UNDER_REVIEW'].includes(liveSelectedReq.status) &&
                      idx < liveSelectedReq.currentStepIndex);
                  const isCurrent =
                    ['SUBMITTED', 'UNDER_REVIEW'].includes(liveSelectedReq.status) &&
                    idx === liveSelectedReq.currentStepIndex;
                  return (
                    <div
                      key={`${roleId}_${idx}`}
                      className={`px-3 py-2 rounded-lg border flex items-center justify-between ${
                        isCurrent
                          ? 'border-[#0F4C81] bg-sky-50/70 text-[#0F4C81] font-semibold'
                          : isDone
                          ? 'border-emerald-200 bg-emerald-50/50 text-emerald-800'
                          : 'border-slate-200 bg-white text-slate-500'
                      }`}
                    >
                      <span>
                        {idx + 1}. {ROLE_LABELS[roleId as RoleId] || roleId}
                      </span>
                      <span className="font-mono text-[11px]">
                        {isDone ? 'Selesai' : isCurrent ? 'Aktif' : 'Menunggu'}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Requested Lines */}
            <div>
              <h4 className="font-semibold text-slate-900 mb-2">Rincian Barang ({detailItems.length})</h4>
              <div className="border border-slate-200 rounded-lg divide-y divide-slate-100">
                {detailItems.map((line) => (
                  <div key={line.id} className="p-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-medium text-slate-900 truncate">{line.itemName}</div>
                      <div className="font-mono text-[11px] text-[#0F4C81]">{line.sku}</div>
                    </div>
                    <div className="text-right font-mono tabular-nums shrink-0">
                      <div className="font-semibold text-slate-900">
                        {line.requestedQty} {line.unit}
                      </div>
                      {line.approvedQty > 0 && (
                        <div className="text-[11px] text-emerald-700">
                          Disetujui: {line.approvedQty}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Approval History */}
            <div>
              <h4 className="font-semibold text-slate-900 mb-2">Riwayat Keputusan</h4>
              {detailApprovals.length === 0 ? (
                <div className="text-slate-400">Belum ada riwayat keputusan (masih draf).</div>
              ) : (
                <div className="space-y-2">
                  {detailApprovals.map((apr) => (
                    <div key={apr.id} className="p-2.5 border border-slate-200 rounded-lg space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-900">{apr.stepLabel}</span>
                        <StatusText status={apr.decision} />
                      </div>
                      <div className="text-slate-600">{apr.notes}</div>
                      <div className="text-[11px] text-slate-400 font-mono">
                        {apr.actorName} · {formatTimestamp(apr.decidedAt)}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Requester / Admin Actions */}
            {(liveSelectedReq.requesterUid === profile.uid || isAdmin) && (
              <div className="pt-3 border-t border-slate-200 flex flex-wrap gap-2">
                {['DRAFT', 'REVISION_REQUIRED'].includes(liveSelectedReq.status) && (
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() => openReviseModal(liveSelectedReq)}
                    className="flex-1 min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#0F4C81] hover:bg-[#0B3A63] rounded-lg cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>
                      {liveSelectedReq.status === 'DRAFT'
                        ? 'Edit & Ajukan'
                        : 'Revisi & Ajukan Ulang'}
                    </span>
                  </button>
                )}

                {['DRAFT', 'REVISION_REQUIRED', 'SUBMITTED', 'UNDER_REVIEW'].includes(
                  liveSelectedReq.status
                ) && (
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() => handleCancelRequest(liveSelectedReq)}
                    className="min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-red-700 border border-red-200 hover:bg-red-50 rounded-lg cursor-pointer"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    <span>Batalkan</span>
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </DetailDrawer>
    </div>
  );
};
