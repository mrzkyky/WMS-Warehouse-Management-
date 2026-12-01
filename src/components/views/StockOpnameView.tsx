import React, { useEffect, useMemo, useState } from 'react';
import { CheckCheck, ClipboardCheck, Plus, Save } from 'lucide-react';
import {
  InventoryBalance,
  StockOpname,
  StockOpnameItem,
  UserProfile,
  Warehouse,
} from '../../types/wms';
import {
  createStockOpnameSession,
  reconcileStockOpname,
  subscribeOpnameItems,
  updateOpnameLineCount,
} from '../../services/wmsService';
import { Modal } from '../Modal';
import { StatusText } from '../StatusText';
import { formatTimestamp } from './NationalDashboard';

interface StockOpnameViewProps {
  profile: UserProfile;
  isAdmin: boolean;
  canOperateStock: boolean;
  warehouses: Warehouse[];
  balances: InventoryBalance[];
  opnames: StockOpname[];
}

export const StockOpnameView: React.FC<StockOpnameViewProps> = ({
  profile,
  isAdmin,
  canOperateStock,
  warehouses,
  balances,
  opnames,
}) => {
  const scopedWarehouses = useMemo(
    () => warehouses.filter((w) => isAdmin || w.branchId === profile.branchId),
    [warehouses, isAdmin, profile.branchId]
  );

  const scopedOpnames = useMemo(
    () =>
      opnames.filter((o) => isAdmin || o.branchId === profile.branchId),
    [opnames, isAdmin, profile.branchId]
  );

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [lines, setLines] = useState<StockOpnameItem[]>([]);
  const [draftQty, setDraftQty] = useState<Record<string, string>>({});
  const [draftNotes, setDraftNotes] = useState<Record<string, string>>({});

  const [newModalOpen, setNewModalOpen] = useState(false);
  const [newWhId, setNewWhId] = useState('');
  const [newNotes, setNewNotes] = useState('');
  const [creating, setCreating] = useState(false);
  const [savingLineId, setSavingLineId] = useState<string | null>(null);
  const [reconciling, setReconciling] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (
      (!selectedId || !scopedOpnames.some((o) => o.id === selectedId)) &&
      scopedOpnames.length > 0
    ) {
      setSelectedId(scopedOpnames[0].id);
    }
  }, [scopedOpnames, selectedId]);

  const selectedOpname = useMemo(
    () => scopedOpnames.find((o) => o.id === selectedId) || null,
    [scopedOpnames, selectedId]
  );

  useEffect(() => {
    if (!selectedOpname) {
      setLines([]);
      return;
    }
    const unsub = subscribeOpnameItems(selectedOpname.id, (rows) => {
      const sorted = [...rows].sort((a, b) => a.sku.localeCompare(b.sku));
      setLines(sorted);
      setDraftQty((prev) => {
        const next: Record<string, string> = {};
        for (const r of sorted) {
          next[r.id] = prev[r.id] !== undefined ? prev[r.id] : String(r.physicalQty);
        }
        return next;
      });
      setDraftNotes((prev) => {
        const next: Record<string, string> = {};
        for (const r of sorted) {
          next[r.id] = prev[r.id] !== undefined ? prev[r.id] : r.notes || '';
        }
        return next;
      });
    });
    return () => unsub();
  }, [selectedOpname?.id]);

  const openCreateModal = () => {
    setNewWhId(scopedWarehouses[0]?.id || '');
    setNewNotes('');
    setErrorMsg(null);
    setNewModalOpen(true);
  };

  const handleCreateSession = async (e: React.FormEvent) => {
    e.preventDefault();
    const wh = warehouses.find((w) => w.id === newWhId);
    if (!wh) return;
    const whBals = balances.filter((b) => b.warehouseId === wh.id);

    setCreating(true);
    setErrorMsg(null);
    try {
      const newId = await createStockOpnameSession({
        warehouse: wh,
        warehouseBalances: whBals,
        notes: newNotes,
        actor: profile,
      });
      setDraftQty({});
      setDraftNotes({});
      setSelectedId(newId);
      setNewModalOpen(false);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal membuat sesi stock opname.'
      );
    } finally {
      setCreating(false);
    }
  };

  const handleSaveLine = async (line: StockOpnameItem) => {
    if (!selectedOpname) return;
    const val = Number(draftQty[line.id] ?? line.physicalQty);
    if (!Number.isFinite(val) || val < 0) {
      setErrorMsg('Hitung fisik harus angka >= 0.');
      return;
    }
    setSavingLineId(line.id);
    setErrorMsg(null);
    try {
      await updateOpnameLineCount({
        opname: selectedOpname,
        line,
        allLines: lines,
        physicalQty: val,
        notes: draftNotes[line.id] ?? line.notes ?? '',
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal menyimpan hasil hitung fisik.'
      );
    } finally {
      setSavingLineId(null);
    }
  };

  const handleReconcile = async () => {
    if (!selectedOpname) return;
    setReconciling(true);
    setErrorMsg(null);
    try {
      await reconcileStockOpname({
        opname: selectedOpname,
        lines,
        actor: profile,
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal melakukan rekonsiliasi opname.'
      );
    } finally {
      setReconciling(false);
    }
  };

  const hasUnsavedDrafts = useMemo(
    () =>
      lines.some((l) => {
        const q = Number(draftQty[l.id] ?? l.physicalQty);
        const n = draftNotes[l.id] ?? l.notes ?? '';
        return q !== l.physicalQty || n !== (l.notes || '');
      }),
    [lines, draftQty, draftNotes]
  );

  return (
    <div className="space-y-5">
      {/* Header Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs text-slate-600">
          <ClipboardCheck className="w-4 h-4 text-[#0F4C81]" />
          <span>
            Cycle count &amp; rekonsiliasi fisik ke ledger permanen ({scopedOpnames.length} sesi)
          </span>
        </div>

        {canOperateStock && (
          <button
            type="button"
            onClick={openCreateModal}
            disabled={scopedWarehouses.length === 0}
            className="min-h-[38px] inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-white bg-[#0F4C81] hover:bg-[#0B3A63] disabled:opacity-50 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Mulai Sesi Opname</span>
          </button>
        )}
      </div>

      {errorMsg && !newModalOpen && (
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

      {/* Split Layout: Sessions List + Active Sheet */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Session List */}
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-700">
            Daftar Sesi Opname
          </div>
          {scopedOpnames.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">
              Belum ada sesi stock opname. Klik &ldquo;Mulai Sesi Opname&rdquo; untuk memulai penghitungan gudang.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 max-h-[540px] overflow-y-auto">
              {scopedOpnames.map((opn) => {
                const active = opn.id === selectedOpname?.id;
                return (
                  <button
                    key={opn.id}
                    type="button"
                    onClick={() => {
                      setDraftQty({});
                      setDraftNotes({});
                      setErrorMsg(null);
                      setSelectedId(opn.id);
                    }}
                    className={`w-full text-left px-4 py-3 transition-colors cursor-pointer ${
                      active
                        ? 'bg-sky-50/70 border-l-2 border-l-[#0F4C81]'
                        : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-semibold text-[#0F4C81]">
                        {opn.opnameNo}
                      </span>
                      <StatusText status={opn.status} />
                    </div>
                    <div className="mt-1 text-xs font-medium text-slate-900">
                      {opn.warehouseName}
                    </div>
                    <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500 font-mono tabular-nums">
                      <span>{opn.totalItemsCounted} SKU</span>
                      <span>Selisih: {opn.totalVarianceUnits} unit</span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Active Session Detail */}
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
          {!selectedOpname ? (
            <div className="p-10 text-center text-xs text-slate-500">
              Pilih salah satu sesi stock opname di sebelah kiri untuk melihat atau memasukkan hasil hitung fisik.
            </div>
          ) : (
            <>
              <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2.5">
                    <span className="font-mono text-sm font-bold text-[#0F4C81]">
                      {selectedOpname.opnameNo}
                    </span>
                    <StatusText status={selectedOpname.status} />
                  </div>
                  <div className="mt-0.5 text-xs text-slate-600">
                    {selectedOpname.warehouseName} · Dibuat{' '}
                    {formatTimestamp(selectedOpname.createdAt)} oleh{' '}
                    {selectedOpname.createdByEmail}
                  </div>
                  {selectedOpname.reconciledByEmail && (
                    <div className="mt-0.5 text-[11px] text-emerald-700">
                      Direkonsiliasi oleh {selectedOpname.reconciledByEmail}
                    </div>
                  )}
                </div>

                {canOperateStock && selectedOpname.status !== 'RECONCILED' && (
                  <button
                    type="button"
                    disabled={reconciling || hasUnsavedDrafts || lines.length === 0}
                    onClick={handleReconcile}
                    title={
                      hasUnsavedDrafts
                        ? 'Simpan semua baris yang diubah sebelum rekonsiliasi'
                        : 'Posting selisih ke ledger inventaris'
                    }
                    className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <CheckCheck className="w-3.5 h-3.5" />
                    <span>
                      {reconciling
                        ? 'Merekonsiliasi...'
                        : 'Rekonsiliasi & Posting Ledger'}
                    </span>
                  </button>
                )}
              </div>

              {hasUnsavedDrafts && selectedOpname.status !== 'RECONCILED' && (
                <div className="px-5 py-2 bg-amber-50 border-b border-amber-200 text-[11px] text-amber-800">
                  Ada perubahan angka hitung fisik yang belum disimpan per baris. Klik Simpan pada baris terkait sebelum rekonsiliasi.
                </div>
              )}

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                      <th className="py-2.5 px-4">SKU &amp; Nama Barang</th>
                      <th className="py-2.5 px-4 text-right">Sistem</th>
                      <th className="py-2.5 px-4 text-right">Hitung Fisik</th>
                      <th className="py-2.5 px-4 text-right">Selisih</th>
                      <th className="py-2.5 px-4">Catatan</th>
                      <th className="py-2.5 px-4 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {lines.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-8 text-center text-slate-500">
                          Memuat daftar SKU sesi opname...
                        </td>
                      </tr>
                    ) : (
                      lines.map((line) => {
                        const locked =
                          !canOperateStock ||
                          selectedOpname.status === 'RECONCILED';
                        const rawVal = draftQty[line.id] ?? String(line.physicalQty);
                        const parsedVal = Number(rawVal);
                        const liveVariance = Number.isFinite(parsedVal)
                          ? parsedVal - line.systemQty
                          : line.varianceQty;
                        const isDirty =
                          parsedVal !== line.physicalQty ||
                          (draftNotes[line.id] ?? '') !== (line.notes || '');
                        const varianceColor =
                          liveVariance > 0
                            ? 'text-emerald-700'
                            : liveVariance < 0
                            ? 'text-red-700'
                            : 'text-slate-500';

                        return (
                          <tr key={line.id} className="hover:bg-slate-50/70">
                            <td className="py-2.5 px-4">
                              <div className="font-medium text-slate-900">
                                {line.itemName}
                              </div>
                              <div className="font-mono text-[11px] text-[#0F4C81]">
                                {line.sku}
                              </div>
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                              {line.systemQty}
                            </td>
                            <td className="py-2.5 px-4 text-right">
                              {locked ? (
                                <span className="font-mono font-semibold tabular-nums text-slate-900">
                                  {line.physicalQty}
                                </span>
                              ) : (
                                <input
                                  type="number"
                                  min={0}
                                  value={rawVal}
                                  onChange={(e) =>
                                    setDraftQty((prev) => ({
                                      ...prev,
                                      [line.id]: e.target.value,
                                    }))
                                  }
                                  className="w-20 h-8 px-2 text-right font-mono text-xs border border-slate-200 rounded-md focus:outline-none focus:border-[#0F4C81]"
                                />
                              )}
                            </td>
                            <td
                              className={`py-2.5 px-4 text-right font-mono font-semibold tabular-nums ${varianceColor}`}
                            >
                              {liveVariance > 0
                                ? `+${liveVariance}`
                                : liveVariance}
                            </td>
                            <td className="py-2.5 px-4">
                              {locked ? (
                                <span className="text-slate-500">
                                  {line.notes || '-'}
                                </span>
                              ) : (
                                <input
                                  type="text"
                                  value={draftNotes[line.id] ?? ''}
                                  onChange={(e) =>
                                    setDraftNotes((prev) => ({
                                      ...prev,
                                      [line.id]: e.target.value,
                                    }))
                                  }
                                  placeholder="Catatan selisih..."
                                  className="w-full min-w-[120px] h-8 px-2 text-xs border border-slate-200 rounded-md focus:outline-none focus:border-[#0F4C81]"
                                />
                              )}
                            </td>
                            <td className="py-2.5 px-4 text-right whitespace-nowrap">
                              {!locked && (
                                <button
                                  type="button"
                                  disabled={!isDirty || savingLineId === line.id}
                                  onClick={() => handleSaveLine(line)}
                                  className="min-h-[30px] inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-[#0F4C81] border border-slate-200 hover:bg-sky-50 disabled:opacity-40 rounded-md cursor-pointer"
                                >
                                  <Save className="w-3 h-3" />
                                  <span>
                                    {savingLineId === line.id
                                      ? 'Simpan...'
                                      : 'Simpan'}
                                  </span>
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
            </>
          )}
        </div>
      </div>

      {/* Create Session Modal */}
      <Modal
        open={newModalOpen}
        onClose={() => setNewModalOpen(false)}
        title="Mulai Sesi Stock Opname Gudang"
        subtitle="Sistem akan menyalin seluruh SKU dan saldo sistem gudang terpilih sebagai lembar hitung"
      >
        <form onSubmit={handleCreateSession} className="space-y-4 text-xs">
          {errorMsg && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-700">
              {errorMsg}
            </div>
          )}

          <div>
            <label className="block font-medium text-slate-700 mb-1">
              Gudang Target Opname
            </label>
            <select
              required
              value={newWhId}
              onChange={(e) => setNewWhId(e.target.value)}
              className="w-full h-9 px-3 border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-[#0F4C81]"
            >
              {scopedWarehouses.map((w) => {
                const skuCount = balances.filter(
                  (b) => b.warehouseId === w.id
                ).length;
                return (
                  <option key={w.id} value={w.id}>
                    {w.code} — {w.name} ({skuCount} SKU)
                  </option>
                );
              })}
            </select>
          </div>

          <div>
            <label className="block font-medium text-slate-700 mb-1">
              Catatan Sesi (Opsional)
            </label>
            <input
              value={newNotes}
              onChange={(e) => setNewNotes(e.target.value)}
              placeholder="Contoh: Cycle count bulanan zona rak A & B"
              className="w-full h-9 px-3 border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
            />
          </div>

          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setNewModalOpen(false)}
              className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={creating}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#0F4C81] hover:bg-[#0B3A63] rounded-lg disabled:opacity-50 cursor-pointer"
            >
              {creating ? 'Membuka Sesi...' : 'Buat Lembar Opname'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
