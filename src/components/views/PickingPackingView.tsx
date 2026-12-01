import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ClipboardCheck,
  MapPin,
  Minus,
  PackageCheck,
  Play,
  Plus,
  Truck,
} from 'lucide-react';
import {
  DistributionItem,
  DistributionOrder,
  NavModuleId,
  UserProfile,
  WarehouseLocation,
} from '../../types/wms';
import {
  completePackingOrder,
  startDistributionPicking,
  subscribeDistributionItems,
} from '../../services/wmsService';
import { StatusText } from '../StatusText';
import { formatTimestamp } from './NationalDashboard';

interface PickingPackingViewProps {
  profile: UserProfile;
  isAdmin: boolean;
  canOperateStock: boolean;
  locations: WarehouseLocation[];
  distributionOrders: DistributionOrder[];
  onNavigate: (id: NavModuleId) => void;
}

export const PickingPackingView: React.FC<PickingPackingViewProps> = ({
  profile,
  isAdmin,
  canOperateStock,
  locations,
  distributionOrders,
  onNavigate,
}) => {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [lines, setLines] = useState<DistributionItem[]>([]);
  const [pickedMap, setPickedMap] = useState<Record<string, number>>({});
  const [packedMap, setPackedMap] = useState<Record<string, number>>({});
  const [locMap, setLocMap] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const scopedOrders = useMemo(() => {
    return distributionOrders.filter((d) => {
      if (!isAdmin && d.fromBranchId !== profile.branchId) return false;
      return ['ISSUED', 'PICKING', 'PACKED'].includes(d.status);
    });
  }, [distributionOrders, isAdmin, profile.branchId]);

  const selectedOrder = useMemo(() => {
    if (!selectedId) return scopedOrders[0] || null;
    return scopedOrders.find((o) => o.id === selectedId) || scopedOrders[0] || null;
  }, [scopedOrders, selectedId]);

  useEffect(() => {
    if (!selectedOrder) {
      setLines([]);
      return;
    }
    const unsub = subscribeDistributionItems(selectedOrder.id, (rows) => {
      setLines(rows);
      const pMap: Record<string, number> = {};
      const pkMap: Record<string, number> = {};
      const lMap: Record<string, string> = {};
      rows.forEach((r) => {
        pMap[r.id] = r.pickedQty > 0 ? r.pickedQty : r.allocatedQty;
        pkMap[r.id] = r.packedQty > 0 ? r.packedQty : r.allocatedQty;
        lMap[r.id] = r.locationCode;
      });
      setPickedMap(pMap);
      setPackedMap(pkMap);
      setLocMap(lMap);
    });
    return () => unsub();
  }, [selectedOrder?.id]);

  const warehouseBins = useMemo(() => {
    if (!selectedOrder) return [];
    return locations.filter((l) => l.warehouseId === selectedOrder.fromWarehouseId);
  }, [locations, selectedOrder]);

  const handleStartPicking = async () => {
    if (!selectedOrder) return;
    setBusy(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await startDistributionPicking(selectedOrder, profile);
      setSuccessMsg(`Picking untuk ${selectedOrder.doNo} dimulai.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memulai picking.');
    } finally {
      setBusy(false);
    }
  };

  const handleFillAllExact = () => {
    const pMap: Record<string, number> = {};
    const pkMap: Record<string, number> = {};
    lines.forEach((l) => {
      pMap[l.id] = l.allocatedQty;
      pkMap[l.id] = l.allocatedQty;
    });
    setPickedMap(pMap);
    setPackedMap(pkMap);
  };

  const handleCompletePacking = async () => {
    if (!selectedOrder) return;
    setBusy(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const updates = lines.map((line) => ({
        line,
        locationCode: locMap[line.id] || line.locationCode,
        pickedQty: pickedMap[line.id] ?? line.allocatedQty,
        packedQty: packedMap[line.id] ?? line.allocatedQty,
      }));
      const packNo = await completePackingOrder({
        doOrder: selectedOrder,
        lineUpdates: updates,
        actor: profile,
      });
      setSuccessMsg(
        `Packing selesai! Packing List ${packNo} diterbitkan. Lanjutkan ke Shipment Tracking.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyelesaikan packing.');
    } finally {
      setBusy(false);
    }
  };

  const counts = useMemo(
    () => ({
      issued: scopedOrders.filter((o) => o.status === 'ISSUED').length,
      picking: scopedOrders.filter((o) => o.status === 'PICKING').length,
      packed: scopedOrders.filter((o) => o.status === 'PACKED').length,
    }),
    [scopedOrders]
  );

  return (
    <div className="space-y-5">
      {/* KPI Strip */}
      <div className="grid grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Siap Picking (DO Terbit)</div>
          <div className="mt-1 font-display text-lg font-bold text-amber-700 tabular-nums">
            {counts.issued}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Sedang Picking</div>
          <div className="mt-1 font-display text-lg font-bold text-[#0F4C81] tabular-nums">
            {counts.picking}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Siap Muat (Packed)</div>
          <div className="mt-1 font-display text-lg font-bold text-emerald-700 tabular-nums">
            {counts.packed}
          </div>
        </div>
      </div>

      {errorMsg && (
        <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700">
          {errorMsg}
        </div>
      )}
      {successMsg && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800 flex items-center justify-between gap-3">
          <span>{successMsg}</span>
          <button
            type="button"
            onClick={() => onNavigate('shipment-tracking')}
            className="font-semibold underline shrink-0 cursor-pointer"
          >
            Buka Shipment Tracking →
          </button>
        </div>
      )}

      {scopedOrders.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
          <p className="text-xs text-slate-500">
            Tidak ada antrean DO yang menunggu Picking &amp; Packing saat ini.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('distribution-orders')}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#0F4C81] border border-slate-200 hover:bg-sky-50 rounded-lg cursor-pointer"
          >
            <span>Lihat Distribution Orders</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left Queue */}
          <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-700">
              Antrean Gudang ({scopedOrders.length})
            </div>
            <div className="divide-y divide-slate-100">
              {scopedOrders.map((order) => {
                const isSelected = selectedOrder?.id === order.id;
                return (
                  <button
                    key={order.id}
                    type="button"
                    onClick={() => {
                      setSelectedId(order.id);
                      setErrorMsg(null);
                      setSuccessMsg(null);
                    }}
                    className={`w-full text-left px-4 py-3 transition-colors cursor-pointer ${
                      isSelected ? 'bg-sky-50/70' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-semibold text-[#0F4C81]">
                        {order.doNo}
                      </span>
                      <StatusText status={order.status} />
                    </div>
                    <div className="mt-1 text-xs font-medium text-slate-900 truncate">
                      {order.fromWarehouseName} → {order.toWarehouseName}
                    </div>
                    <div className="mt-0.5 text-[11px] font-mono text-slate-500 tabular-nums">
                      {order.totalLines} SKU · {order.totalQty} unit · {formatTimestamp(order.createdAt)}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right Picking & Packing Worksheet */}
          {selectedOrder && (
            <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200">
                <div>
                  <div className="flex items-center gap-2.5">
                    <h2 className="font-display text-base font-bold text-slate-900 font-mono">
                      {selectedOrder.doNo}
                    </h2>
                    <StatusText status={selectedOrder.status} />
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {selectedOrder.fromWarehouseName} → {selectedOrder.toWarehouseName} (SJ:{' '}
                    <span className="font-mono">{selectedOrder.suratJalanNo}</span>)
                  </p>
                  {selectedOrder.packingListNo && (
                    <p className="text-xs text-emerald-700 font-mono mt-0.5">
                      Packing List: {selectedOrder.packingListNo}
                    </p>
                  )}
                </div>

                {canOperateStock && (
                  <div className="flex flex-wrap items-center gap-2">
                    {selectedOrder.status === 'ISSUED' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={handleStartPicking}
                        className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0F4C81] border border-[#0F4C81] hover:bg-sky-50 rounded-lg cursor-pointer"
                      >
                        <Play className="w-3.5 h-3.5" />
                        <span>Mulai Picking</span>
                      </button>
                    )}

                    {['ISSUED', 'PICKING'].includes(selectedOrder.status) && (
                      <button
                        type="button"
                        onClick={handleFillAllExact}
                        className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
                      >
                        <ClipboardCheck className="w-3.5 h-3.5" />
                        <span>Cocokkan Penuh</span>
                      </button>
                    )}

                    {selectedOrder.status === 'PACKED' && (
                      <button
                        type="button"
                        onClick={() => onNavigate('shipment-tracking')}
                        className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F4C81] hover:bg-[#0B3A63] rounded-lg cursor-pointer"
                      >
                        <Truck className="w-3.5 h-3.5" />
                        <span>Berangkatkan Pengiriman</span>
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Line Items Picking Checklist */}
              <div className="space-y-3">
                {lines.map((line) => {
                  const picked = pickedMap[line.id] ?? line.allocatedQty;
                  const packed = packedMap[line.id] ?? line.allocatedQty;
                  const locked = selectedOrder.status === 'PACKED' || !canOperateStock;

                  return (
                    <div
                      key={line.id}
                      className="p-3.5 border border-slate-200 rounded-xl space-y-3"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div>
                          <div className="font-medium text-sm text-slate-900">{line.itemName}</div>
                          <div className="font-mono text-xs text-[#0F4C81]">{line.sku}</div>
                        </div>
                        <div className="text-xs font-mono tabular-nums text-slate-700">
                          Alokasi DO:{' '}
                          <strong className="text-slate-900">
                            {line.allocatedQty} {line.unit}
                          </strong>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                        <div>
                          <label className="flex items-center gap-1 text-[11px] font-medium text-slate-600 mb-1">
                            <MapPin className="w-3 h-3" />
                            <span>Lokasi Bin Rak</span>
                          </label>
                          <input
                            type="text"
                            disabled={locked}
                            list={`bins_${selectedOrder.id}`}
                            value={locMap[line.id] ?? line.locationCode}
                            onChange={(e) =>
                              setLocMap((p) => ({ ...p, [line.id]: e.target.value }))
                            }
                            className="w-full min-h-[40px] px-2.5 font-mono border border-slate-200 rounded-lg disabled:bg-slate-50"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-medium text-slate-600 mb-1">
                            Qty Diambil (Picked)
                          </label>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              disabled={locked || picked <= 0}
                              onClick={() =>
                                setPickedMap((p) => ({
                                  ...p,
                                  [line.id]: Math.max(0, picked - 1),
                                }))
                              }
                              className="min-h-[44px] min-w-[44px] flex items-center justify-center border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <input
                              type="number"
                              disabled={locked}
                              min={0}
                              max={line.allocatedQty}
                              value={picked}
                              onChange={(e) =>
                                setPickedMap((p) => ({
                                  ...p,
                                  [line.id]: Math.min(
                                    line.allocatedQty,
                                    Math.max(0, Math.floor(Number(e.target.value) || 0))
                                  ),
                                }))
                              }
                              className="w-full min-h-[44px] text-center font-mono font-semibold border border-slate-200 rounded-lg disabled:bg-slate-50"
                            />
                            <button
                              type="button"
                              disabled={locked || picked >= line.allocatedQty}
                              onClick={() =>
                                setPickedMap((p) => ({
                                  ...p,
                                  [line.id]: Math.min(line.allocatedQty, picked + 1),
                                }))
                              }
                              className="min-h-[44px] min-w-[44px] flex items-center justify-center border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        <div>
                          <label className="block text-[11px] font-medium text-slate-600 mb-1">
                            Qty Dikemas (Packed)
                          </label>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              disabled={locked || packed <= 0}
                              onClick={() =>
                                setPackedMap((p) => ({
                                  ...p,
                                  [line.id]: Math.max(0, packed - 1),
                                }))
                              }
                              className="min-h-[44px] min-w-[44px] flex items-center justify-center border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <input
                              type="number"
                              disabled={locked}
                              min={0}
                              max={picked}
                              value={packed}
                              onChange={(e) =>
                                setPackedMap((p) => ({
                                  ...p,
                                  [line.id]: Math.min(
                                    picked,
                                    Math.max(0, Math.floor(Number(e.target.value) || 0))
                                  ),
                                }))
                              }
                              className="w-full min-h-[44px] text-center font-mono font-semibold border border-slate-200 rounded-lg disabled:bg-slate-50"
                            />
                            <button
                              type="button"
                              disabled={locked || packed >= picked}
                              onClick={() =>
                                setPackedMap((p) => ({
                                  ...p,
                                  [line.id]: Math.min(picked, packed + 1),
                                }))
                              }
                              className="min-h-[44px] min-w-[44px] flex items-center justify-center border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
                <datalist id={`bins_${selectedOrder.id}`}>
                  {warehouseBins.map((b) => (
                    <option key={b.id} value={b.locationCode} />
                  ))}
                </datalist>
              </div>

              {canOperateStock && ['ISSUED', 'PICKING'].includes(selectedOrder.status) && (
                <div className="pt-2 flex justify-end">
                  <button
                    type="button"
                    disabled={busy || lines.length === 0}
                    onClick={handleCompletePacking}
                    className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-lg cursor-pointer"
                  >
                    <PackageCheck className="w-4 h-4" />
                    <span>
                      {busy
                        ? 'Menyimpan...'
                        : 'Selesaikan Packing & Terbitkan Packing List'}
                    </span>
                  </button>
                </div>
              )}

              {selectedOrder.status === 'PACKED' && (
                <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>
                    Barang selesai dikemas ({selectedOrder.packingListNo}) dan siap diberangkatkan melalui menu Shipment Tracking.
                  </span>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
