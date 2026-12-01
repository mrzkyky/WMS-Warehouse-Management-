import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Eye,
  PackageCheck,
  PackagePlus,
  Plus,
  Search,
  Trash2,
  Warehouse as WarehouseIcon,
} from 'lucide-react';
import {
  GoodsReceipt,
  GoodsReceiptItem,
  ItemMaster,
  NavModuleId,
  Shipment,
  UserProfile,
  Warehouse,
  WarehouseLocation,
} from '../../types/wms';
import {
  addShipmentTrackingEvent,
  confirmWarehouseInboundReceiving,
  subscribeGoodsReceiptItems,
} from '../../services/wmsService';
import { Modal } from '../Modal';
import { DetailDrawer } from '../DetailDrawer';
import { StatusText } from '../StatusText';
import { formatTimestamp } from './NationalDashboard';

interface ReceivingDockViewProps {
  profile: UserProfile;
  isAdmin: boolean;
  canOperateStock: boolean;
  warehouses: Warehouse[];
  locations: WarehouseLocation[];
  items: ItemMaster[];
  shipments: Shipment[];
  goodsReceipts: GoodsReceipt[];
  onNavigate: (id: NavModuleId) => void;
}

interface InboundDraftLine {
  key: string;
  itemId: string;
  expectedQty: string;
  receivedQty: string;
  damagedQty: string;
  conditionNotes: string;
}

