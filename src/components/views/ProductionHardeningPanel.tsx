import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileJson,
  HardDriveUpload,
  ShieldCheck,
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
  Region,
  RoleDefinition,
  Shipment,
  StockRequest,
  UserProfile,
  Warehouse,
  WarehouseLocation,
} from '../../types/wms';
import {
  buildNationalSnapshot,
  downloadBackupJson,
  parseAndValidateBackup,
  runSecurityInvariantAudit,
  WmsBackupSnapshot,
} from '../../lib/backupRestore';
import { recordBackupAudit, restoreMasterSnapshot } from '../../services/wmsService';
import { StatusText } from '../StatusText';

interface ProductionHardeningPanelProps {
  profile: UserProfile;
  isAdmin: boolean;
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
}

export const ProductionHardeningPanel: React.FC<ProductionHardeningPanelProps> = ({
  profile,
  isAdmin,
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
}) => {
  const [auditRanAt, setAuditRanAt] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [backupNotice, setBackupNotice] = useState<string | null>(null);
  const [parsedRestore, setParsedRestore] = useState<WmsBackupSnapshot | null>(null);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [restoring, setRestoring] = useState(false);

  const auditResults = useMemo(
    () =>
      runSecurityInvariantAudit({
        profile,
        roles,
        branches,
        warehouses,
        balances,
        assets,
      }),
    [assets, balances, branches, profile, roles, warehouses]
  );

  const handleExportSnapshot = async () => {
    setExporting(true);
    setBackupNotice(null);
    try {
      const snapshot = buildNationalSnapshot({
        actorEmail: profile.email,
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
      });
      downloadBackupJson(snapshot);
      await recordBackupAudit({
        summary: `Ekspor snapshot JSON nasional (${snapshot.counts.items} SKU, ${snapshot.counts.balances} saldo, ${snapshot.counts.assets} aset)`,
        actor: profile,
      });
      setBackupNotice(
        `Snapshot JSON berhasil diunduh (${snapshot.counts.branches} cabang, ${snapshot.counts.items} SKU, ${snapshot.counts.assets} aset).`
      );
    } finally {
      setExporting(false);
    }
  };

  const handleSelectRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setRestoreError(null);
    setParsedRestore(null);
    setBackupNotice(null);
    const file = e.target.files?.[0];
    if (!file) return;

    const text = await file.text();
    const result = parseAndValidateBackup(text);
    if (!result.valid || !result.snapshot) {
      setRestoreError(result.error || 'File backup tidak valid.');
      return;
    }
    setParsedRestore(result.snapshot);
  };

  const handleExecuteMasterRestore = async () => {
    if (!parsedRestore) return;
    setRestoring(true);
    setRestoreError(null);
    try {
      const res = await restoreMasterSnapshot({
        regions: parsedRestore.data.regions,
        branches: parsedRestore.data.branches,
        departments: parsedRestore.data.departments,
        warehouses: parsedRestore.data.warehouses,
        locations: parsedRestore.data.locations,
        categories: parsedRestore.data.categories,
        items: parsedRestore.data.items,
        actor: profile,
      });
      setBackupNotice(
        `Pemulihan master data selesai: ${res.created} dokumen baru dibuat, ${res.updated} dokumen diperbarui.`
      );
      setParsedRestore(null);
    } catch (err) {
      setRestoreError(err instanceof Error ? err.message : 'Gagal menjalankan pemulihan master.');
    } finally {
      setRestoring(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Security & Invariant Verification */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <ShieldCheck className="w-5 h-5 text-[#0F4C81] mt-0.5 shrink-0" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Verifikasi Integritas Keamanan, Ledger &amp; Query Index (Phase 7)
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Pemeriksaan langsung terhadap gate autentikasi, matriks 11 role RBAC, non-negativity saldo, keunikan serial aset, dan kesiapan indeks komposit Firestore.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setAuditRanAt(new Date().toLocaleTimeString('id-ID'))}
            className="min-h-[36px] px-3 py-1.5 text-xs font-semibold text-[#0F4C81] bg-white border border-slate-200 hover:bg-sky-50 rounded-lg whitespace-nowrap cursor-pointer"
          >
            Jalankan Audit Ulang
          </button>
        </div>

        <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
          {auditResults.map((item) => (
            <div
              key={item.id}
              className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-white text-xs"
            >
              <div>
                <div className="font-semibold text-slate-900">{item.check}</div>
                <div className="text-slate-500 mt-0.5">{item.detail}</div>
              </div>
              <StatusText status={item.status === 'PASS' ? 'ACTIVE' : 'WARNING'} />
            </div>
          ))}
        </div>

        {auditRanAt && (
          <div className="inline-flex items-center gap-1.5 text-[11px] font-mono text-emerald-700">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>Verifikasi invariant selesai pada {auditRanAt}</span>
          </div>
        )}
      </div>

      {/* National Backup & Master Recovery */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <FileJson className="w-5 h-5 text-[#0F4C81] mt-0.5 shrink-0" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Backup Snapshot &amp; Pemulihan Master Nasional (Disaster Recovery)
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Ekspor seluruh dataset operasional menjadi arsip JSON terstruktur, atau validasi &amp; pulihkan katalog master organisasi tanpa mengganggu ledger transaksi permanen.
              </p>
            </div>
          </div>

          {isAdmin && (
            <button
              type="button"
              disabled={exporting}
              onClick={() => void handleExportSnapshot()}
              className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0F4C81] hover:bg-[#0B3A63] disabled:opacity-50 rounded-lg whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{exporting ? 'Mengekspor...' : 'Unduh Snapshot JSON Nasional'}</span>
            </button>
          )}
        </div>

        {!isAdmin ? (
          <p className="text-xs text-slate-500">
            Operasi Backup &amp; Restore Nasional dibatasi khusus untuk Administrator Pusat.
          </p>
        ) : (
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-xs font-semibold text-slate-800">
                  Dry-Run Validator &amp; Pemulihan Master Data
                </div>
                <div className="text-[11px] text-slate-500">
                  Unggah file <span className="font-mono">wms-pusat-backup-*.json</span> untuk memverifikasi integritas sebelum pemulihan master.
                </div>
              </div>
              <label className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg cursor-pointer whitespace-nowrap">
                <HardDriveUpload className="w-3.5 h-3.5 text-[#0F4C81]" />
                <span>Pilih File Snapshot (.json)</span>
                <input
                  type="file"
                  accept="application/json,.json"
                  onChange={handleSelectRestoreFile}
                  className="hidden"
                />
              </label>
            </div>

            {restoreError && <p className="text-xs text-red-700">{restoreError}</p>}

            {parsedRestore && (
              <div className="p-3.5 bg-white border border-slate-200 rounded-lg space-y-2.5 text-xs">
                <div className="font-semibold text-slate-900">
                  Snapshot Valid · Diekspor {new Date(parsedRestore.exportedAt).toLocaleString('id-ID')} oleh{' '}
                  <span className="font-mono">{parsedRestore.exportedBy}</span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono text-[11px] text-slate-600 tabular-nums">
                  <div>Wilayah: {parsedRestore.data.regions.length}</div>
                  <div>Cabang: {parsedRestore.data.branches.length}</div>
                  <div>Gudang: {parsedRestore.data.warehouses.length}</div>
                  <div>SKU Master: {parsedRestore.data.items.length}</div>
                </div>
                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setParsedRestore(null)}
                    className="min-h-[34px] px-3 py-1 text-xs font-medium text-slate-600 border border-slate-200 rounded-lg cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    disabled={restoring}
                    onClick={() => void handleExecuteMasterRestore()}
                    className="min-h-[34px] px-3.5 py-1 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-lg cursor-pointer"
                  >
                    {restoring ? 'Memulihkan...' : 'Pulihkan Master Organisasi & SKU'}
                  </button>
                </div>
              </div>
            )}

            {backupNotice && <p className="text-xs font-medium text-emerald-700">{backupNotice}</p>}
          </div>
        )}
      </div>
    </div>
  );
};
