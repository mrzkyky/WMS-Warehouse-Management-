import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  ClipboardList,
  Eye,
  FileText,
  Plus,
  Printer,
  Search,
  Trash2,
  Truck,
  XCircle,
} from 'lucide-react';
import {
  DistributionItem,
  DistributionOrder,
  InventoryBalance,
  ItemMaster,
  NavModuleId,
  StockRequest,
  StockRequestItem,
  UserProfile,
  Warehouse,
} from '../../types/wms';
import {
  cancelDistributionOrder,
  createDistributionOrder,
  subscribeDistributionItems,
  subscribeRequestItems,
} from '../../services/wmsService';
import { Modal } from '../Modal';
import { DetailDrawer } from '../DetailDrawer';
import { StatusText } from '../StatusText';
import { formatTimestamp } from './NationalDashboard';

interface DistributionOrdersViewProps {
  profile: UserProfile;
  isAdmin: boolean;
  canOperateStock: boolean;
  warehouses: Warehouse[];
  items: ItemMaster[];
  balances: InventoryBalance[];
  requests: StockRequest[];
  distributionOrders: DistributionOrder[];
  onNavigate: (id: NavModuleId) => void;
}

interface DraftDoLine {
  key: string;
  itemId: string;
  qty: string;
  locationCode: string;
}

