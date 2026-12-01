import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Database,
  Plus,
  QrCode,
  RefreshCw,
  Smartphone,
  Trash2,
  Wifi,
  WifiOff,
} from 'lucide-react';
import {
  Asset,
  Branch,
  Department,
  DistributionOrder,
  GoodsReceipt,
  InventoryBalance,
  ItemCategory,
  ItemMaster,
  MaintenanceRecord,
  NotificationRecord,
  OfflineQueueItem,
  Region,
  RoleDefinition,
  Shipment,
  StockRequest,
  UserProfile,
  Warehouse,
  WarehouseLocation,
} from '../../types/wms';
import { bootstrapNationalDataset } from '../../services/wmsService';
import { useOnlineStatus, usePWAInstall } from '../../hooks/usePWAInstall';
import { OfflineSyncSummary } from '../../hooks/useOfflineQueue';
import { PWAInstallButton } from '../PWAControls';
import { StatusText } from '../StatusText';
import { ProductionHardeningPanel } from './ProductionHardeningPanel';

interface SystemSettingsViewProps {
  profile: UserProfile;
  isAdmin: boolean;
  canOperateStock: boolean;
  hasMasterData: boolean;
  regions: Region[];
  branches: Branch[];
  departments: Department[];
  warehouses: Warehouse[];
  locations: WarehouseLocation[];
  categories: ItemCategory[];
  items: ItemMaster[];
  balances: InventoryBalance[];
  assets: Asset[];
  maintenanceRecords: MaintenanceRecord[];
  requests: StockRequest[];
  distributionOrders: DistributionOrder[];
  shipments: Shipment[];
  goodsReceipts: GoodsReceipt[];
  notifications: NotificationRecord[];
  roles: RoleDefinition[];
  offlineQueue: OfflineQueueItem[];
  offlineSyncing: boolean;
  lastSyncResult: OfflineSyncSummary | null;
  onEnqueueOfflineOp: (input: {
    kind: 'STOCK_IN' | 'STOCK_OUT' | 'ADJUSTMENT';
    warehouse: Warehouse;
    item: ItemMaster;
    qtyDelta: number;
    referenceNo: string;
    reason: string;
  }) => void;
  onSyncOfflineQueue: () => Promise<OfflineSyncSummary>;
  onRemoveQueueItem: (id: string) => void;
  onClearSyncedQueue: () => void;
  onOpenScanner: () => void;
}

