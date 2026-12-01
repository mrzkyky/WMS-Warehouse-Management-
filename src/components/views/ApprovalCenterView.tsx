import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Plus,
  RotateCcw,
  Save,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  XCircle,
} from 'lucide-react';
import {
  ApprovalRecord,
  ApprovalWorkflow,
  ApprovalWorkflowStep,
  RoleId,
  StockRequest,
  StockRequestItem,
  UserProfile,
} from '../../types/wms';
import {
  DEFAULT_APPROVAL_STEPS,
  processApprovalDecision,
  saveApprovalWorkflow,
  subscribeRequestApprovals,
  subscribeRequestItems,
} from '../../services/wmsService';
import { ROLE_LABELS } from '../../lib/architectureSpec';
import { StatusText } from '../StatusText';
import { formatTimestamp } from './NationalDashboard';

interface ApprovalCenterViewProps {
  profile: UserProfile;
  isAdmin: boolean;
  requests: StockRequest[];
  workflow: ApprovalWorkflow | null;
  workflowSteps: ApprovalWorkflowStep[];
}

const APPROVER_ROLE_OPTIONS: RoleId[] = [
  'spv',
  'manager',
  'branch_supervisor',
  'branch_manager',
  'regional_manager',
  'warehouse_manager',
  'national_admin',
  'super_admin',
];