export const ReceivingDockView: React.FC<ReceivingDockViewProps> = ({
  profile,
  isAdmin,
  canOperateStock,
  warehouses,
  locations,
  items,
  shipments,
  goodsReceipts,
  onNavigate,
}) => {
  const [tab, setTab] = useState<'inbound' | 'arrivals'>('inbound');
  const [search, setSearch] = useState('');

  // Inbound Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [whId, setWhId] = useState('');
  const [locationCode, setLocationCode] = useState('ZONE-A');
  const [sourceRefNo, setSourceRefNo] = useState('');
  const [draftLines, setDraftLines] = useState<InboundDraftLine[]>([]);
  const [discrepancyNotes, setDiscrepancyNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Detail Drawer
  const [selectedReceipt, setSelectedReceipt] = useState<GoodsReceipt | null>(null);
  const [receiptItems, setReceiptItems] = useState<GoodsReceiptItem[]>([]);
  const [dockBusyId, setDockBusyId] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedReceipt) {
      setReceiptItems([]);
      return;
    }
    const unsub = subscribeGoodsReceiptItems(selectedReceipt.id, setReceiptItems);
    return () => unsub();
  }, [selectedReceipt?.id]);

  const scopedWarehouses = useMemo(
    () => warehouses.filter((w) => isAdmin || w.branchId === profile.branchId),
    [warehouses, isAdmin, profile.branchId]
  );

  const warehouseBins = useMemo(
    () => locations.filter((l) => l.warehouseId === whId),
    [locations, whId]
  );

  const inboundReceipts = useMemo(() => {
    const q = search.toLowerCase();
    return goodsReceipts.filter((gr) => {
      if (gr.receiptType !== 'WAREHOUSE_INBOUND') return false;
      if (!isAdmin && gr.branchId !== profile.branchId) return false;
      if (!q) return true;
      return (
        gr.receiptNo.toLowerCase().includes(q) ||
        gr.sourceRefNo.toLowerCase().includes(q) ||
        gr.warehouseName.toLowerCase().includes(q)
      );
    });
  }, [goodsReceipts, isAdmin, profile.branchId, search]);

  const incomingShipments = useMemo(() => {
    return shipments.filter(
      (s) =>
        ['DISPATCHED', 'IN_TRANSIT', 'ARRIVED'].includes(s.status) &&
        (isAdmin || s.toBranchId === profile.branchId)
    );
  }, [shipments, isAdmin, profile.branchId]);

  const kpis = useMemo(() => {
    const scopedAll = goodsReceipts.filter(
      (g) => isAdmin || g.branchId === profile.branchId
    );
    return {
      inboundCount: scopedAll.filter((g) => g.receiptType === 'WAREHOUSE_INBOUND').length,
      arrivalsCount: incomingShipments.length,
      receivedOk: scopedAll.filter((g) => g.status === 'RECEIVED').length,
      discrepancy: scopedAll.filter((g) => g.status === 'DISCREPANCY_REPORTED').length,
    };
  }, [goodsReceipts, incomingShipments.length, isAdmin, profile.branchId]);

  const openInboundModal = () => {
    const defaultWh = scopedWarehouses[0]?.id || warehouses[0]?.id || '';
    const firstBin = locations.find((l) => l.warehouseId === defaultWh)?.locationCode || 'ZONE-A';
    const firstItem = items[0];
    setWhId(defaultWh);
    setLocationCode(firstBin);
    setSourceRefNo(`PO-${new Date().getFullYear()}-${Date.now().toString().slice(-4)}`);
    setDiscrepancyNotes('');
    setDraftLines(
      firstItem
        ? [
            {
              key: `inb_${Date.now()}`,
              itemId: firstItem.id,
              expectedQty: '10',
              receivedQty: '10',
              damagedQty: '0',
              conditionNotes: '',
            },
          ]
        : []
    );
    setFormError(null);
    setModalOpen(true);
  };

  const addDraftLine = () => {
    const used = new Set(draftLines.map((l) => l.itemId));
    const nextItem = items.find((i) => !used.has(i.id)) || items[0];
    if (!nextItem) return;
    setDraftLines((prev) => [
      ...prev,
      {
        key: `inb_${Date.now()}_${prev.length}`,
        itemId: nextItem.id,
        expectedQty: '5',
        receivedQty: '5',
        damagedQty: '0',
        conditionNotes: '',
      },
    ]);
  };

  const modalHasDiscrepancy = useMemo(() => {
    return draftLines.some((row) => {
      const exp = Math.floor(Number(row.expectedQty) || 0);
      const rcv = Math.floor(Number(row.receivedQty) || 0);
      const dmg = Math.floor(Number(row.damagedQty) || 0);
      return rcv < exp || dmg > 0;
    });
  }, [draftLines]);

  const handleConfirmInbound = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetWh = warehouses.find((w) => w.id === whId);
    if (!targetWh) {
      setFormError('Pilih gudang penerima terlebih dahulu.');
      return;
    }
    if (draftLines.length === 0) {
      setFormError('Tambahkan minimal 1 SKU.');
      return;
    }

    const prepared: Array<{
      item: ItemMaster;
      expectedQty: number;
      receivedQty: number;
      damagedQty: number;
      conditionNotes?: string;
    }> = [];
    const seen = new Set<string>();
    for (const row of draftLines) {
      const itm = items.find((i) => i.id === row.itemId);
      if (!itm) {
        setFormError('SKU tidak valid.');
        return;
      }
      if (seen.has(itm.id)) {
        setFormError(`SKU ${itm.sku} tidak boleh duplikat.`);
        return;
      }
      seen.add(itm.id);
      const exp = Math.floor(Number(row.expectedQty));
      const rcv = Math.floor(Number(row.receivedQty));
      const dmg = Math.floor(Number(row.damagedQty));
      if (!Number.isFinite(exp) || exp < 1 || rcv < 0 || dmg < 0 || rcv + dmg > exp) {
        setFormError(
          `Kuantitas terima + rusak untuk ${itm.sku} tidak boleh melebihi jumlah PO (${exp}).`
        );
        return;
      }
      prepared.push({
        item: itm,
        expectedQty: exp,
        receivedQty: rcv,
        damagedQty: dmg,
        conditionNotes: row.conditionNotes,
      });
    }

    setSaving(true);
    setFormError(null);
    try {
      await confirmWarehouseInboundReceiving({
        warehouse: targetWh,
        sourceRefNo,
        locationCode,
        lines: prepared,
        discrepancyNotes,
        actor: profile,
      });
      setModalOpen(false);
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Gagal mencatat penerimaan dermaga.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleMarkArrived = async (shp: Shipment) => {
    setDockBusyId(shp.id);
    setBannerError(null);
    try {
      await addShipmentTrackingEvent({
        shipment: shp,
        eventType: 'ARRIVED',
        location: shp.toWarehouseName,
        description: `Armada tiba di dermaga ${shp.toWarehouseName} untuk inspeksi & bongkar muat`,
        actor: profile,
      });
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Gagal menandai kedatangan armada.');
    } finally {
      setDockBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Dokumen Inbound Dermaga</div>
          <div className="mt-1 font-display text-lg font-bold text-slate-900 tabular-nums">
            {kpis.inboundCount}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Armada Masuk Menunggu Dock</div>
          <div className="mt-1 font-display text-lg font-bold text-[#0F4C81] tabular-nums">
            {kpis.arrivalsCount}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Penerimaan Lengkap</div>
          <div className="mt-1 font-display text-lg font-bold text-emerald-700 tabular-nums">
            {kpis.receivedOk}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Discrepancy Dilaporkan</div>
          <div className="mt-1 font-display text-lg font-bold text-amber-700 tabular-nums">
            {kpis.discrepancy}
          </div>
        </div>
      </div>

      {bannerError && (
        <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700">
          {bannerError}
        </div>
      )}

      {/* Tabs & Primary CTA */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setTab('inbound')}
            className={`min-h-[38px] px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
              tab === 'inbound'
                ? 'bg-[#0F4C81] text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            Penerimaan Inbound PO / Put-Away
          </button>
          <button
            type="button"
            onClick={() => setTab('arrivals')}
            className={`min-h-[38px] px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
              tab === 'arrivals'
                ? 'bg-[#0F4C81] text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            Kedatangan Armada Antar-Gudang ({incomingShipments.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {tab === 'inbound' && (
            <div className="relative min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari No. RCV, PO, atau gudang..."
                className="w-full h-9 pl-9 pr-3 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
              />
            </div>
          )}

          {canOperateStock && (
            <button
              type="button"
              onClick={openInboundModal}
              disabled={scopedWarehouses.length === 0 || items.length === 0}
              className="min-h-[38px] inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-white bg-[#0F4C81] hover:bg-[#0B3A63] disabled:opacity-50 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
            >
              <PackagePlus className="w-3.5 h-3.5" />
              <span>Catat Penerimaan PO &amp; Put-Away</span>
            </button>
          )}
        </div>
      </div>

      {tab === 'inbound' ? (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                  <th className="py-2.5 px-4">No. Receiving &amp; Waktu</th>
                  <th className="py-2.5 px-4">Ref. PO / Dokumen</th>
                  <th className="py-2.5 px-4">Gudang Tujuan</th>
                  <th className="py-2.5 px-4 text-right">Diterima / Target</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4 text-right">Detail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {inboundReceipts.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-slate-500">
                      Belum ada pencatatan inbound PO di dermaga gudang.
                    </td>
                  </tr>
                ) : (
                  inboundReceipts.map((gr) => (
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
                      <td className="py-3 px-4 font-mono text-slate-700">{gr.sourceRefNo}</td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">{gr.warehouseName}</div>
                        <div className="text-[11px] text-slate-400">{gr.receivedByEmail}</div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        <div className="font-semibold text-slate-900">
                          {gr.totalReceivedQty} / {gr.totalExpectedQty}
                        </div>
                        {gr.totalDamagedQty > 0 && (
                          <div className="text-[11px] text-amber-700">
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
                          <span>Rincian</span>
                        </button>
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
          {incomingShipments.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500">
              Tidak ada armada antar-gudang yang sedang menuju dermaga gudang Anda.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {incomingShipments.map((shp) => (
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
                    <div className="flex items-center gap-1.5 font-medium text-slate-900">
                      <span>{shp.fromWarehouseName}</span>
                      <ArrowRight className="w-3 h-3 text-slate-400" />
                      <span>{shp.toWarehouseName}</span>
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Ekspedisi: {shp.carrierName} · Resi: <span className="font-mono">{shp.trackingNo}</span> · {shp.totalQty} unit
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {canOperateStock && shp.status !== 'ARRIVED' && (
                      <button
                        type="button"
                        disabled={dockBusyId === shp.id}
                        onClick={() => handleMarkArrived(shp)}
                        className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#0F4C81] border border-[#0F4C81] hover:bg-sky-50 rounded-lg cursor-pointer"
                      >
                        <WarehouseIcon className="w-3.5 h-3.5" />
                        <span>
                          {dockBusyId === shp.id ? 'Menyimpan...' : 'Tandai Tiba di Dermaga'}
                        </span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => onNavigate('goods-receiving')}
                      className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg cursor-pointer"
                    >
                      <PackageCheck className="w-3.5 h-3.5" />
                      <span>Konfirmasi di Goods Receiving</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Inbound PO Receiving Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Penerimaan Fisik Dermaga & Put-Away"
        subtitle="Barang diterima baik otomatis masuk ke saldo gudang melalui ledger STOCK_IN"
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleConfirmInbound} className="space-y-4 text-xs">
          {formError && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-700">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Gudang Penerima</label>
              <select
                required
                value={whId}
                onChange={(e) => setWhId(e.target.value)}
                className="w-full h-9 px-3 border border-slate-200 rounded-lg bg-white"
              >
                {scopedWarehouses.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.code} — {w.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">No. PO / Surat Jalan</label>
              <input
                required
                value={sourceRefNo}
                onChange={(e) => setSourceRefNo(e.target.value)}
                className="w-full h-9 px-3 font-mono border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Lokasi Bin Put-Away</label>
              <input
                required
                list="dock_bins"
                value={locationCode}
                onChange={(e) => setLocationCode(e.target.value)}
                className="w-full h-9 px-3 font-mono border border-slate-200 rounded-lg"
              />
              <datalist id="dock_bins">
                {warehouseBins.map((b) => (
                  <option key={b.id} value={b.locationCode} />
                ))}
              </datalist>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="font-semibold text-slate-800">Inspeksi Kuantitas Barang</label>
              <button
                type="button"
                onClick={addDraftLine}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-[#0F4C81] border border-slate-200 hover:bg-sky-50 rounded-md cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                <span>Tambah SKU</span>
              </button>
            </div>

            <div className="border border-slate-200 rounded-lg divide-y divide-slate-100">
              {draftLines.map((row) => (
                <div key={row.key} className="p-2.5 space-y-2">
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                    <div className="sm:col-span-5">
                      <select
                        value={row.itemId}
                        onChange={(e) =>
                          setDraftLines((p) =>
                            p.map((l) => (l.key === row.key ? { ...l, itemId: e.target.value } : l))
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
                      <label className="block text-[10px] text-slate-400">Target PO</label>
                      <input
                        type="number"
                        min={1}
                        value={row.expectedQty}
                        onChange={(e) =>
                          setDraftLines((p) =>
                            p.map((l) =>
                              l.key === row.key ? { ...l, expectedQty: e.target.value } : l
                            )
                          )
                        }
                        className="w-full h-8 px-2 text-right font-mono border border-slate-200 rounded-md"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-[10px] text-slate-400">Baik</label>
                      <input
                        type="number"
                        min={0}
                        value={row.receivedQty}
                        onChange={(e) =>
                          setDraftLines((p) =>
                            p.map((l) =>
                              l.key === row.key ? { ...l, receivedQty: e.target.value } : l
                            )
                          )
                        }
                        className="w-full h-8 px-2 text-right font-mono border border-slate-200 rounded-md"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-[10px] text-slate-400">Rusak</label>
                      <input
                        type="number"
                        min={0}
                        value={row.damagedQty}
                        onChange={(e) =>
                          setDraftLines((p) =>
                            p.map((l) =>
                              l.key === row.key ? { ...l, damagedQty: e.target.value } : l
                            )
                          )
                        }
                        className="w-full h-8 px-2 text-right font-mono border border-slate-200 rounded-md"
                      />
                    </div>
                    <div className="sm:col-span-1 flex justify-end pt-3">
                      <button
                        type="button"
                        disabled={draftLines.length <= 1}
                        onClick={() =>
                          setDraftLines((p) => p.filter((l) => l.key !== row.key))
                        }
                        className="p-1.5 text-slate-400 hover:text-red-600 disabled:opacity-30 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {modalHasDiscrepancy && (
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-amber-800 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                Selisih / kerusakan terdeteksi. Sistem akan menerbitkan Discrepancy Report otomatis; isi catatan inspeksi di bawah.
              </span>
            </div>
          )}

          <div>
            <label className="block font-medium text-slate-700 mb-1">
              Catatan Inspeksi / Discrepancy {modalHasDiscrepancy ? '(Wajib)' : '(Opsional)'}
            </label>
            <input
              required={modalHasDiscrepancy}
              value={discrepancyNotes}
              onChange={(e) => setDiscrepancyNotes(e.target.value)}
              placeholder="Hasil inspeksi fisik segel, kemasan, atau rincian selisih..."
              className="w-full h-9 px-3 border border-slate-200 rounded-lg"
            />
          </div>

          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#0F4C81] hover:bg-[#0B3A63] rounded-lg disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Menyimpan...' : 'Konfirmasi Put-Away & Catat Ledger'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Receipt Detail Drawer */}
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
                <div className="font-semibold">Catatan Discrepancy:</div>
                <div className="mt-0.5">{selectedReceipt.discrepancyNotes}</div>
              </div>
            )}

            <div className="border border-slate-200 rounded-lg divide-y divide-slate-100">
              {receiptItems.map((line) => (
                <div key={line.id} className="p-2.5 flex items-center justify-between gap-2">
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
              ))}
            </div>

            <div className="text-[11px] text-slate-500 flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
              <span>Diterima oleh {selectedReceipt.receivedByEmail}</span>
            </div>
          </div>
        )}
      </DetailDrawer>
    </div>
  );
};