export const SystemSettingsView: React.FC<SystemSettingsViewProps> = ({
  profile,
  isAdmin,
  canOperateStock,
  hasMasterData,
  regions,
  branches,
  departments,
  warehouses,
  locations,
  categories,
  items,
  balances,
  assets,
  maintenanceRecords,
  requests,
  distributionOrders,
  shipments,
  goodsReceipts,
  notifications,
  roles,
  offlineQueue,
  offlineSyncing,
  lastSyncResult,
  onEnqueueOfflineOp,
  onSyncOfflineQueue,
  onRemoveQueueItem,
  onClearSyncedQueue,
  onOpenScanner,
}) => {
  const isOnline = useOnlineStatus();
  const { isInstalled, isInstallable, isIOS } = usePWAInstall();
  const [seeding, setSeeding] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const scopedWarehouses = useMemo(() => {
    if (isAdmin) return warehouses.filter((w) => w.status === 'ACTIVE');
    return warehouses.filter((w) => w.status === 'ACTIVE' && w.branchId === profile.branchId);
  }, [isAdmin, profile.branchId, warehouses]);

  const activeItems = useMemo(() => items.filter((i) => i.status === 'ACTIVE'), [items]);

  const [opKind, setOpKind] = useState<'STOCK_IN' | 'STOCK_OUT' | 'ADJUSTMENT'>('STOCK_IN');
  const [warehouseId, setWarehouseId] = useState<string>('');
  const [itemId, setItemId] = useState<string>('');
  const [qty, setQty] = useState<string>('1');
  const [referenceNo, setReferenceNo] = useState<string>('');
  const [reason, setReason] = useState<string>('');
  const [queueError, setQueueError] = useState<string | null>(null);

  const selectedWarehouseId = warehouseId || scopedWarehouses[0]?.id || '';
  const selectedItemId = itemId || activeItems[0]?.id || '';

  const handleBootstrap = async () => {
    setSeeding(true);
    setMessage(null);
    try {
      await bootstrapNationalDataset(profile);
      setMessage('Data master nasional dan saldo awal ledger berhasil diinisialisasi.');
    } finally {
      setSeeding(false);
    }
  };

  const handleEnqueue = (e: React.FormEvent) => {
    e.preventDefault();
    setQueueError(null);
    const wh = scopedWarehouses.find((w) => w.id === selectedWarehouseId);
    const itm = activeItems.find((i) => i.id === selectedItemId);
    const numQty = Number(qty);

    if (!wh || !itm) {
      setQueueError('Pilih gudang dan SKU terlebih dahulu.');
      return;
    }
    if (!Number.isFinite(numQty) || numQty === 0) {
      setQueueError('Kuantitas tidak boleh nol.');
      return;
    }
    if (opKind !== 'ADJUSTMENT' && numQty < 0) {
      setQueueError('Kuantitas Stock In / Stock Out harus bernilai positif.');
      return;
    }

    onEnqueueOfflineOp({
      kind: opKind,
      warehouse: wh,
      item: itm,
      qtyDelta: numQty,
      referenceNo: referenceNo || `FIELD-${Date.now().toString().slice(-5)}`,
      reason: reason || 'Pencatatan lapangan mode PWA',
    });
    setQty('1');
    setReferenceNo('');
    setReason('');
  };

  const pendingCount = offlineQueue.filter((q) => q.syncStatus !== 'SYNCED').length;

  return (
    <div className="space-y-5 max-w-5xl">
      {/* PWA Readiness */}
      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="flex items-start gap-3.5">
          <Smartphone className="w-5 h-5 text-[#0F4C81] mt-0.5 shrink-0" />
          <div className="flex-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900">
                Progressive Web App (PWA) &amp; Kesiapan Lapangan
              </h3>
              <button
                type="button"
                onClick={onOpenScanner}
                className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#0F4C81] hover:bg-[#0B3A63] rounded-lg whitespace-nowrap cursor-pointer"
              >
                <QrCode className="w-4 h-4" />
                <span>Buka Kamera QR Scanner</span>
              </button>
            </div>
            <p className="mt-1 text-xs text-slate-600">
              WMS PUSAT mendukung instalasi langsung di Android, iOS Safari, dan Desktop untuk operasional gudang tanpa browser bar, dilengkapi pemindaian QR/Barcode dan antrean transaksi offline.
            </p>
            <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <div className="text-slate-400">Status Instalasi</div>
                <div className="mt-1 font-semibold text-slate-900">
                  {isInstalled
                    ? 'Terpasang (Standalone)'
                    : isInstallable || isIOS
                    ? 'Siap Di-install'
                    : 'Mode Browser Web'}
                </div>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <div className="text-slate-400">Konektivitas Jaringan</div>
                <div className="mt-1 font-semibold text-slate-900 flex items-center gap-1.5">
                  {isOnline ? (
                    <Wifi className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <WifiOff className="w-3.5 h-3.5 text-amber-600" />
                  )}
                  <span>{isOnline ? 'Online · Sinkronisasi Aktif' : 'Offline Mode (Antrean Lokal)'}</span>
                </div>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between">
                <div>
                  <div className="text-slate-400">Aksi Perangkat</div>
                  <div className="mt-1 font-semibold text-slate-900">App Launcher</div>
                </div>
                <PWAInstallButton compact />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Offline Field Sync Queue */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Antrean Transaksi Lapangan Offline ({pendingCount} tertunda)
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Simpan transaksi Stock In / Stock Out / Adjustment secara lokal di perangkat saat sinyal gudang lemah, lalu sinkronkan atomik ke ledger saat online.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {offlineQueue.some((q) => q.syncStatus === 'SYNCED') && (
              <button
                type="button"
                onClick={onClearSyncedQueue}
                className="min-h-[36px] px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg whitespace-nowrap cursor-pointer"
              >
                Bersihkan Selesai
              </button>
            )}
            <button
              type="button"
              disabled={offlineSyncing || !isOnline || pendingCount === 0}
              onClick={() => void onSyncOfflineQueue()}
              className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#0F4C81] hover:bg-[#0B3A63] disabled:opacity-50 rounded-lg whitespace-nowrap cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${offlineSyncing ? 'animate-spin' : ''}`} />
              <span>{offlineSyncing ? 'Menyinkronkan...' : 'Sinkronkan Antrean'}</span>
            </button>
          </div>
        </div>

        {lastSyncResult && (
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700">
            Hasil sinkronisasi terakhir: <strong className="text-emerald-700">{lastSyncResult.synced} berhasil</strong>
            {lastSyncResult.failed > 0 ? (
              <span className="text-red-700"> · {lastSyncResult.failed} gagal (periksa batas stok atau referensi)</span>
            ) : null}
          </div>
        )}

        {canOperateStock && scopedWarehouses.length > 0 && activeItems.length > 0 && (
          <form
            onSubmit={handleEnqueue}
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 p-3.5 bg-slate-50 border border-slate-200 rounded-xl"
          >
            <select
              value={opKind}
              onChange={(e) => setOpKind(e.target.value as 'STOCK_IN' | 'STOCK_OUT' | 'ADJUSTMENT')}
              className="h-9 px-2.5 text-xs border border-slate-200 rounded-lg bg-white"
            >
              <option value="STOCK_IN">STOCK IN (+)</option>
              <option value="STOCK_OUT">STOCK OUT (-)</option>
              <option value="ADJUSTMENT">ADJUSTMENT (+/-)</option>
            </select>

            <select
              value={selectedWarehouseId}
              onChange={(e) => setWarehouseId(e.target.value)}
              className="h-9 px-2.5 text-xs border border-slate-200 rounded-lg bg-white"
            >
              {scopedWarehouses.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.code} — {w.name}
                </option>
              ))}
            </select>

            <select
              value={selectedItemId}
              onChange={(e) => setItemId(e.target.value)}
              className="h-9 px-2.5 text-xs border border-slate-200 rounded-lg bg-white"
            >
              {activeItems.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.sku} — {i.name}
                </option>
              ))}
            </select>

            <input
              type="number"
              value={qty}
              onChange={(e) => setQty(e.target.value)}
              placeholder="Qty"
              className="h-9 px-2.5 text-xs font-mono border border-slate-200 rounded-lg bg-white"
            />

            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Catatan / Ref lapangan..."
              className="h-9 px-2.5 text-xs border border-slate-200 rounded-lg bg-white"
            />

            <button
              type="submit"
              className="min-h-[36px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0F4C81] bg-white border border-slate-200 hover:bg-sky-50 rounded-lg whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Simpan ke Antrean</span>
            </button>
          </form>
        )}

        {queueError && <p className="text-xs text-red-700">{queueError}</p>}

        <div className="border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                  <th className="py-2 px-3">Jenis &amp; Referensi</th>
                  <th className="py-2 px-3">Gudang &amp; SKU</th>
                  <th className="py-2 px-3 text-right">Qty</th>
                  <th className="py-2 px-3">Status Sinkron</th>
                  <th className="py-2 px-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {offlineQueue.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-slate-500">
                      Antrean offline kosong. Semua operasi lapangan sudah tersinkronisasi.
                    </td>
                  </tr>
                ) : (
                  offlineQueue.map((entry) => (
                    <tr key={entry.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <div className="font-mono font-semibold text-[#0F4C81]">{entry.kind}</div>
                        <div className="font-mono text-[11px] text-slate-500">{entry.referenceNo}</div>
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-mono font-semibold text-slate-900">{entry.sku}</div>
                        <div className="text-[11px] text-slate-500">
                          {entry.warehouseName} · {entry.reason}
                        </div>
                        {entry.errorMessage && (
                          <div className="text-[11px] text-red-700 mt-0.5">{entry.errorMessage}</div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-semibold tabular-nums">
                        {entry.qtyDelta}
                      </td>
                      <td className="py-2.5 px-3">
                        <StatusText status={entry.syncStatus} />
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <button
                          type="button"
                          onClick={() => onRemoveQueueItem(entry.id)}
                          className="p-1.5 text-slate-400 hover:text-red-700 rounded-lg cursor-pointer"
                          aria-label="Hapus item antrean"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Master Bootstrap */}
      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="flex items-start gap-3.5">
          <Database className="w-5 h-5 text-[#0F4C81] mt-0.5 shrink-0" />
          <div className="flex-1">
            <h3 className="text-sm font-semibold text-slate-900">
              Inisialisasi Master Data Nasional (Phase 1)
            </h3>
            <p className="mt-1 text-xs text-slate-600">
              Menyediakan dataset operasional awal berupa 11 role RBAC, 4 wilayah, 5 cabang, 5 departemen, 5 gudang, lokasi rak/bin, 5 kategori, 6 SKU master, dan 14 entri saldo pembukaan berbasis ledger transaksi.
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              {hasMasterData ? (
                <div className="inline-flex items-center gap-2 text-xs font-medium text-emerald-700">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Data master nasional sudah aktif di database.</span>
                </div>
              ) : isAdmin ? (
                <button
                  type="button"
                  onClick={handleBootstrap}
                  disabled={seeding}
                  className="min-h-[40px] px-4 py-2 text-xs font-semibold text-white bg-[#0F4C81] hover:bg-[#0B3A63] disabled:opacity-50 rounded-lg cursor-pointer"
                >
                  {seeding ? 'Menginisialisasi...' : 'Inisialisasi Dataset Nasional Sekarang'}
                </button>
              ) : (
                <span className="text-xs text-slate-500">
                  Hanya Super Administrator yang dapat menjalankan inisialisasi awal.
                </span>
              )}
            </div>
            {message && <p className="mt-3 text-xs font-medium text-emerald-700">{message}</p>}
          </div>
        </div>
      </div>

      {/* Phase 7: Production Hardening, Security Invariant Audit & Backup/Restore */}
      <ProductionHardeningPanel
        profile={profile}
        isAdmin={isAdmin}
        regions={regions}
        branches={branches}
        departments={departments}
        warehouses={warehouses}
        locations={locations}
        categories={categories}
        items={items}
        balances={balances}
        assets={assets}
        maintenanceRecords={maintenanceRecords}
        requests={requests}
        distributionOrders={distributionOrders}
        shipments={shipments}
        goodsReceipts={goodsReceipts}
        notifications={notifications}
        roles={roles}
      />
    </div>
  );
};
