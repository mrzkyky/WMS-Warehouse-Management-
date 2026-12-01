import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  Minus,
  PackageCheck,
  Plus,
  Search,
} from 'lucide-react';
import {
  DistributionItem,
  GoodsReceipt,
  GoodsReceiptItem,
  ItemMaster,
  Shipment,
  UserProfile,
  Warehouse,
} from '../../types/wms';
import {
  confirmBranchGoodsReceiving,
  subscribeDistributionItems,
  subscribeGoodsReceiptItems,
} from '../../services/wmsService';
import { Modal } from '../Modal';
import { DetailDrawer } from '../DetailDrawer';
import { StatusText } from '../StatusText';
import { formatTimestamp } from './NationalDashboard';

interface GoodsReceivingViewProps {
  profile: UserProfile;
  isAdmin: boolean;
  canReceive: boolean;
  warehouses: Warehouse[];
  items: ItemMaster[];
  shipments: Shipment[];
  goodsReceipts: GoodsReceipt[];
}

export const GoodsReceivingView: React.FC<GoodsReceivingViewProps> = ({
  profile,
  isAdmin,
  canReceive,
  warehouses,
  items,
  shipments,
  goodsReceipts,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'RECEIVED' | 'DISCREPANCY_REPORTED'>('ALL');

  // Confirm Receive Modal
  const [activeShipment, setActiveShipment] = useState<Shipment | null>(null);
  const [doLines, setDoLines] = useState<DistributionItem[]>([]);
  const [receivedMap, setReceivedMap] = useState<Record<string, number>>({});
  const [damagedMap, setDamagedMap] = useState<Record<string, number>>({});
  const [condMap, setCondMap] = useState<Record<string, string>>({});
  const [discrepancyNotes, setDiscrepancyNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // History Detail Drawer
  const [selectedReceipt, setSelectedReceipt] = useState<GoodsReceipt | null>(null);
  const [receiptItems, setReceiptItems] = useState<GoodsReceiptItem[]>([]);

  useEffect(() => {
    if (!activeShipment) {
      setDoLines([]);
      return;
    }
    const unsub = subscribeDistributionItems(activeShipment.doId, (rows) => {
      setDoLines(rows);
      const rMap: Record<string, number> = {};
      const dMap: Record<string, number> = {};
      const cMap: Record<string, string> = {};
      rows.forEach((r) => {
        rMap[r.id] = r.allocatedQty;
        dMap[r.id] = 0;
        cMap[r.id] = '';
      });
      setReceivedMap(rMap);
      setDamagedMap(dMap);
      setCondMap(cMap);
    });
    return () => unsub();
  }, [activeShipment?.id]);

  useEffect(() => {
    if (!selectedReceipt) {
      setReceiptItems([]);
      return;
    }
    const unsub = subscribeGoodsReceiptItems(selectedReceipt.id, setReceiptItems);
    return () => unsub();
  }, [selectedReceipt?.id]);

  const itemsById = useMemo(() => {
    const map = new Map<string, ItemMaster>();
    items.forEach((i) => map.set(i.id, i));
    return map;
  }, [items]);

  const awaitingShipments = useMemo(() => {
    return shipments.filter(
      (s) =>
        ['DISPATCHED', 'IN_TRANSIT', 'ARRIVED', 'ISSUE_REPORTED'].includes(s.status) &&
        (isAdmin || s.toBranchId === profile.branchId)
    );
  }, [shipments, isAdmin, profile.branchId]);

  const filteredReceipts = useMemo(() => {
    const q = search.toLowerCase();
    return goodsReceipts.filter((gr) => {
      if (!isAdmin && gr.branchId !== profile.branchId) return false;
      if (statusFilter !== 'ALL' && gr.status !== statusFilter) return false;
      if (!q) return true;
      return (
        gr.receiptNo.toLowerCase().includes(q) ||
        gr.sourceRefNo.toLowerCase().includes(q) ||
        (gr.shipmentNo || '').toLowerCase().includes(q) ||
        gr.warehouseName.toLowerCase().includes(q)
      );
    });
  }, [goodsReceipts, isAdmin, profile.branchId, statusFilter, search]);

  const kpis = useMemo(() => {
    const base = goodsReceipts.filter((g) => isAdmin || g.branchId === profile.branchId);
    return {
      awaiting: awaitingShipments.length,
      totalReceived: base.length,
      cleanReceived: base.filter((g) => g.status === 'RECEIVED').length,
      discrepancies: base.filter((g) => g.status === 'DISCREPANCY_REPORTED').length,
    };
  }, [goodsReceipts, awaitingShipments.length, isAdmin, profile.branchId]);

  const hasDiscrepancy = useMemo(() => {
    return doLines.some((line) => {
      const rcv = receivedMap[line.id] ?? line.allocatedQty;
      const dmg = damagedMap[line.id] ?? 0;
      return rcv < line.allocatedQty || dmg > 0;
    });
  }, [doLines, receivedMap, damagedMap]);

  const openReceiveModal = (shp: Shipment) => {
    setActiveShipment(shp);
    setDiscrepancyNotes('');
    setFormError(null);
  };

  const handleConfirmReceive = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeShipment) return;
    const toWh = warehouses.find((w) => w.id === activeShipment.toWarehouseId);
    if (!toWh) {
      setFormError('Data master gudang tujuan tidak ditemukan.');
      return;
    }

    setSaving(true);
    setFormError(null);
    try {
      await confirmBranchGoodsReceiving({
        shipment: activeShipment,
        toWarehouse: toWh,
        itemsById,
        lines: doLines.map((line) => ({
          line,
          receivedQty: receivedMap[line.id] ?? line.allocatedQty,
          damagedQty: damagedMap[line.id] ?? 0,
          conditionNotes: condMap[line.id] || '',
        })),
        discrepancyNotes,
        actor: profile,
      });
      setActiveShipment(null);
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Gagal mengonfirmasi penerimaan barang.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Menunggu Konfirmasi Cabang</div>
          <div className="mt-1 font-display text-lg font-bold text-[#0F4C81] tabular-nums">
            {kpis.awaiting}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Total Bukti Penerimaan (GR)</div>
          <div className="mt-1 font-display text-lg font-bold text-slate-900 tabular-nums">
            {kpis.totalReceived}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Diterima Lengkap</div>
          <div className="mt-1 font-display text-lg font-bold text-emerald-700 tabular-nums">
            {kpis.cleanReceived}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Laporan Selisih / Rusak</div>
          <div className="mt-1 font-display text-lg font-bold text-amber-700 tabular-nums">
            {kpis.discrepancies}
          </div>
        </div>
      </div>

      {/* Incoming Shipments Ready for Branch Receiving */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 bg-sky-50/50">
          <h2 className="font-display text-sm font-bold text-slate-900">
            Pengiriman Menunggu Konfirmasi Penerimaan ({awaitingShipments.length})
          </h2>
          <p className="text-[11px] text-slate-600">
            Konfirmasi penerimaan cabang otomatis menambah stok gudang cabang melalui ledger TRANSFER_IN dan menutup pengajuan terkait.
          </p>
        </div>

        {awaitingShipments.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-500">
            Semua pengiriman menuju cabang Anda telah selesai diterima.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {awaitingShipments.map((shp) => (
              <div
                key={shp.id}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-semibold text-[#0F4C81]">
                      {shp.shipmentNo}
                    </span>
                    <StatusText status={shp.status} />
                    <span className="font-mono text-[11px] text-slate-500">
                      SJ: {shp.suratJalanNo}
                    </span>
                  </div>
                  <div className="font-medium text-slate-900">
                    Dari {shp.fromWarehouseName} → {shp.toWarehouseName}
                  </div>
                  <div className="text-[11px] text-slate-500 font-mono">
                    {shp.carrierName} · Resi: {shp.trackingNo} · {shp.totalQty} unit
                  </div>
                </div>

                {canReceive && (
                  <button
                    type="button"
                    onClick={() => openReceiveModal(shp)}
                    className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <PackageCheck className="w-4 h-4" />
                    <span>Konfirmasi Terima Barang</span>
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Filters & History Table */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[200px] max-w-sm">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari No. GR, No. Shipment, Surat Jalan, atau gudang..."
            className="w-full h-9 pl-9 pr-3 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
          />
        </div>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
          className="h-9 px-3 text-xs border border-slate-200 rounded-lg bg-white text-slate-700"
        >
          <option value="ALL">Semua Hasil Penerimaan</option>
          <option value="RECEIVED">Diterima Lengkap</option>
          <option value="DISCREPANCY_REPORTED">Discrepancy / Selisih</option>
        </select>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                <th className="py-2.5 px-4">No. Goods Receipt</th>
                <th className="py-2.5 px-4">Referensi Pengiriman</th>
                <th className="py-2.5 px-4">Gudang Penerima</th>
                <th className="py-2.5 px-4 text-right">Baik / Target</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-4 text-right">Rincian</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filteredReceipts.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-500">
                    Belum ada riwayat Goods Receipt.
                  </td>
                </tr>
              ) : (
                filteredReceipts.map((gr) => (
                  <tr
                    key={gr.id}
                    onClick={() => setSelectedReceipt(gr)}
                    className="hover:bg-slate-50/80 cursor-pointer align-top"
                  >
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="font-mono font-semibold text-[#0F4C81]">{gr.receiptNo}</div>
                      <div className="font-mono text-[11px] text-slate-400">
                        {formatTimestamp(gr.createdAt)}
                      </div>
                    </td>
                    <td className="py-3 px-4 font-mono text-[11px] text-slate-700">
                      <div>{gr.sourceRefNo}</div>
                      {gr.shipmentNo && <div className="text-slate-400">{gr.shipmentNo}</div>}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-900">{gr.warehouseName}</div>
                      <div className="text-[11px] text-slate-400">{gr.receivedByEmail}</div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      <div className="font-semibold text-slate-900">
                        {gr.totalReceivedQty} / {gr.totalExpectedQty}
                      </div>
                      {gr.totalDamagedQty > 0 && (
                        <div className="text-[11px] text-red-700">
                          Rusak: {gr.totalDamagedQty}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <StatusText status={gr.status} />
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedReceipt(gr);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-[#0F4C81] hover:bg-sky-50 rounded-md cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Bukti</span>
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Confirm Goods Receipt Modal (Touch-Friendly Mobile Checklist) */}
      <Modal
        open={Boolean(activeShipment)}
        onClose={() => setActiveShipment(null)}
        title={`Konfirmasi Terima ${activeShipment?.shipmentNo || ''}`}
        subtitle={
          activeShipment
            ? `Surat Jalan ${activeShipment.suratJalanNo} -> ${activeShipment.toWarehouseName}`
            : undefined
        }
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleConfirmReceive} className="space-y-4 text-xs">
          {formError && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-700">
              {formError}
            </div>
          )}

          {doLines.length === 0 ? (
            <div className="p-6 text-center text-slate-500 border border-slate-200 rounded-lg">
              Memuat rincian muatan pengiriman...
            </div>
          ) : (
            <div className="space-y-3">
              {doLines.map((line) => {
                const rcv = receivedMap[line.id] ?? line.allocatedQty;
                const dmg = damagedMap[line.id] ?? 0;
                const shortage = Math.max(0, line.allocatedQty - rcv - dmg);

                return (
                  <div key={line.id} className="p-3.5 border border-slate-200 rounded-xl space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-semibold text-sm text-slate-900">{line.itemName}</div>
                        <div className="font-mono text-[11px] text-[#0F4C81]">{line.sku}</div>
                      </div>
                      <div className="text-right font-mono tabular-nums">
                        <div className="text-slate-500">Dikirim</div>
                        <div className="font-bold text-slate-900">
                          {line.allocatedQty} {line.unit}
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">
                          Diterima Kondisi Baik
                        </label>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              setReceivedMap((p) => ({
                                ...p,
                                [line.id]: Math.max(0, rcv - 1),
                              }))
                            }
                            className="min-h-[44px] min-w-[44px] flex items-center justify-center border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                          >
                            <Minus className="w-4 h-4" />
                          </button>
                          <input
                            type="number"
                            min={0}
                            max={line.allocatedQty - dmg}
                            value={rcv}
                            onChange={(e) => {
                              const next = Math.min(
                                line.allocatedQty - dmg,
                                Math.max(0, Math.floor(Number(e.target.value) || 0))
                              );
                              setReceivedMap((p) => ({ ...p, [line.id]: next }));
                            }}
                            className="w-full min-h-[44px] text-center font-mono font-bold text-emerald-700 border border-slate-200 rounded-lg"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setReceivedMap((p) => ({
                                ...p,
                                [line.id]: Math.min(line.allocatedQty - dmg, rcv + 1),
                              }))
                            }
                            className="min-h-[44px] min-w-[44px] flex items-center justify-center border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                          >
                            <Plus className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">
                          Rusak / Cacat Transit
                        </label>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              setDamagedMap((p) => ({
                                ...p,
                                [line.id]: Math.max(0, dmg - 1),
                              }))
                            }
                            className="min-h-[44px] min-w-[44px] flex items-center justify-center border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                          >
                            <Minus className="w-4 h-4" />
                          </button>
                          <input
                            type="number"
                            min={0}
                            max={line.allocatedQty - rcv}
                            value={dmg}
                            onChange={(e) => {
                              const next = Math.min(
                                line.allocatedQty - rcv,
                                Math.max(0, Math.floor(Number(e.target.value) || 0))
                              );
                              setDamagedMap((p) => ({ ...p, [line.id]: next }));
                            }}
                            className="w-full min-h-[44px] text-center font-mono font-bold text-red-700 border border-slate-200 rounded-lg"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setDamagedMap((p) => ({
                                ...p,
                                [line.id]: Math.min(line.allocatedQty - rcv, dmg + 1),
                              }))
                            }
                            className="min-h-[44px] min-w-[44px] flex items-center justify-center border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                          >
                            <Plus className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    </div>

                    {(shortage > 0 || dmg > 0) && (
                      <div className="text-[11px] font-mono text-amber-700">
                        Selisih tercatat: {shortage} kurang · {dmg} rusak
                      </div>
                    )}

                    <input
                      value={condMap[line.id] || ''}
                      onChange={(e) =>
                        setCondMap((p) => ({ ...p, [line.id]: e.target.value }))
                      }
                      placeholder="Catatan kondisi fisik item ini (opsional)..."
                      className="w-full h-9 px-3 border border-slate-200 rounded-lg text-xs"
                    />
                  </div>
                );
              })}
            </div>
          )}

          {hasDiscrepancy && (
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-amber-800 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                Terdapat selisih atau barang rusak. Sistem akan menerbitkan Discrepancy Report otomatis pada dokumen penerimaan ini.
              </span>
            </div>
          )}

          <div>
            <label className="block font-medium text-slate-700 mb-1">
              Berita Acara / Catatan Discrepancy {hasDiscrepancy ? '(Wajib)' : '(Opsional)'}
            </label>
            <input
              required={hasDiscrepancy}
              value={discrepancyNotes}
              onChange={(e) => setDiscrepancyNotes(e.target.value)}
              placeholder={
                hasDiscrepancy
                  ? 'Jelaskan unit yang kurang atau kerusakan kemasan/perangkat...'
                  : 'Contoh: Segel utuh, seluruh barang diterima dalam kondisi baik'
              }
              className="w-full h-9 px-3 border border-slate-200 rounded-lg"
            />
          </div>

          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setActiveShipment(null)}
              className="min-h-[44px] px-4 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving || doLines.length === 0}
              className="min-h-[44px] px-5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Menyimpan...' : 'Simpan Bukti Terima & Tambah Saldo'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Receipt History Detail Drawer */}
      <DetailDrawer
        open={Boolean(selectedReceipt)}
        onClose={() => setSelectedReceipt(null)}
        title={selectedReceipt?.receiptNo || ''}
        subtitle={
          selectedReceipt
            ? `${selectedReceipt.warehouseName} · Ref: ${selectedReceipt.sourceRefNo}`
            : undefined
        }
      >
        {selectedReceipt && (
          <div className="space-y-4 text-xs">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <StatusText status={selectedReceipt.status} />
              <span className="font-mono text-[11px] text-slate-400">
                {formatTimestamp(selectedReceipt.createdAt)}
              </span>
            </div>

            {selectedReceipt.discrepancyNotes && (
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-amber-800">
                <div className="font-semibold">Berita Acara Discrepancy:</div>
                <div className="mt-0.5">{selectedReceipt.discrepancyNotes}</div>
              </div>
            )}

            <div className="border border-slate-200 rounded-lg divide-y divide-slate-100">
              {receiptItems.map((line) => (
                <div key={line.id} className="p-2.5 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-medium text-slate-900 truncate">{line.itemName}</div>
                      <div className="font-mono text-[11px] text-[#0F4C81]">{line.sku}</div>
                    </div>
                    <div className="text-right font-mono tabular-nums shrink-0">
                      <div className="font-semibold text-emerald-700">
                        Baik: {line.receivedQty}/{line.expectedQty} {line.unit}
                      </div>
                      {line.damagedQty > 0 && (
                        <div className="text-[11px] text-red-700">Rusak: {line.damagedQty}</div>
                      )}
                    </div>
                  </div>
                  {line.conditionNotes && (
                    <div className="text-[11px] text-slate-500">{line.conditionNotes}</div>
                  )}
                </div>
              ))}
            </div>

            <div className="text-[11px] text-slate-500 flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
              <span>Dikonfirmasi oleh {selectedReceipt.receivedByEmail}</span>
            </div>
          </div>
        )}
      </DetailDrawer>
    </div>
  );
};
