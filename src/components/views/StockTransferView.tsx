import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight, CheckCircle2, Plus, Search, Truck, XCircle } from 'lucide-react';
import {
  InventoryBalance,
  ItemMaster,
  StockTransfer,
  UserProfile,
  Warehouse,
} from '../../types/wms';
import {
  cancelStockTransfer,
  completeStockTransfer,
  createStockTransfer,
  dispatchStockTransfer,
} from '../../services/wmsService';
import { Modal } from '../Modal';
import { StatusText } from '../StatusText';
import { formatTimestamp } from './NationalDashboard';

export interface TransferDraft {
  fromWhId: string;
  toWhId?: string;
  itemId: string;
  qty?: number;
}

interface StockTransferViewProps {
  profile: UserProfile;
  isAdmin: boolean;
  canOperateStock: boolean;
  warehouses: Warehouse[];
  items: ItemMaster[];
  balances: InventoryBalance[];
  transfers: StockTransfer[];
  initialDraft: TransferDraft | null;
  onClearDraft: () => void;
}

export const StockTransferView: React.FC<StockTransferViewProps> = ({
  profile,
  isAdmin,
  canOperateStock,
  warehouses,
  items,
  balances,
  transfers,
  initialDraft,
  onClearDraft,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | StockTransfer['status']>('ALL');
  const [modalOpen, setModalOpen] = useState(false);

  const [fromWhId, setFromWhId] = useState('');
  const [toWhId, setToWhId] = useState('');
  const [itemId, setItemId] = useState('');
  const [qty, setQty] = useState('1');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const scopedSourceWarehouses = useMemo(
    () => warehouses.filter((w) => isAdmin || w.branchId === profile.branchId),
    [warehouses, isAdmin, profile.branchId]
  );

  useEffect(() => {
    if (!initialDraft) return;
    setFromWhId(initialDraft.fromWhId || scopedSourceWarehouses[0]?.id || '');
    const fallbackDest =
      warehouses.find((w) => w.id !== initialDraft.fromWhId)?.id || '';
    setToWhId(initialDraft.toWhId || fallbackDest);
    setItemId(initialDraft.itemId || items[0]?.id || '');
    setQty(String(initialDraft.qty ?? 1));
    setNotes(
      initialDraft.qty
        ? 'Rekomendasi penyeimbangan stok antar-cabang'
        : ''
    );
    setErrorMsg(null);
    setModalOpen(true);
  }, [initialDraft, scopedSourceWarehouses, warehouses, items]);

  const openNewTransferModal = () => {
    const defaultFrom = scopedSourceWarehouses[0]?.id || '';
    const defaultTo = warehouses.find((w) => w.id !== defaultFrom)?.id || '';
    setFromWhId(defaultFrom);
    setToWhId(defaultTo);
    setItemId(items[0]?.id || '');
    setQty('5');
    setNotes('');
    setErrorMsg(null);
    setModalOpen(true);
  };

  const closeModal = () => {
    setModalOpen(false);
    if (initialDraft) onClearDraft();
  };

  const sourceBalance = useMemo(
    () =>
      balances.find(
        (b) => b.warehouseId === fromWhId && b.itemId === itemId
      ),
    [balances, fromWhId, itemId]
  );

  const sourceAvailable = sourceBalance
    ? sourceBalance.qtyOnHand - sourceBalance.qtyReserved
    : 0;

  const selectedItem = useMemo(
    () => items.find((i) => i.id === itemId),
    [items, itemId]
  );

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return transfers.filter((trf) => {
      if (
        !isAdmin &&
        trf.fromBranchId !== profile.branchId &&
        trf.toBranchId !== profile.branchId
      ) {
        return false;
      }
      if (statusFilter !== 'ALL' && trf.status !== statusFilter) return false;
      if (!q) return true;
      return (
        trf.transferNo.toLowerCase().includes(q) ||
        trf.sku.toLowerCase().includes(q) ||
        trf.itemName.toLowerCase().includes(q) ||
        trf.fromWarehouseName.toLowerCase().includes(q) ||
        trf.toWarehouseName.toLowerCase().includes(q)
      );
    });
  }, [transfers, isAdmin, profile.branchId, statusFilter, search]);

  const counts = useMemo(() => {
    const scoped = transfers.filter(
      (t) =>
        isAdmin ||
        t.fromBranchId === profile.branchId ||
        t.toBranchId === profile.branchId
    );
    return {
      total: scoped.length,
      pending: scoped.filter((t) => t.status === 'PENDING').length,
      inTransit: scoped.filter((t) => t.status === 'IN_TRANSIT').length,
      completed: scoped.filter((t) => t.status === 'COMPLETED').length,
    };
  }, [transfers, isAdmin, profile.branchId]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const fromWh = warehouses.find((w) => w.id === fromWhId);
    const toWh = warehouses.find((w) => w.id === toWhId);
    const itm = items.find((i) => i.id === itemId);
    if (!fromWh || !toWh || !itm) {
      setErrorMsg('Lengkapi gudang asal, gudang tujuan, dan SKU barang.');
      return;
    }
    const parsedQty = Number(qty);
    if (!Number.isFinite(parsedQty) || parsedQty <= 0) {
      setErrorMsg('Kuantitas transfer harus lebih besar dari 0.');
      return;
    }
    if (parsedQty > sourceAvailable) {
      setErrorMsg(
        `Kuantitas melebihi stok bebas tersedia (${sourceAvailable} ${itm.unit}).`
      );
      return;
    }

    setSaving(true);
    setErrorMsg(null);
    try {
      await createStockTransfer({
        fromWarehouse: fromWh,
        toWarehouse: toWh,
        item: itm,
        qty: parsedQty,
        notes,
        actor: profile,
      });
      closeModal();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal membuat dokumen transfer.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDispatch = async (trf: StockTransfer) => {
    setActionBusyId(trf.id);
    setErrorMsg(null);
    try {
      await dispatchStockTransfer(trf, profile);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal mengirim transfer.'
      );
    } finally {
      setActionBusyId(null);
    }
  };

  const handleComplete = async (trf: StockTransfer) => {
    const toWh = warehouses.find((w) => w.id === trf.toWarehouseId);
    const itm = items.find((i) => i.id === trf.itemId);
    if (!toWh || !itm) {
      setErrorMsg('Data master gudang tujuan atau SKU tidak ditemukan.');
      return;
    }
    setActionBusyId(trf.id);
    setErrorMsg(null);
    try {
      await completeStockTransfer(trf, toWh, itm, profile);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal mengonfirmasi penerimaan.'
      );
    } finally {
      setActionBusyId(null);
    }
  };

  const handleCancel = async (trf: StockTransfer) => {
    setActionBusyId(trf.id);
    setErrorMsg(null);
    try {
      await cancelStockTransfer(trf, profile);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal membatalkan transfer.'
      );
    } finally {
      setActionBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Total Dokumen Transfer</div>
          <div className="mt-1 font-display text-lg font-bold text-slate-900 tabular-nums">
            {counts.total}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Menunggu Kirim (Reserved)</div>
          <div className="mt-1 font-display text-lg font-bold text-amber-700 tabular-nums">
            {counts.pending}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Dalam Pengiriman</div>
          <div className="mt-1 font-display text-lg font-bold text-[#0F4C81] tabular-nums">
            {counts.inTransit}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Selesai Diterima</div>
          <div className="mt-1 font-display text-lg font-bold text-emerald-700 tabular-nums">
            {counts.completed}
          </div>
        </div>
      </div>

      {/* Inline Action Error Banner */}
      {errorMsg && !modalOpen && (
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

      {/* Filter & Primary CTA */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nomor transfer, SKU, atau gudang..."
              className="w-full h-9 pl-9 pr-3 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as typeof statusFilter)
            }
            className="h-9 px-3 text-xs border border-slate-200 rounded-lg bg-white text-slate-700"
          >
            <option value="ALL">Semua Status</option>
            <option value="PENDING">Menunggu Kirim</option>
            <option value="IN_TRANSIT">Dalam Pengiriman</option>
            <option value="COMPLETED">Selesai</option>
            <option value="CANCELLED">Dibatalkan</option>
          </select>
        </div>

        {canOperateStock && (
          <button
            type="button"
            onClick={openNewTransferModal}
            disabled={warehouses.length < 2 || items.length === 0}
            className="min-h-[38px] inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-white bg-[#0F4C81] hover:bg-[#0B3A63] disabled:opacity-50 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Buat Transfer Antar-Gudang</span>
          </button>
        )}
      </div>

      {/* Transfers Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                <th className="py-2.5 px-4">No. Transfer &amp; Waktu</th>
                <th className="py-2.5 px-4">SKU &amp; Barang</th>
                <th className="py-2.5 px-4">Rute Gudang</th>
                <th className="py-2.5 px-4 text-right">Qty</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-4">Pelaksana</th>
                <th className="py-2.5 px-4 text-right">Aksi Operasional</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-500">
                    Belum ada dokumen transfer stok antar-gudang.
                  </td>
                </tr>
              ) : (
                filtered.map((trf) => {
                  const busy = actionBusyId === trf.id;
                  return (
                    <tr key={trf.id} className="hover:bg-slate-50/80 align-top">
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="font-mono font-semibold text-[#0F4C81]">
                          {trf.transferNo}
                        </div>
                        <div className="font-mono text-[11px] text-slate-400">
                          {formatTimestamp(trf.createdAt)}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">
                          {trf.itemName}
                        </div>
                        <div className="font-mono text-[11px] text-slate-500">
                          {trf.sku}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-1.5 text-slate-800">
                          <span>{trf.fromWarehouseName}</span>
                          <ArrowRight className="w-3 h-3 text-slate-400 shrink-0" />
                          <span className="font-medium text-slate-900">
                            {trf.toWarehouseName}
                          </span>
                        </div>
                        {trf.notes && (
                          <div className="text-[11px] text-slate-400 mt-0.5">
                            {trf.notes}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums text-slate-900">
                        {trf.qty}
                      </td>
                      <td className="py-3 px-4">
                        <StatusText status={trf.status} />
                      </td>
                      <td className="py-3 px-4 text-[11px] text-slate-500">
                        <div>Buat: {trf.requestedByEmail}</div>
                        {trf.dispatchedByEmail && (
                          <div>Kirim: {trf.dispatchedByEmail}</div>
                        )}
                        {trf.receivedByEmail && (
                          <div>Terima: {trf.receivedByEmail}</div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {canOperateStock && trf.status === 'PENDING' && (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleDispatch(trf)}
                              className="min-h-[32px] inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-white bg-[#0F4C81] hover:bg-[#0B3A63] disabled:opacity-50 rounded-md cursor-pointer"
                            >
                              <Truck className="w-3 h-3" />
                              <span>{busy ? 'Proses...' : 'Kirim Barang'}</span>
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleCancel(trf)}
                              className="min-h-[32px] inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-red-700 border border-red-200 hover:bg-red-50 disabled:opacity-50 rounded-md cursor-pointer"
                            >
                              <XCircle className="w-3 h-3" />
                              <span>Batalkan</span>
                            </button>
                          </div>
                        )}

                        {canOperateStock && trf.status === 'IN_TRANSIT' && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleComplete(trf)}
                            className="min-h-[32px] inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-md cursor-pointer"
                          >
                            <CheckCircle2 className="w-3 h-3" />
                            <span>
                              {busy ? 'Proses...' : 'Konfirmasi Terima'}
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
      </div>

      {/* Create Transfer Modal */}
      <Modal
        open={modalOpen}
        onClose={closeModal}
        title="Buat Transfer Stok Antar-Gudang"
        subtitle="Stok gudang asal otomatis direservasi hingga barang dikirim dan diterima di gudang tujuan"
      >
        <form onSubmit={handleCreate} className="space-y-4 text-xs">
          {errorMsg && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-700">
              {errorMsg}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Gudang Asal
              </label>
              <select
                required
                value={fromWhId}
                onChange={(e) => setFromWhId(e.target.value)}
                className="w-full h-9 px-3 border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-[#0F4C81]"
              >
                {scopedSourceWarehouses.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.code} — {w.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Gudang Tujuan
              </label>
              <select
                required
                value={toWhId}
                onChange={(e) => setToWhId(e.target.value)}
                className="w-full h-9 px-3 border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-[#0F4C81]"
              >
                {warehouses
                  .filter((w) => w.id !== fromWhId)
                  .map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.code} — {w.name}
                    </option>
                  ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block font-medium text-slate-700 mb-1">
                SKU Barang
              </label>
              <select
                required
                value={itemId}
                onChange={(e) => setItemId(e.target.value)}
                className="w-full h-9 px-3 border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-[#0F4C81]"
              >
                {items.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.sku} — {i.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Kuantitas ({selectedItem?.unit || 'Unit'})
              </label>
              <input
                type="number"
                required
                min={1}
                max={Math.max(1, sourceAvailable)}
                value={qty}
                onChange={(e) => setQty(e.target.value)}
                className="w-full h-9 px-3 border border-slate-200 rounded-lg font-mono focus:outline-none focus:border-[#0F4C81]"
              />
            </div>
          </div>

          <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between text-xs">
            <span className="text-slate-600">
              Ketersediaan bebas di gudang asal:
            </span>
            <span
              className={`font-mono font-semibold tabular-nums ${
                sourceAvailable > 0 ? 'text-emerald-700' : 'text-red-700'
              }`}
            >
              {sourceAvailable} {selectedItem?.unit || 'Unit'}
            </span>
          </div>

          <div>
            <label className="block font-medium text-slate-700 mb-1">
              Catatan Pengiriman (Opsional)
            </label>
            <input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Contoh: Pemenuhan stok kritis cabang atau redistribusi mingguan"
              className="w-full h-9 px-3 border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
            />
          </div>

          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={closeModal}
              className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving || sourceAvailable <= 0}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#0F4C81] hover:bg-[#0B3A63] rounded-lg disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Menyimpan...' : 'Buat & Reservasi Stok'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