export const DistributionOrdersView: React.FC<DistributionOrdersViewProps> = ({
  profile,
  isAdmin,
  canOperateStock,
  warehouses,
  items,
  balances,
  requests,
  distributionOrders,
  onNavigate,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');

  // Create DO Modal
  const [createOpen, setCreateOpen] = useState(false);
  const [linkedRequest, setLinkedRequest] = useState<StockRequest | null>(null);
  const [fromWhId, setFromWhId] = useState('');
  const [toWhId, setToWhId] = useState('');
  const [draftLines, setDraftLines] = useState<DraftDoLine[]>([]);
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [pendingReqItems, setPendingReqItems] = useState<StockRequestItem[]>([]);

  // Detail & Surat Jalan Drawer
  const [selectedDo, setSelectedDo] = useState<DistributionOrder | null>(null);
  const [doItems, setDoItems] = useState<DistributionItem[]>([]);
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [cancelReason, setCancelReason] = useState('');

  useEffect(() => {
    if (!selectedDo) {
      setDoItems([]);
      return;
    }
    const unsub = subscribeDistributionItems(selectedDo.id, setDoItems);
    return () => unsub();
  }, [selectedDo?.id]);

  useEffect(() => {
    if (!linkedRequest) {
      setPendingReqItems([]);
      return;
    }
    const unsub = subscribeRequestItems(linkedRequest.id, (rows) => {
      setPendingReqItems(rows);
      if (rows.length > 0) {
        setDraftLines(
          rows
            .filter((r) => (r.approvedQty > 0 ? r.approvedQty : r.requestedQty) > 0)
            .map((r, idx) => {
              const bal = balances.find(
                (b) => b.warehouseId === linkedRequest.targetWarehouseId && b.itemId === r.itemId
              );
              const qtyVal = r.approvedQty > 0 ? r.approvedQty : r.requestedQty;
              return {
                key: `req_${r.id}_${idx}`,
                itemId: r.itemId,
                qty: String(qtyVal),
                locationCode: bal?.locationCode || 'ZONE-A',
              };
            })
        );
      }
    });
    return () => unsub();
  }, [linkedRequest?.id]);

  const liveSelectedDo = useMemo(() => {
    if (!selectedDo) return null;
    return distributionOrders.find((d) => d.id === selectedDo.id) || selectedDo;
  }, [selectedDo, distributionOrders]);

  const readyRequests = useMemo(() => {
    const existingReqIds = new Set(
      distributionOrders
        .filter((d) => d.status !== 'CANCELLED' && d.requestId)
        .map((d) => d.requestId as string)
    );
    return requests.filter(
      (r) =>
        ['APPROVED', 'PARTIALLY_APPROVED'].includes(r.status) &&
        !existingReqIds.has(r.id) &&
        (isAdmin || r.branchId === profile.branchId || r.targetWarehouseId === profile.warehouseId)
    );
  }, [requests, distributionOrders, isAdmin, profile.branchId, profile.warehouseId]);

  const scopedOrders = useMemo(() => {
    const q = search.toLowerCase();
    return distributionOrders.filter((d) => {
      if (
        !isAdmin &&
        d.fromBranchId !== profile.branchId &&
        d.toBranchId !== profile.branchId
      ) {
        return false;
      }
      if (statusFilter !== 'ALL' && d.status !== statusFilter) return false;
      if (!q) return true;
      return (
        d.doNo.toLowerCase().includes(q) ||
        d.suratJalanNo.toLowerCase().includes(q) ||
        (d.requestNo || '').toLowerCase().includes(q) ||
        d.fromWarehouseName.toLowerCase().includes(q) ||
        d.toWarehouseName.toLowerCase().includes(q) ||
        d.toBranchName.toLowerCase().includes(q)
      );
    });
  }, [distributionOrders, isAdmin, profile.branchId, statusFilter, search]);

  const kpis = useMemo(() => {
    const base = distributionOrders.filter(
      (d) => isAdmin || d.fromBranchId === profile.branchId || d.toBranchId === profile.branchId
    );
    return {
      total: base.length,
      reserved: base.filter((d) => d.status === 'ISSUED' || d.status === 'PICKING').length,
      packed: base.filter((d) => d.status === 'PACKED').length,
      shipped: base.filter((d) => d.status === 'SHIPPED' || d.status === 'DELIVERED').length,
    };
  }, [distributionOrders, isAdmin, profile.branchId]);

  const getAvailableQty = (whId: string, itmId: string): number => {
    const bal = balances.find((b) => b.warehouseId === whId && b.itemId === itmId);
    return bal ? Math.max(0, bal.qtyOnHand - bal.qtyReserved) : 0;
  };

  const openDirectModal = () => {
    const defaultFrom =
      warehouses.find((w) => w.warehouseType === 'NATIONAL_WAREHOUSE')?.id ||
      warehouses[0]?.id ||
      '';
    const defaultTo = warehouses.find((w) => w.id !== defaultFrom)?.id || '';
    const firstItem = items[0];
    const bal = balances.find(
      (b) => b.warehouseId === defaultFrom && b.itemId === firstItem?.id
    );

    setLinkedRequest(null);
    setFromWhId(defaultFrom);
    setToWhId(defaultTo);
    setNotes('');
    setDraftLines(
      firstItem
        ? [
            {
              key: `row_${Date.now()}`,
              itemId: firstItem.id,
              qty: '1',
              locationCode: bal?.locationCode || firstItem.defaultStorageZone || 'ZONE-A',
            },
          ]
        : []
    );
    setFormError(null);
    setCreateOpen(true);
  };

  const openFromRequest = (req: StockRequest) => {
    const destWh =
      warehouses.find((w) => w.branchId === req.branchId && w.id !== req.targetWarehouseId) ||
      warehouses.find((w) => w.id !== req.targetWarehouseId);
    setLinkedRequest(req);
    setFromWhId(req.targetWarehouseId);
    setToWhId(destWh?.id || '');
    setNotes(`Pemenuhan pengajuan ${req.requestNo} (${req.branchName})`);
    setDraftLines([]);
    setFormError(null);
    setCreateOpen(true);
  };

  const addDraftLine = () => {
    const used = new Set(draftLines.map((l) => l.itemId));
    const nextItem = items.find((i) => !used.has(i.id)) || items[0];
    if (!nextItem) return;
    const bal = balances.find((b) => b.warehouseId === fromWhId && b.itemId === nextItem.id);
    setDraftLines((prev) => [
      ...prev,
      {
        key: `row_${Date.now()}_${prev.length}`,
        itemId: nextItem.id,
        qty: '1',
        locationCode: bal?.locationCode || nextItem.defaultStorageZone || 'ZONE-A',
      },
    ]);
  };

  const handleSubmitDo = async (e: React.FormEvent) => {
    e.preventDefault();
    const fromWh = warehouses.find((w) => w.id === fromWhId);
    const toWh = warehouses.find((w) => w.id === toWhId);
    if (!fromWh || !toWh) {
      setFormError('Pilih gudang pengirim dan gudang tujuan yang valid.');
      return;
    }
    if (fromWh.id === toWh.id) {
      setFormError('Gudang pengirim dan tujuan tidak boleh sama.');
      return;
    }
    if (draftLines.length === 0) {
      setFormError('Tambahkan minimal 1 SKU ke dalam Distribution Order.');
      return;
    }

    const prepared: Array<{ item: ItemMaster; allocatedQty: number; locationCode?: string }> = [];
    const seen = new Set<string>();
    for (const row of draftLines) {
      const itm = items.find((i) => i.id === row.itemId);
      const q = Math.floor(Number(row.qty));
      if (!itm) {
        setFormError('Pilihan SKU tidak valid.');
        return;
      }
      if (seen.has(itm.id)) {
        setFormError(`SKU ${itm.sku} duplikat pada daftar DO.`);
        return;
      }
      seen.add(itm.id);
      if (!Number.isFinite(q) || q < 1) {
        setFormError(`Kuantitas alokasi ${itm.sku} minimal 1 unit.`);
        return;
      }
      const avail = getAvailableQty(fromWh.id, itm.id);
      if (q > avail) {
        setFormError(
          `Stok bebas ${itm.sku} di ${fromWh.name} tidak mencukupi (tersedia ${avail}, dialokasi ${q}).`
        );
        return;
      }
      prepared.push({ item: itm, allocatedQty: q, locationCode: row.locationCode });
    }

    setSaving(true);
    setFormError(null);
    try {
      await createDistributionOrder({
        fromWarehouse: fromWh,
        toWarehouse: toWh,
        request: linkedRequest,
        lines: prepared,
        notes,
        actor: profile,
      });
      setCreateOpen(false);
      setLinkedRequest(null);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal menerbitkan Distribution Order.');
    } finally {
      setSaving(false);
    }
  };

  const handleCancelDo = async (order: DistributionOrder) => {
    setActionBusy(true);
    setActionError(null);
    try {
      await cancelDistributionOrder(
        order,
        cancelReason.trim() || 'Dibatalkan operator distribusi',
        profile
      );
      setCancelReason('');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Gagal membatalkan DO.');
    } finally {
      setActionBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Total Distribution Order</div>
          <div className="mt-1 font-display text-lg font-bold text-slate-900 tabular-nums">
            {kpis.total}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Reserved / Picking</div>
          <div className="mt-1 font-display text-lg font-bold text-amber-700 tabular-nums">
            {kpis.reserved}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Siap Muat (Packed)</div>
          <div className="mt-1 font-display text-lg font-bold text-[#0F4C81] tabular-nums">
            {kpis.packed}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Dikirim / Tiba di Cabang</div>
          <div className="mt-1 font-display text-lg font-bold text-emerald-700 tabular-nums">
            {kpis.shipped}
          </div>
        </div>
      </div>

      {/* Approved Requests Waiting for DO */}
      {canOperateStock && readyRequests.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 bg-sky-50/50 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-sm font-bold text-slate-900">
                Antrean Pengajuan Disetujui Siap Terbit DO ({readyRequests.length})
              </h2>
              <p className="text-[11px] text-slate-600">
                Terbitkan DO untuk mereservasi stok gudang pemasok secara otomatis tanpa melebihi stok bebas.
              </p>
            </div>
          </div>
          <div className="divide-y divide-slate-100">
            {readyRequests.map((req) => (
              <div
                key={req.id}
                className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-semibold text-[#0F4C81]">{req.requestNo}</span>
                    <StatusText status={req.status} />
                    <StatusText status={req.priority} />
                  </div>
                  <div className="font-medium text-slate-900">
                    {req.targetWarehouseName} <span className="text-slate-400">→</span> {req.branchName}
                  </div>
                  <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                    {req.totalLines} SKU · {req.totalApprovedQty || req.totalRequestedQty} unit disetujui · Pemohon: {req.requesterName}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => openFromRequest(req)}
                  className="min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0F4C81] hover:bg-[#0B3A63] rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Terbitkan DO &amp; Reservasi Stok</span>
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Filter & Direct DO CTA */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari No. DO, Surat Jalan, No. Request, atau gudang..."
              className="w-full h-9 pl-9 pr-3 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-9 px-3 text-xs border border-slate-200 rounded-lg bg-white text-slate-700"
          >
            <option value="ALL">Semua Status</option>
            <option value="ISSUED">DO Terbit (Reserved)</option>
            <option value="PICKING">Sedang Picking</option>
            <option value="PACKED">Siap Muat (Packed)</option>
            <option value="SHIPPED">Dikirim</option>
            <option value="DELIVERED">Diterima</option>
            <option value="CANCELLED">Dibatalkan</option>
          </select>
        </div>

        {canOperateStock && (
          <button
            type="button"
            onClick={openDirectModal}
            disabled={warehouses.length < 2 || items.length === 0}
            className="min-h-[38px] inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-white bg-[#0F4C81] hover:bg-[#0B3A63] disabled:opacity-50 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Terbitkan DO Langsung</span>
          </button>
        )}
      </div>

      {/* DO Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                <th className="py-2.5 px-4">No. DO &amp; Surat Jalan</th>
                <th className="py-2.5 px-4">Asal → Tujuan</th>
                <th className="py-2.5 px-4">Referensi</th>
                <th className="py-2.5 px-4 text-right">Alokasi</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-4 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {scopedOrders.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-500">
                    Belum ada Distribution Order. Terbitkan DO dari pengajuan yang disetujui atau buat DO langsung antar-gudang.
                  </td>
                </tr>
              ) : (
                scopedOrders.map((order) => (
                  <tr
                    key={order.id}
                    onClick={() => {
                      setActionError(null);
                      setSelectedDo(order);
                    }}
                    className="hover:bg-slate-50/80 cursor-pointer align-top"
                  >
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="font-mono font-semibold text-[#0F4C81]">{order.doNo}</div>
                      <div className="font-mono text-[11px] text-slate-600">{order.suratJalanNo}</div>
                      <div className="font-mono text-[11px] text-slate-400">
                        {formatTimestamp(order.createdAt)}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-1.5 text-slate-800">
                        <span>{order.fromWarehouseName}</span>
                        <ArrowRight className="w-3 h-3 text-slate-400 shrink-0" />
                        <span className="font-medium text-slate-900">{order.toWarehouseName}</span>
                      </div>
                      <div className="text-[11px] text-slate-500">{order.toBranchName}</div>
                    </td>
                    <td className="py-3 px-4 text-[11px] text-slate-600">
                      {order.requestNo ? (
                        <div className="font-mono text-[#0F4C81]">{order.requestNo}</div>
                      ) : (
                        <div className="text-slate-400">Distribusi Langsung</div>
                      )}
                      {order.packingListNo && (
                        <div className="font-mono text-slate-500">{order.packingListNo}</div>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                      {order.totalLines} SKU · {order.totalQty} unit
                    </td>
                    <td className="py-3 px-4">
                      <StatusText status={order.status} />
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setActionError(null);
                          setSelectedDo(order);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-[#0F4C81] hover:bg-sky-50 rounded-md cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Surat Jalan</span>
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create DO Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title={
          linkedRequest
            ? `Terbitkan DO dari ${linkedRequest.requestNo}`
            : 'Terbitkan Distribution Order (DO)'
        }
        subtitle="Stok di gudang pengirim langsung direservasi dan Surat Jalan otomatis diterbitkan"
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleSubmitDo} className="space-y-4 text-xs">
          {formError && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-700">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Gudang Pengirim</label>
              <select
                required
                value={fromWhId}
                onChange={(e) => setFromWhId(e.target.value)}
                className="w-full h-9 px-3 border border-slate-200 rounded-lg bg-white"
              >
                {warehouses.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.code} — {w.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Gudang Penerima (Cabang)</label>
              <select
                required
                value={toWhId}
                onChange={(e) => setToWhId(e.target.value)}
                className="w-full h-9 px-3 border border-slate-200 rounded-lg bg-white"
              >
                <option value="">-- Pilih Gudang Tujuan --</option>
                {warehouses
                  .filter((w) => w.id !== fromWhId)
                  .map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.code} — {w.name} ({w.branchName})
                    </option>
                  ))}
              </select>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="font-semibold text-slate-800">
                Alokasi SKU &amp; Lokasi Pengambilan (Bin)
              </label>
              {!linkedRequest && (
                <button
                  type="button"
                  onClick={addDraftLine}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-[#0F4C81] border border-slate-200 hover:bg-sky-50 rounded-md cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  <span>Tambah SKU</span>
                </button>
              )}
            </div>

            {linkedRequest && pendingReqItems.length === 0 ? (
              <div className="p-4 text-center text-slate-500 border border-slate-200 rounded-lg">
                Memuat rincian item pengajuan...
              </div>
            ) : (
              <div className="border border-slate-200 rounded-lg divide-y divide-slate-100">
                {draftLines.map((row) => {
                  const avail = getAvailableQty(fromWhId, row.itemId);
                  return (
                    <div
                      key={row.key}
                      className="p-2.5 grid grid-cols-1 sm:grid-cols-12 gap-2 items-center"
                    >
                      <div className="sm:col-span-5">
                        <select
                          disabled={Boolean(linkedRequest)}
                          value={row.itemId}
                          onChange={(e) => {
                            const nextId = e.target.value;
                            const bal = balances.find(
                              (b) => b.warehouseId === fromWhId && b.itemId === nextId
                            );
                            setDraftLines((prev) =>
                              prev.map((l) =>
                                l.key === row.key
                                  ? {
                                      ...l,
                                      itemId: nextId,
                                      locationCode: bal?.locationCode || 'ZONE-A',
                                    }
                                  : l
                              )
                            );
                          }}
                          className="w-full h-8 px-2 border border-slate-200 rounded-md bg-white disabled:bg-slate-50 text-xs"
                        >
                          {items.map((i) => (
                            <option key={i.id} value={i.id}>
                              {i.sku} — {i.name}
                            </option>
                          ))}
                        </select>
                        <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                          Stok bebas:{' '}
                          <span className={avail > 0 ? 'text-emerald-700 font-semibold' : 'text-red-700 font-semibold'}>
                            {avail}
                          </span>
                        </div>
                      </div>
                      <div className="sm:col-span-3">
                        <input
                          type="text"
                          value={row.locationCode}
                          onChange={(e) =>
                            setDraftLines((prev) =>
                              prev.map((l) =>
                                l.key === row.key ? { ...l, locationCode: e.target.value } : l
                              )
                            )
                          }
                          placeholder="Kode Bin"
                          className="w-full h-8 px-2 font-mono border border-slate-200 rounded-md text-xs"
                        />
                      </div>
                      <div className="sm:col-span-3">
                        <input
                          type="number"
                          min={1}
                          max={Math.max(1, avail)}
                          value={row.qty}
                          onChange={(e) =>
                            setDraftLines((prev) =>
                              prev.map((l) => (l.key === row.key ? { ...l, qty: e.target.value } : l))
                            )
                          }
                          className="w-full h-8 px-2 text-right font-mono border border-slate-200 rounded-md text-xs"
                        />
                      </div>
                      <div className="sm:col-span-1 flex justify-end">
                        {!linkedRequest && (
                          <button
                            type="button"
                            disabled={draftLines.length <= 1}
                            onClick={() =>
                              setDraftLines((prev) => prev.filter((l) => l.key !== row.key))
                            }
                            className="p-1.5 text-slate-400 hover:text-red-600 disabled:opacity-30 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div>
            <label className="block font-medium text-slate-700 mb-1">
              Catatan Surat Jalan (Opsional)
            </label>
            <input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Instruksi penanganan, packing kayu, atau kontak penerima cabang..."
              className="w-full h-9 px-3 border border-slate-200 rounded-lg"
            />
          </div>

          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving || draftLines.length === 0}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#0F4C81] hover:bg-[#0B3A63] rounded-lg disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Menerbitkan...' : 'Terbitkan DO & Reservasi Stok'}
            </button>
          </div>
        </form>
      </Modal>

      {/* DO & Surat Jalan Drawer */}
      <DetailDrawer
        open={Boolean(liveSelectedDo)}
        onClose={() => setSelectedDo(null)}
        title={liveSelectedDo?.doNo || ''}
        subtitle={
          liveSelectedDo
            ? `Surat Jalan: ${liveSelectedDo.suratJalanNo}`
            : undefined
        }
      >
        {liveSelectedDo && (
          <div className="space-y-5 text-xs">
            {actionError && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-700">
                {actionError}
              </div>
            )}

            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <StatusText status={liveSelectedDo.status} />
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-md cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Cetak Surat Jalan</span>
              </button>
            </div>

            {/* Official Surat Jalan Block */}
            <div className="p-3.5 border border-slate-200 rounded-xl bg-slate-50/70 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-display font-bold text-slate-900">SURAT JALAN RESMI</span>
                <span className="font-mono font-semibold text-[#0F4C81]">
                  {liveSelectedDo.suratJalanNo}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-3 pt-1 text-[11px]">
                <div>
                  <div className="text-slate-400">Gudang Pengirim</div>
                  <div className="font-semibold text-slate-900">{liveSelectedDo.fromWarehouseName}</div>
                </div>
                <div>
                  <div className="text-slate-400">Gudang &amp; Cabang Tujuan</div>
                  <div className="font-semibold text-slate-900">{liveSelectedDo.toWarehouseName}</div>
                  <div className="text-slate-600">{liveSelectedDo.toBranchName}</div>
                </div>
              </div>
              {liveSelectedDo.requestNo && (
                <div className="text-[11px] text-slate-600 pt-1">
                  Referensi Pengajuan: <span className="font-mono font-semibold">{liveSelectedDo.requestNo}</span>
                </div>
              )}
              {liveSelectedDo.packingListNo && (
                <div className="text-[11px] text-slate-600">
                  No. Packing List: <span className="font-mono font-semibold">{liveSelectedDo.packingListNo}</span>
                </div>
              )}
              {liveSelectedDo.notes && (
                <div className="text-[11px] text-slate-600">Catatan: {liveSelectedDo.notes}</div>
              )}
            </div>

            {/* Line Items */}
            <div>
              <h4 className="font-semibold text-slate-900 mb-2">
                Daftar Muatan Barang ({doItems.length} SKU)
              </h4>
              <div className="border border-slate-200 rounded-lg divide-y divide-slate-100">
                {doItems.map((line) => (
                  <div key={line.id} className="p-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-medium text-slate-900 truncate">{line.itemName}</div>
                      <div className="font-mono text-[11px] text-[#0F4C81]">
                        {line.sku} · Bin: {line.locationCode}
                      </div>
                    </div>
                    <div className="text-right font-mono tabular-nums shrink-0">
                      <div className="font-semibold text-slate-900">
                        {line.allocatedQty} {line.unit}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Pick: {line.pickedQty} · Pack: {line.packedQty}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Workflow Shortcuts */}
            <div className="pt-2 border-t border-slate-200 space-y-2.5">
              {['ISSUED', 'PICKING'].includes(liveSelectedDo.status) && (
                <button
                  type="button"
                  onClick={() => onNavigate('picking-packing')}
                  className="w-full min-h-[40px] inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0F4C81] hover:bg-[#0B3A63] rounded-lg cursor-pointer"
                >
                  <ClipboardList className="w-3.5 h-3.5" />
                  <span>Lanjut ke Picking &amp; Packing</span>
                </button>
              )}

              {liveSelectedDo.status === 'PACKED' && (
                <button
                  type="button"
                  onClick={() => onNavigate('shipment-tracking')}
                  className="w-full min-h-[40px] inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0F4C81] hover:bg-[#0B3A63] rounded-lg cursor-pointer"
                >
                  <Truck className="w-3.5 h-3.5" />
                  <span>Berangkatkan di Shipment Tracking</span>
                </button>
              )}

              {canOperateStock &&
                ['ISSUED', 'PICKING', 'PACKED'].includes(liveSelectedDo.status) && (
                  <div className="pt-2 space-y-2">
                    <input
                      value={cancelReason}
                      onChange={(e) => setCancelReason(e.target.value)}
                      placeholder="Alasan pembatalan DO (opsional)..."
                      className="w-full h-9 px-3 border border-slate-200 rounded-lg text-xs"
                    />
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() => handleCancelDo(liveSelectedDo)}
                      className="w-full min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-red-700 border border-red-200 hover:bg-red-50 rounded-lg cursor-pointer"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>
                        {actionBusy ? 'Memproses...' : 'Batalkan DO & Lepas Reservasi Stok'}
                      </span>
                    </button>
                  </div>
                )}
            </div>
          </div>
        )}
      </DetailDrawer>
    </div>
  );
};
