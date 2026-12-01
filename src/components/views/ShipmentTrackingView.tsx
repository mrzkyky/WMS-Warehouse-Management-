import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Compass,
  MapPin,
  PackageCheck,
  Search,
  Send,
  Truck,
} from 'lucide-react';
import {
  DistributionOrder,
  NavModuleId,
  Shipment,
  ShipmentEvent,
  UserProfile,
} from '../../types/wms';
import {
  addShipmentTrackingEvent,
  dispatchShipment,
  subscribeShipmentEvents,
} from '../../services/wmsService';
import { Modal } from '../Modal';
import { DetailDrawer } from '../DetailDrawer';
import { StatusText } from '../StatusText';
import { formatTimestamp } from './NationalDashboard';

interface ShipmentTrackingViewProps {
  profile: UserProfile;
  isAdmin: boolean;
  canOperateStock: boolean;
  distributionOrders: DistributionOrder[];
  shipments: Shipment[];
  onNavigate: (id: NavModuleId) => void;
}

export const ShipmentTrackingView: React.FC<ShipmentTrackingViewProps> = ({
  profile,
  isAdmin,
  canOperateStock,
  distributionOrders,
  shipments,
  onNavigate,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');

  // Dispatch Modal
  const [dispatchOpen, setDispatchOpen] = useState(false);
  const [dispatchDo, setDispatchDo] = useState<DistributionOrder | null>(null);
  const [carrierName, setCarrierName] = useState('Armada Logistik Internal Pusat');
  const [trackingNo, setTrackingNo] = useState('');
  const [driverName, setDriverName] = useState('');
  const [vehiclePlate, setVehiclePlate] = useState('');
  const [estimatedArrival, setEstimatedArrival] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Tracking Drawer
  const [selectedShipment, setSelectedShipment] = useState<Shipment | null>(null);
  const [events, setEvents] = useState<ShipmentEvent[]>([]);
  const [eventType, setEventType] = useState<'IN_TRANSIT' | 'ARRIVED' | 'ISSUE_REPORTED'>('IN_TRANSIT');
  const [checkpointLocation, setCheckpointLocation] = useState('');
  const [checkpointDesc, setCheckpointDesc] = useState('');
  const [eventBusy, setEventBusy] = useState(false);
  const [eventError, setEventError] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedShipment) {
      setEvents([]);
      return;
    }
    const unsub = subscribeShipmentEvents(selectedShipment.id, setEvents);
    return () => unsub();
  }, [selectedShipment?.id]);

  const liveSelectedShipment = useMemo(() => {
    if (!selectedShipment) return null;
    return shipments.find((s) => s.id === selectedShipment.id) || selectedShipment;
  }, [selectedShipment, shipments]);

  const readyToDispatchOrders = useMemo(() => {
    return distributionOrders.filter(
      (d) =>
        ['PACKED', 'PICKING', 'ISSUED'].includes(d.status) &&
        (isAdmin || d.fromBranchId === profile.branchId)
    );
  }, [distributionOrders, isAdmin, profile.branchId]);

  const packedOrders = useMemo(
    () => readyToDispatchOrders.filter((d) => d.status === 'PACKED'),
    [readyToDispatchOrders]
  );

  const scopedShipments = useMemo(() => {
    const q = search.toLowerCase();
    return shipments.filter((s) => {
      if (!isAdmin && s.fromBranchId !== profile.branchId && s.toBranchId !== profile.branchId) {
        return false;
      }
      if (statusFilter !== 'ALL' && s.status !== statusFilter) return false;
      if (!q) return true;
      return (
        s.shipmentNo.toLowerCase().includes(q) ||
        s.trackingNo.toLowerCase().includes(q) ||
        s.doNo.toLowerCase().includes(q) ||
        s.carrierName.toLowerCase().includes(q) ||
        s.toWarehouseName.toLowerCase().includes(q) ||
        s.toBranchName.toLowerCase().includes(q)
      );
    });
  }, [shipments, isAdmin, profile.branchId, statusFilter, search]);

  const kpis = useMemo(() => {
    const base = shipments.filter(
      (s) => isAdmin || s.fromBranchId === profile.branchId || s.toBranchId === profile.branchId
    );
    return {
      readyPacked: packedOrders.length,
      inTransit: base.filter((s) => ['DISPATCHED', 'IN_TRANSIT'].includes(s.status)).length,
      arrived: base.filter((s) => s.status === 'ARRIVED').length,
      delivered: base.filter((s) => s.status === 'DELIVERED').length,
    };
  }, [shipments, packedOrders.length, isAdmin, profile.branchId]);

  const openDispatchModal = (order: DistributionOrder) => {
    setDispatchDo(order);
    setCarrierName('Armada Logistik Internal Pusat');
    setTrackingNo(`RESI-${Date.now().toString().slice(-6)}`);
    setDriverName('');
    setVehiclePlate('');
    const etaDate = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
    setEstimatedArrival(etaDate);
    setFormError(null);
    setDispatchOpen(true);
  };

  const handleDispatchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dispatchDo) return;
    setSaving(true);
    setFormError(null);
    try {
      await dispatchShipment({
        doOrder: dispatchDo,
        carrierName,
        trackingNo,
        driverName,
        vehiclePlate,
        estimatedArrival,
        actor: profile,
      });
      setDispatchOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal memberangkatkan pengiriman.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!liveSelectedShipment) return;
    setEventBusy(true);
    setEventError(null);
    try {
      await addShipmentTrackingEvent({
        shipment: liveSelectedShipment,
        eventType,
        location: checkpointLocation,
        description: checkpointDesc,
        actor: profile,
      });
      setCheckpointLocation('');
      setCheckpointDesc('');
    } catch (err) {
      setEventError(err instanceof Error ? err.message : 'Gagal memperbarui timeline pengiriman.');
    } finally {
      setEventBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Siap Berangkat (Packed)</div>
          <div className="mt-1 font-display text-lg font-bold text-amber-700 tabular-nums">
            {kpis.readyPacked}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Sedang Dalam Perjalanan</div>
          <div className="mt-1 font-display text-lg font-bold text-[#0F4C81] tabular-nums">
            {kpis.inTransit}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Tiba di Tujuan</div>
          <div className="mt-1 font-display text-lg font-bold text-[#0F4C81] tabular-nums">
            {kpis.arrived}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Selesai Diterima Cabang</div>
          <div className="mt-1 font-display text-lg font-bold text-emerald-700 tabular-nums">
            {kpis.delivered}
          </div>
        </div>
      </div>

      {/* Ready to Dispatch Queue */}
      {canOperateStock && readyToDispatchOrders.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 bg-sky-50/50">
            <h2 className="font-display text-sm font-bold text-slate-900">
              Antrean DO Siap Dispatch ({readyToDispatchOrders.length})
            </h2>
            <p className="text-[11px] text-slate-600">
              Memberangkatkan DO akan mengurangi stok fisik &amp; reservasi pengirim melalui ledger TRANSFER_OUT.
            </p>
          </div>
          <div className="divide-y divide-slate-100">
            {readyToDispatchOrders.map((order) => (
              <div
                key={order.id}
                className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-semibold text-[#0F4C81]">{order.doNo}</span>
                    <StatusText status={order.status} />
                    {order.packingListNo && (
                      <span className="font-mono text-[11px] text-slate-500">
                        {order.packingListNo}
                      </span>
                    )}
                  </div>
                  <div className="font-medium text-slate-900">
                    {order.fromWarehouseName} → {order.toWarehouseName} ({order.toBranchName})
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 tabular-nums">
                    SJ: {order.suratJalanNo} · {order.totalQty} unit
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => openDispatchModal(order)}
                  className="min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0F4C81] hover:bg-[#0B3A63] rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Truck className="w-3.5 h-3.5" />
                  <span>Berangkatkan &amp; Input Resi</span>
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Search & Filter */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari No. Shipment, Resi, DO, ekspedisi, atau cabang..."
            className="w-full h-9 pl-9 pr-3 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
          />
        </div>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="h-9 px-3 text-xs border border-slate-200 rounded-lg bg-white text-slate-700"
        >
          <option value="ALL">Semua Status Pengiriman</option>
          <option value="DISPATCHED">Diberangkatkan</option>
          <option value="IN_TRANSIT">Dalam Pengiriman</option>
          <option value="ARRIVED">Tiba di Tujuan</option>
          <option value="DELIVERED">Diterima</option>
          <option value="ISSUE_REPORTED">Kendala Pengiriman</option>
        </select>
      </div>

      {/* Shipments Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                <th className="py-2.5 px-4">No. Shipment &amp; Resi</th>
                <th className="py-2.5 px-4">Ekspedisi &amp; Armada</th>
                <th className="py-2.5 px-4">Rute Pengiriman</th>
                <th className="py-2.5 px-4">ETA</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-4 text-right">Timeline</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {scopedShipments.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-500">
                    Belum ada pengiriman aktif. Berangkatkan DO yang telah selesai di-packing.
                  </td>
                </tr>
              ) : (
                scopedShipments.map((shp) => (
                  <tr
                    key={shp.id}
                    onClick={() => {
                      setEventError(null);
                      setSelectedShipment(shp);
                    }}
                    className="hover:bg-slate-50/80 cursor-pointer align-top"
                  >
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="font-mono font-semibold text-[#0F4C81]">{shp.shipmentNo}</div>
                      <div className="font-mono text-[11px] text-slate-700">Resi: {shp.trackingNo}</div>
                      <div className="font-mono text-[11px] text-slate-400">
                        {shp.doNo} · {formatTimestamp(shp.createdAt)}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-900">{shp.carrierName}</div>
                      {(shp.driverName || shp.vehiclePlate) && (
                        <div className="text-[11px] text-slate-500">
                          {shp.driverName || 'Sopir'} {shp.vehiclePlate ? `· ${shp.vehiclePlate}` : ''}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-1.5 text-slate-800">
                        <span>{shp.fromWarehouseName}</span>
                        <ArrowRight className="w-3 h-3 text-slate-400 shrink-0" />
                        <span className="font-medium text-slate-900">{shp.toWarehouseName}</span>
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {shp.toBranchName} · {shp.totalQty} unit
                      </div>
                    </td>
                    <td className="py-3 px-4 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                      {shp.estimatedArrival || '-'}
                    </td>
                    <td className="py-3 px-4">
                      <StatusText status={shp.status} />
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setEventError(null);
                          setSelectedShipment(shp);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-[#0F4C81] hover:bg-sky-50 rounded-md cursor-pointer"
                      >
                        <Compass className="w-3.5 h-3.5" />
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

      {/* Dispatch Modal */}
      <Modal
        open={dispatchOpen}
        onClose={() => setDispatchOpen(false)}
        title={`Dispatch Pengiriman ${dispatchDo?.doNo || ''}`}
        subtitle="Stok gudang pengirim akan dikurangi otomatis via ledger TRANSFER_OUT"
      >
        <form onSubmit={handleDispatchSubmit} className="space-y-4 text-xs">
          {formError && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-700">
              {formError}
            </div>
          )}

          {dispatchDo && (
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1">
              <div className="font-medium text-slate-900">
                {dispatchDo.fromWarehouseName} → {dispatchDo.toWarehouseName}
              </div>
              <div className="font-mono text-[11px] text-slate-500">
                SJ: {dispatchDo.suratJalanNo} · Total: {dispatchDo.totalQty} unit
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Ekspedisi / Kurir</label>
              <input
                required
                value={carrierName}
                onChange={(e) => setCarrierName(e.target.value)}
                placeholder="Contoh: Armada Internal / JNE Trucking"
                className="w-full h-9 px-3 border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Nomor Resi / Waybill</label>
              <input
                required
                value={trackingNo}
                onChange={(e) => setTrackingNo(e.target.value)}
                className="w-full h-9 px-3 font-mono border border-slate-200 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Nama Pengemudi</label>
              <input
                value={driverName}
                onChange={(e) => setDriverName(e.target.value)}
                placeholder="Opsional"
                className="w-full h-9 px-3 border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">No. Polisi Armada</label>
              <input
                value={vehiclePlate}
                onChange={(e) => setVehiclePlate(e.target.value)}
                placeholder="B 9120 KXT"
                className="w-full h-9 px-3 font-mono border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Estimasi Tiba (ETA)</label>
              <input
                type="date"
                value={estimatedArrival}
                onChange={(e) => setEstimatedArrival(e.target.value)}
                className="w-full h-9 px-3 font-mono border border-slate-200 rounded-lg"
              />
            </div>
          </div>

          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setDispatchOpen(false)}
              className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#0F4C81] hover:bg-[#0B3A63] rounded-lg disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Memberangkatkan...' : 'Konfirmasi Dispatch'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Shipment Timeline Drawer */}
      <DetailDrawer
        open={Boolean(liveSelectedShipment)}
        onClose={() => setSelectedShipment(null)}
        title={liveSelectedShipment?.shipmentNo || ''}
        subtitle={
          liveSelectedShipment
            ? `Resi ${liveSelectedShipment.trackingNo} · ${liveSelectedShipment.carrierName}`
            : undefined
        }
      >
        {liveSelectedShipment && (
          <div className="space-y-5 text-xs">
            {eventError && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-700">
                {eventError}
              </div>
            )}

            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <StatusText status={liveSelectedShipment.status} />
              <span className="font-mono text-[11px] text-slate-500">
                ETA: {liveSelectedShipment.estimatedArrival || '-'}
              </span>
            </div>

            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1">
              <div className="font-medium text-slate-900">
                {liveSelectedShipment.fromWarehouseName} → {liveSelectedShipment.toWarehouseName}
              </div>
              <div className="text-[11px] text-slate-500 font-mono">
                DO: {liveSelectedShipment.doNo} · SJ: {liveSelectedShipment.suratJalanNo}
              </div>
              {(liveSelectedShipment.driverName || liveSelectedShipment.vehiclePlate) && (
                <div className="text-[11px] text-slate-600">
                  Armada: {liveSelectedShipment.driverName || '-'} ({liveSelectedShipment.vehiclePlate || '-'})
                </div>
              )}
            </div>

            {/* Event Timeline */}
            <div>
              <h4 className="font-semibold text-slate-900 mb-2">Timeline Perjalanan Armada</h4>
              <div className="space-y-2.5">
                {events.map((ev) => (
                  <div key={ev.id} className="p-3 border border-slate-200 rounded-lg space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <StatusText status={ev.eventType} />
                      <span className="font-mono text-[11px] text-slate-400">
                        {formatTimestamp(ev.eventAt)}
                      </span>
                    </div>
                    <div className="font-medium text-slate-900 flex items-center gap-1">
                      <MapPin className="w-3 h-3 text-slate-400" />
                      <span>{ev.location}</span>
                    </div>
                    <div className="text-slate-600">{ev.description}</div>
                    <div className="text-[11px] font-mono text-slate-400">{ev.actorEmail}</div>
                  </div>
                ))}
              </div>
            </div>

            {/* Add Checkpoint Form */}
            {liveSelectedShipment.status !== 'DELIVERED' && canOperateStock && (
              <form onSubmit={handleAddEvent} className="pt-3 border-t border-slate-200 space-y-3">
                <h4 className="font-semibold text-slate-900">Catat Checkpoint Perjalanan</h4>
                <select
                  value={eventType}
                  onChange={(e) =>
                    setEventType(e.target.value as 'IN_TRANSIT' | 'ARRIVED' | 'ISSUE_REPORTED')
                  }
                  className="w-full h-9 px-3 border border-slate-200 rounded-lg bg-white"
                >
                  <option value="IN_TRANSIT">Dalam Pengiriman (Transit Hub)</option>
                  <option value="ARRIVED">Tiba di Gudang / Cabang Tujuan</option>
                  <option value="ISSUE_REPORTED">Laporkan Kendala Pengiriman</option>
                </select>
                <input
                  required
                  value={checkpointLocation}
                  onChange={(e) => setCheckpointLocation(e.target.value)}
                  placeholder="Lokasi terkini (Contoh: Hub Semarang / Dermaga Cabang)"
                  className="w-full h-9 px-3 border border-slate-200 rounded-lg"
                />
                <input
                  required
                  value={checkpointDesc}
                  onChange={(e) => setCheckpointDesc(e.target.value)}
                  placeholder="Keterangan status armada..."
                  className="w-full h-9 px-3 border border-slate-200 rounded-lg"
                />
                <button
                  type="submit"
                  disabled={eventBusy}
                  className="w-full min-h-[38px] inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F4C81] hover:bg-[#0B3A63] disabled:opacity-50 rounded-lg cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{eventBusy ? 'Menyimpan...' : 'Perbarui Status Tracking'}</span>
                </button>
              </form>
            )}

            {liveSelectedShipment.status !== 'DELIVERED' && (
              <div className="pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => onNavigate('goods-receiving')}
                  className="w-full min-h-[40px] inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-lg cursor-pointer"
                >
                  <PackageCheck className="w-4 h-4" />
                  <span>Konfirmasi Terima di Goods Receiving</span>
                </button>
              </div>
            )}
          </div>
        )}
      </DetailDrawer>
    </div>
  );
};