export const ApprovalCenterView: React.FC<ApprovalCenterViewProps> = ({
  profile,
  isAdmin,
  requests,
  workflow,
  workflowSteps,
}) => {
  const [activeTab, setActiveTab] = useState<'queue' | 'config'>('queue');
  const [queueFilter, setQueueFilter] = useState<'MY_TASKS' | 'ALL_PENDING' | 'DECIDED'>('MY_TASKS');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const [lines, setLines] = useState<StockRequestItem[]>([]);
  const [approvals, setApprovals] = useState<ApprovalRecord[]>([]);
  const [approvedInputs, setApprovedInputs] = useState<Record<string, string>>({});
  const [decisionNotes, setDecisionNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Workflow Config state
  const [wfName, setWfName] = useState(workflow?.name || 'Alur Persetujuan Nasional Standar');
  const [wfSteps, setWfSteps] = useState<ApprovalWorkflowStep[]>(
    workflowSteps.length > 0 ? workflowSteps : DEFAULT_APPROVAL_STEPS
  );
  const [savingWf, setSavingWf] = useState(false);
  const [wfFeedback, setWfFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (workflow) {
      setWfName(workflow.name);
      if (workflow.steps.length > 0) setWfSteps(workflow.steps);
    }
  }, [workflow]);

  const canActOnRequest = (req: StockRequest) => {
    if (!['SUBMITTED', 'UNDER_REVIEW'].includes(req.status)) return false;
    if (isAdmin || req.currentApproverRole === profile.roleId) return true;
    if (
      profile.roleId === 'spv' &&
      ['spv', 'branch_supervisor'].includes(req.currentApproverRole)
    ) {
      return true;
    }
    if (
      profile.roleId === 'manager' &&
      ['manager', 'branch_manager', 'regional_manager', 'warehouse_manager'].includes(
        req.currentApproverRole
      )
    ) {
      return true;
    }
    return false;
  };

  const filteredRequests = useMemo(() => {
    return requests.filter((req) => {
      if (req.status === 'DRAFT') return false;
      if (queueFilter === 'MY_TASKS') {
        return canActOnRequest(req);
      }
      if (queueFilter === 'ALL_PENDING') {
        return ['SUBMITTED', 'UNDER_REVIEW'].includes(req.status);
      }
      return ['APPROVED', 'PARTIALLY_APPROVED', 'REVISION_REQUIRED', 'REJECTED', 'CANCELLED'].includes(
        req.status
      );
    });
  }, [requests, queueFilter, isAdmin, profile.roleId]);

  useEffect(() => {
    if (
      (!selectedId || !filteredRequests.some((r) => r.id === selectedId)) &&
      filteredRequests.length > 0
    ) {
      setSelectedId(filteredRequests[0].id);
    }
  }, [filteredRequests, selectedId]);

  const selectedRequest = useMemo(
    () => filteredRequests.find((r) => r.id === selectedId) || null,
    [filteredRequests, selectedId]
  );

  useEffect(() => {
    if (!selectedRequest) {
      setLines([]);
      setApprovals([]);
      return;
    }
    const unsubItems = subscribeRequestItems(selectedRequest.id, (rows) => {
      setLines(rows);
      const nextInputs: Record<string, string> = {};
      rows.forEach((l) => {
        nextInputs[l.id] = String(l.approvedQty > 0 ? l.approvedQty : l.requestedQty);
      });
      setApprovedInputs(nextInputs);
    });
    const unsubApr = subscribeRequestApprovals(selectedRequest.id, setApprovals);
    setDecisionNotes('');
    setErrorMsg(null);
    return () => {
      unsubItems();
      unsubApr();
    };
  }, [selectedRequest?.id]);

  const hasPartialEdit = useMemo(() => {
    return lines.some((l) => {
      const val = Number(approvedInputs[l.id] ?? l.requestedQty);
      return Number.isFinite(val) && val < l.requestedQty;
    });
  }, [lines, approvedInputs]);

  const handleDecision = async (
    decision: 'APPROVE' | 'PARTIAL_APPROVE' | 'REVISION_REQUIRED' | 'REJECT'
  ) => {
    if (!selectedRequest) return;
    const qtyMap: Record<string, number> = {};
    lines.forEach((l) => {
      qtyMap[l.id] =
        decision === 'APPROVE' && !hasPartialEdit
          ? l.approvedQty > 0
            ? l.approvedQty
            : l.requestedQty
          : Number(approvedInputs[l.id] ?? l.requestedQty);
    });

    setSubmitting(true);
    setErrorMsg(null);
    try {
      await processApprovalDecision({
        request: selectedRequest,
        lines,
        decision,
        approvedQtyByLine: qtyMap,
        notes: decisionNotes,
        workflowSteps,
        actor: profile,
      });
      setDecisionNotes('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memproses keputusan approval.');
    } finally {
      setSubmitting(false);
    }
  };

  const moveStep = (index: number, dir: -1 | 1) => {
    const nextIdx = index + dir;
    if (nextIdx < 0 || nextIdx >= wfSteps.length) return;
    const copy = [...wfSteps];
    const [moved] = copy.splice(index, 1);
    copy.splice(nextIdx, 0, moved);
    setWfSteps(copy.map((s, i) => ({ ...s, stepOrder: i + 1 })));
  };

  const handleSaveWorkflow = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingWf(true);
    setWfFeedback(null);
    setErrorMsg(null);
    try {
      await saveApprovalWorkflow({
        name: wfName,
        steps: wfSteps,
        actor: profile,
      });
      setWfFeedback('Konfigurasi alur persetujuan bertingkat berhasil disimpan.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan konfigurasi alur.');
    } finally {
      setSavingWf(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Top Workspace Tabs */}
      <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => setActiveTab('queue')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'queue'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5 text-[#0F4C81]" />
            <span>Antrean Persetujuan</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('config')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'config'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-[#0F4C81]" />
            <span>Konfigurasi Alur ({workflowSteps.length} Level)</span>
          </button>
        </div>

        {activeTab === 'queue' && (
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setQueueFilter('MY_TASKS')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
                queueFilter === 'MY_TASKS'
                  ? 'bg-white text-[#0F4C81] shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Tugas Saya ({requests.filter(canActOnRequest).length})
            </button>
            <button
              type="button"
              onClick={() => setQueueFilter('ALL_PENDING')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
                queueFilter === 'ALL_PENDING'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Semua Berjalan
            </button>
            <button
              type="button"
              onClick={() => setQueueFilter('DECIDED')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
                queueFilter === 'DECIDED'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Riwayat Selesai
            </button>
          </div>
        )}
      </div>

      {errorMsg && (
        <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700 flex items-center justify-between gap-3">
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="font-semibold underline shrink-0 cursor-pointer"
          >
            Tutup
          </button>
        </div>
      )}

      {activeTab === 'queue' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Request Queue List */}
          <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-700">
              Daftar Pengajuan ({filteredRequests.length})
            </div>
            {filteredRequests.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                Tidak ada pengajuan pada kategori ini.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 max-h-[600px] overflow-y-auto">
                {filteredRequests.map((req) => {
                  const active = req.id === selectedRequest?.id;
                  return (
                    <button
                      key={req.id}
                      type="button"
                      onClick={() => setSelectedId(req.id)}
                      className={`w-full text-left px-4 py-3 transition-colors cursor-pointer ${
                        active ? 'bg-sky-50/80' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-semibold text-[#0F4C81]">
                          {req.requestNo}
                        </span>
                        <StatusText status={req.status} />
                      </div>
                      <div className="mt-1 text-xs font-medium text-slate-900">
                        {req.branchName}
                      </div>
                      <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500">
                        <span>{req.requesterName}</span>
                        <span className="font-mono tabular-nums">
                          {req.totalLines} SKU · {req.totalRequestedQty} unit
                        </span>
                      </div>
                      {['SUBMITTED', 'UNDER_REVIEW'].includes(req.status) && (
                        <div className="mt-1 text-[11px] text-[#0F4C81]">
                          Tahap {req.currentStepIndex + 1}/{req.approvalChainRoles.length}:{' '}
                          {ROLE_LABELS[req.currentApproverRole as RoleId] || req.currentApproverRole}
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Review & Decision Workspace */}
          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
            {!selectedRequest ? (
              <div className="p-10 text-center text-xs text-slate-500">
                Pilih salah satu pengajuan di sebelah kiri untuk meninjau rincian barang dan memberikan keputusan persetujuan.
              </div>
            ) : (
              <div className="p-5 space-y-5 text-xs">
                {/* Header */}
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-4 border-b border-slate-200">
                  <div>
                    <div className="flex items-center gap-3">
                      <span className="font-mono text-base font-bold text-[#0F4C81]">
                        {selectedRequest.requestNo}
                      </span>
                      <StatusText status={selectedRequest.status} />
                      <StatusText status={selectedRequest.priority} />
                    </div>
                    <div className="mt-1 text-slate-600">
                      {selectedRequest.branchName} · {selectedRequest.departmentName} · Pemohon:{' '}
                      <strong className="text-slate-900">{selectedRequest.requesterName}</strong>
                    </div>
                    <div className="mt-1 text-slate-700">
                      <span className="text-slate-500">Alasan: </span>
                      {selectedRequest.reason}
                    </div>
                  </div>
                  <div className="text-left sm:text-right font-mono text-[11px] text-slate-400 shrink-0">
                    <div>{formatTimestamp(selectedRequest.createdAt)}</div>
                    <div className="text-slate-600 mt-0.5">{selectedRequest.targetWarehouseName}</div>
                  </div>
                </div>

                {/* Tier Progress */}
                <div>
                  <div className="font-semibold text-slate-800 mb-2">Tingkatan Persetujuan</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                    {selectedRequest.approvalChainRoles.map((roleId, idx) => {
                      const isDone =
                        ['APPROVED', 'PARTIALLY_APPROVED'].includes(selectedRequest.status) ||
                        (['SUBMITTED', 'UNDER_REVIEW'].includes(selectedRequest.status) &&
                          idx < selectedRequest.currentStepIndex);
                      const isCurrent =
                        ['SUBMITTED', 'UNDER_REVIEW'].includes(selectedRequest.status) &&
                        idx === selectedRequest.currentStepIndex;
                      return (
                        <div
                          key={`${roleId}_${idx}`}
                          className={`p-2.5 rounded-lg border ${
                            isCurrent
                              ? 'border-[#0F4C81] bg-sky-50/70'
                              : isDone
                              ? 'border-emerald-200 bg-emerald-50/50'
                              : 'border-slate-200 bg-slate-50/40'
                          }`}
                        >
                          <div className="text-[11px] font-mono text-slate-500">
                            Level {idx + 1} · {isDone ? 'Disetujui' : isCurrent ? 'Menunggu' : 'Antrean'}
                          </div>
                          <div className="font-semibold text-slate-900 mt-0.5 truncate">
                            {ROLE_LABELS[roleId as RoleId] || roleId}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Requested Items & Editable Approved Quantities */}
                <div>
                  <div className="font-semibold text-slate-800 mb-2">
                    Item Pengajuan &amp; Alokasi Kuantitas Disetujui
                  </div>
                  <div className="border border-slate-200 rounded-lg overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                          <th className="py-2 px-3">SKU &amp; Barang</th>
                          <th className="py-2 px-3 text-right">Diminta</th>
                          <th className="py-2 px-3 text-right">Disetujui</th>
                          <th className="py-2 px-3">Catatan Item</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {lines.map((line) => {
                          const canEditQty = canActOnRequest(selectedRequest);
                          return (
                            <tr key={line.id}>
                              <td className="py-2.5 px-3">
                                <div className="font-medium text-slate-900">{line.itemName}</div>
                                <div className="font-mono text-[11px] text-[#0F4C81]">{line.sku}</div>
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                                {line.requestedQty} {line.unit}
                              </td>
                              <td className="py-2.5 px-3 text-right">
                                {canEditQty ? (
                                  <input
                                    type="number"
                                    min={0}
                                    max={line.requestedQty}
                                    value={approvedInputs[line.id] ?? String(line.requestedQty)}
                                    onChange={(e) =>
                                      setApprovedInputs((prev) => ({
                                        ...prev,
                                        [line.id]: e.target.value,
                                      }))
                                    }
                                    className="w-20 h-8 px-2 text-right font-mono text-xs border border-slate-200 rounded-md focus:outline-none focus:border-[#0F4C81]"
                                  />
                                ) : (
                                  <span className="font-mono font-semibold tabular-nums text-emerald-700">
                                    {line.approvedQty} {line.unit}
                                  </span>
                                )}
                              </td>
                              <td className="py-2.5 px-3 text-slate-500">
                                {line.notes || '-'}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Decision Form */}
                {canActOnRequest(selectedRequest) && (
                  <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
                    <div className="font-semibold text-slate-900">
                      Keputusan Persetujuan — Level {selectedRequest.currentStepIndex + 1} (
                      {ROLE_LABELS[selectedRequest.currentApproverRole as RoleId] ||
                        selectedRequest.currentApproverRole}
                      )
                    </div>

                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        Catatan Persetujuan / Alasan Revisi / Penolakan
                      </label>
                      <input
                        value={decisionNotes}
                        onChange={(e) => setDecisionNotes(e.target.value)}
                        placeholder="Tuliskan catatan keputusan (wajib untuk Minta Revisi atau Tolak)..."
                        className="w-full h-9 px-3 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() =>
                          handleDecision(hasPartialEdit ? 'PARTIAL_APPROVE' : 'APPROVE')
                        }
                        className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-lg cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>
                          {submitting
                            ? 'Memproses...'
                            : hasPartialEdit
                            ? 'Setujui Sebagian (Partial Approval)'
                            : 'Setujui & Lanjutkan'}
                        </span>
                      </button>

                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => handleDecision('REVISION_REQUIRED')}
                        className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 hover:bg-amber-100 disabled:opacity-50 rounded-lg cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Minta Revisi</span>
                      </button>

                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => handleDecision('REJECT')}
                        className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 hover:bg-red-100 disabled:opacity-50 rounded-lg cursor-pointer"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>Tolak Pengajuan</span>
                      </button>
                    </div>
                  </div>
                )}

                {/* Approval History */}
                <div>
                  <div className="font-semibold text-slate-800 mb-2">
                    Riwayat Persetujuan &amp; Audit Waktu ({approvals.length})
                  </div>
                  <div className="space-y-2">
                    {approvals.map((apr) => (
                      <div
                        key={apr.id}
                        className="p-3 border border-slate-200 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-slate-900">{apr.stepLabel}</span>
                            <StatusText status={apr.decision} />
                          </div>
                          <div className="text-slate-600 mt-0.5">{apr.notes}</div>
                        </div>
                        <div className="text-left sm:text-right font-mono text-[11px] text-slate-400 shrink-0">
                          <div className="text-slate-600">{apr.actorName}</div>
                          <div>{formatTimestamp(apr.decidedAt)}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      ) : (
        /* Configurable Multi-Tier Approval Matrix */
        <form
          onSubmit={handleSaveWorkflow}
          className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 text-xs"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-200">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Konfigurasi Matriks Persetujuan Bertingkat
              </h3>
              <p className="text-xs text-slate-500">
                Tentukan urutan peran penyetuju sesuai struktur organisasi nasional untuk setiap pengajuan baru
              </p>
            </div>
            {isAdmin && wfSteps.length < 6 && (
              <button
                type="button"
                onClick={() =>
                  setWfSteps((prev) => [
                    ...prev,
                    {
                      stepOrder: prev.length + 1,
                      roleId: 'national_admin',
                      roleName: ROLE_LABELS.national_admin,
                      label: `Persetujuan Tahap ${prev.length + 1}`,
                    },
                  ])
                }
                className="min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#0F4C81] border border-slate-200 hover:bg-sky-50 rounded-lg shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Tambah Level</span>
              </button>
            )}
          </div>

          {wfFeedback && (
            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-emerald-800">
              {wfFeedback}
            </div>
          )}

          <div>
            <label className="block font-medium text-slate-700 mb-1">Nama Skema Alur Persetujuan</label>
            <input
              required
              disabled={!isAdmin}
              value={wfName}
              onChange={(e) => setWfName(e.target.value)}
              className="w-full max-w-md h-9 px-3 border border-slate-200 rounded-lg disabled:bg-slate-50"
            />
          </div>

          <div className="space-y-2">
            {wfSteps.map((step, idx) => (
              <div
                key={`${step.roleId}_${idx}`}
                className="p-3 border border-slate-200 rounded-lg grid grid-cols-1 sm:grid-cols-12 gap-3 items-center"
              >
                <div className="sm:col-span-2 font-mono font-semibold text-[#0F4C81]">
                  Level {idx + 1}
                </div>
                <div className="sm:col-span-4">
                  <select
                    disabled={!isAdmin}
                    value={step.roleId}
                    onChange={(e) => {
                      const nextRole = e.target.value as RoleId;
                      setWfSteps((prev) =>
                        prev.map((s, i) =>
                          i === idx
                            ? { ...s, roleId: nextRole, roleName: ROLE_LABELS[nextRole] }
                            : s
                        )
                      );
                    }}
                    className="w-full h-9 px-2.5 border border-slate-200 rounded-md bg-white disabled:bg-slate-50"
                  >
                    {APPROVER_ROLE_OPTIONS.map((r) => (
                      <option key={r} value={r}>
                        {ROLE_LABELS[r]}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-4">
                  <input
                    required
                    disabled={!isAdmin}
                    value={step.label}
                    onChange={(e) =>
                      setWfSteps((prev) =>
                        prev.map((s, i) => (i === idx ? { ...s, label: e.target.value } : s))
                      )
                    }
                    className="w-full h-9 px-2.5 border border-slate-200 rounded-md disabled:bg-slate-50"
                  />
                </div>
                <div className="sm:col-span-2 flex items-center justify-end gap-1">
                  {isAdmin && (
                    <>
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveStep(idx, -1)}
                        className="p-1.5 text-slate-500 hover:bg-slate-100 disabled:opacity-30 rounded cursor-pointer"
                        title="Naikkan urutan"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === wfSteps.length - 1}
                        onClick={() => moveStep(idx, 1)}
                        className="p-1.5 text-slate-500 hover:bg-slate-100 disabled:opacity-30 rounded cursor-pointer"
                        title="Turunkan urutan"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={wfSteps.length <= 1}
                        onClick={() =>
                          setWfSteps((prev) =>
                            prev
                              .filter((_, i) => i !== idx)
                              .map((s, i) => ({ ...s, stepOrder: i + 1 }))
                          )
                        }
                        className="p-1.5 text-slate-400 hover:text-red-600 disabled:opacity-30 rounded cursor-pointer"
                        title="Hapus level"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>

          {isAdmin && (
            <div className="pt-2 flex justify-end">
              <button
                type="submit"
                disabled={savingWf}
                className="min-h-[38px] inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F4C81] hover:bg-[#0B3A63] disabled:opacity-50 rounded-lg cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{savingWf ? 'Menyimpan...' : 'Simpan Konfigurasi Alur'}</span>
              </button>
            </div>
          )}
        </form>
      )}
    </div>
  );
};
