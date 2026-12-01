import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Boxes,
  Building2,
  Database,
  Layers,
  Package,
  Plus,
  Warehouse as WarehouseIcon,
} from 'lucide-react';
import {
  Asset,
  AuditLog,
  Branch,
  InventoryBalance,
  ItemCategory,
  ItemMaster,
  MaintenanceRecord,
  NavModuleId,
  Region,
  UserProfile,
  Warehouse,
} from '../../types/wms';
import { bootstrapNationalDataset } from '../../services/wmsService';
import { StatusText } from '../StatusText';

interface NationalDashboardProps {
  profile: UserProfile;
  isAdmin: boolean;
  regions: Region[];
  branches: Branch[];
  warehouses: Warehouse[];
  categories: ItemCategory[];
  items: ItemMaster[];
  balances: InventoryBalance[];
  assets?: Asset[];
  maintenanceRecords?: MaintenanceRecord[];
  auditLogs: AuditLog[];
  onNavigate: (id: NavModuleId) => void;
}

export function formatIDR(value: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(value);
}

export function formatTimestamp(ts: unknown): string {
  if (!ts) return 'Baru saja';
  if (typeof ts === 'object' && ts !== null && 'toDate' in ts && typeof (ts as { toDate: () => Date }).toDate === 'function') {
    return (ts as { toDate: () => Date }).toDate().toLocaleString('id-ID', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  }
  return 'Baru saja';
}

export const NationalDashboard: React.FC<NationalDashboardProps> = ({
  profile,
  isAdmin,
  regions,
  branches,
  warehouses,
  categories,
  items,
  balances,
  assets = [],
  maintenanceRecords = [],
  auditLogs,
  onNavigate,
}) => {
  const [regionFilter, setRegionFilter] = useState<string>('ALL');
  const [branchFilter, setBranchFilter] = useState<string>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [bootstrapping, setBootstrapping] = useState(false);
  const [hoveredBar, setHoveredBar] = useState<string | null>(null);

  const handleBootstrap = async () => {
    setBootstrapping(true);
    try {
      await bootstrapNationalDataset(profile);
    } finally {
      setBootstrapping(false);
    }
  };

  const filteredBalances = useMemo(() => {
    return balances.filter((b) => {
      if (!isAdmin && b.branchId !== profile.branchId) return false;
      if (regionFilter !== 'ALL' && b.regionId !== regionFilter) return false;
      if (branchFilter !== 'ALL' && b.branchId !== branchFilter) return false;
      if (categoryFilter !== 'ALL' && b.categoryId !== categoryFilter) return false;
      return true;
    });
  }, [balances, isAdmin, profile.branchId, regionFilter, branchFilter, categoryFilter]);

  const filteredAssets = useMemo(() => {
    return assets.filter((a) => {
      if (!isAdmin && a.branchId !== profile.branchId) return false;
      if (regionFilter !== 'ALL' && a.regionId !== regionFilter) return false;
      if (branchFilter !== 'ALL' && a.branchId !== branchFilter) return false;
      if (categoryFilter !== 'ALL' && a.categoryId !== categoryFilter) return false;
      return true;
    });
  }, [assets, isAdmin, profile.branchId, regionFilter, branchFilter, categoryFilter]);

  const metrics = useMemo(() => {
    const totalUnits = filteredBalances.reduce((sum, b) => sum + b.qtyOnHand, 0);
    const totalValuation = filteredBalances.reduce((sum, b) => sum + b.qtyOnHand * b.unitPrice, 0);
    const totalDamaged = filteredBalances.reduce((sum, b) => sum + b.qtyDamaged, 0);
    const lowStock = filteredBalances.filter((b) => b.qtyOnHand > 0 && b.qtyOnHand <= b.minStock);
    const outOfStock = filteredBalances.filter((b) => b.qtyOnHand === 0);
    const activeWarehouses = warehouses.filter((w) => w.status === 'ACTIVE').length;
    const activeBranches = branches.filter((b) => b.status === 'ACTIVE').length;
    const activeSkus = items.filter((i) => i.status === 'ACTIVE').length;
    const activeAssets = filteredAssets.filter((a) => a.status !== 'DISPOSED').length;
    const assetValuation = filteredAssets
      .filter((a) => a.status !== 'DISPOSED')
      .reduce((sum, a) => sum + a.purchasePrice, 0);
    const activeMaintenance = maintenanceRecords.filter(
      (m) =>
        (isAdmin || m.branchId === profile.branchId) &&
        (m.status === 'SCHEDULED' || m.status === 'IN_PROGRESS')
    ).length;

    return {
      totalUnits,
      totalValuation,
      totalDamaged,
      lowStock,
      outOfStock,
      activeWarehouses,
      activeBranches,
      activeSkus,
      activeAssets,
      assetValuation,
      activeMaintenance,
    };
  }, [filteredBalances, filteredAssets, maintenanceRecords, warehouses, branches, items, isAdmin, profile.branchId]);

  const regionalChartData = useMemo(() => {
    const map = new Map<string, { name: string; units: number; value: number }>();
    for (const reg of regions) {
      map.set(reg.id, { name: reg.code, units: 0, value: 0 });
    }
    for (const bal of filteredBalances) {
      const entry = map.get(bal.regionId) || { name: bal.regionId, units: 0, value: 0 };
      entry.units += bal.qtyOnHand;
      entry.value += bal.qtyOnHand * bal.unitPrice;
      map.set(bal.regionId, entry);
    }
    const rows = Array.from(map.values());
    const maxUnits = Math.max(1, ...rows.map((r) => r.units));
    return { rows, maxUnits };
  }, [regions, filteredBalances]);

  const branchValuationData = useMemo(() => {
    const map = new Map<string, { id: string; name: string; value: number; units: number }>();
    for (const bal of filteredBalances) {
      const entry = map.get(bal.branchId) || {
        id: bal.branchId,
        name: bal.branchName,
        value: 0,
        units: 0,
      };
      entry.value += bal.qtyOnHand * bal.unitPrice;
      entry.units += bal.qtyOnHand;
      map.set(bal.branchId, entry);
    }
    const rows = Array.from(map.values()).sort((a, b) => b.value - a.value);
    const maxVal = Math.max(1, ...rows.map((r) => r.value));
    return { rows, maxVal };
  }, [filteredBalances]);

  const categoryBreakdown = useMemo(() => {
    const map = new Map<string, { name: string; units: number; value: number }>();
    for (const c of categories) {
      map.set(c.id, { name: c.name, units: 0, value: 0 });
    }
    for (const bal of filteredBalances) {
      const entry = map.get(bal.categoryId) || { name: bal.categoryId, units: 0, value: 0 };
      entry.units += bal.qtyOnHand;
      entry.value += bal.qtyOnHand * bal.unitPrice;
      map.set(bal.categoryId, entry);
    }
    const rows = Array.from(map.values()).filter((r) => r.units > 0 || r.value > 0);
    const total = Math.max(1, rows.reduce((s, r) => s + r.value, 0));
    return { rows, total };
  }, [categories, filteredBalances]);

  const needsBootstrap = regions.length === 0 && branches.length === 0 && items.length === 0;

  return (
    <div className="space-y-6">
      {needsBootstrap && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-10 h-10 rounded-lg bg-sky-50 text-[#0F4C81] flex items-center justify-center shrink-0">
              <Database className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Database Operasional Nasional Masih Kosong
              </h2>
              <p className="mt-1 text-xs text-slate-600 max-w-2xl">
                {isAdmin
                  ? 'Inisialisasi struktur organisasi (4 wilayah, 5 cabang, 5 gudang), 11 role RBAC, 6 SKU master, dan saldo awal berbasis ledger untuk memulai operasional Phase 1.'
                  : 'Hubungi Super Administrator untuk menginisialisasi master organisasi dan katalog nasional.'}
              </p>
            </div>
          </div>
          {isAdmin && (
            <button
              type="button"
              onClick={handleBootstrap}
              disabled={bootstrapping}
              className="min-h-[42px] px-4 py-2 text-xs font-semibold text-white bg-[#0F4C81] hover:bg-[#0B3A63] disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {bootstrapping ? 'Menginisialisasi...' : 'Inisialisasi Data Nasional'}
            </button>
          )}
        </div>
      )}

      {/* Filter Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs text-slate-600 flex items-center gap-2">
          <span className="font-semibold text-slate-900">Cakupan Monitoring</span>
          <span aria-hidden="true">·</span>
          <span>{isAdmin ? 'Seluruh Wilayah & Cabang Nasional' : `Cabang Terbatas (${profile.branchId})`}</span>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {isAdmin && (
            <>
              <select
                value={regionFilter}
                onChange={(e) => {
                  setRegionFilter(e.target.value);
                  setBranchFilter('ALL');
                }}
                aria-label="Filter wilayah"
                className="h-9 px-3 text-xs bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:border-[#0F4C81]"
              >
                <option value="ALL">Semua Wilayah</option>
                {regions.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.code} — {r.name}
                  </option>
                ))}
              </select>

              <select
                value={branchFilter}
                onChange={(e) => setBranchFilter(e.target.value)}
                aria-label="Filter cabang"
                className="h-9 px-3 text-xs bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:border-[#0F4C81]"
              >
                <option value="ALL">Semua Cabang</option>
                {branches
                  .filter((b) => regionFilter === 'ALL' || b.regionId === regionFilter)
                  .map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.code} — {b.name}
                    </option>
                  ))}
              </select>
            </>
          )}

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label="Filter kategori"
            className="h-9 px-3 text-xs bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:border-[#0F4C81]"
          >
            <option value="ALL">Semua Kategori</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.code} — {c.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Quick Master Data Shortcuts */}
      {(isAdmin ||
        ['manager', 'warehouse_manager', 'inventory_officer', 'regional_manager', 'branch_manager'].includes(
          profile.roleId
        )) && (
        <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs font-medium text-slate-600">
            Registrasi Cepat Master Data:
          </span>
          <div className="flex flex-wrap items-center gap-2">
            {(isAdmin ||
              ['manager', 'warehouse_manager', 'inventory_officer', 'branch_manager'].includes(profile.roleId)) && (
              <button
                type="button"
                onClick={() => onNavigate('item-master')}
                className="min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#0F4C81] bg-sky-50 hover:bg-sky-100 border border-sky-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Tambah Barang (SKU)</span>
              </button>
            )}
            {(isAdmin ||
              ['manager', 'warehouse_manager', 'regional_manager', 'branch_manager'].includes(profile.roleId)) && (
              <button
                type="button"
                onClick={() => onNavigate('warehouse-directory')}
                className="min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Tambah Gudang</span>
              </button>
            )}
            {(isAdmin || ['manager', 'regional_manager', 'branch_manager'].includes(profile.roleId)) && (
              <button
                type="button"
                onClick={() => onNavigate('organization-management')}
                className="min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Tambah Unit &amp; Cabang</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Total Nilai Inventaris</span>
            <Layers className="w-4 h-4 text-[#0F4C81]" />
          </div>
          <p className="mt-2 font-display text-xl font-bold text-slate-900 tabular-nums">
            {formatIDR(metrics.totalValuation)}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {metrics.totalUnits.toLocaleString('id-ID')} unit stok tercatat di ledger
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Aset &amp; Katalog SKU Aktif</span>
            <Package className="w-4 h-4 text-[#0F4C81]" />
          </div>
          <p className="mt-2 font-display text-xl font-bold text-slate-900 tabular-nums">
            {metrics.activeAssets} Aset · {metrics.activeSkus} SKU
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            Nilai aset {formatIDR(metrics.assetValuation)} · {metrics.activeMaintenance} servis aktif
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Jaringan Cabang &amp; Gudang</span>
            <WarehouseIcon className="w-4 h-4 text-[#0F4C81]" />
          </div>
          <p className="mt-2 font-display text-xl font-bold text-slate-900 tabular-nums">
            {metrics.activeWarehouses} Gudang
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {metrics.activeBranches} cabang aktif · {regions.length} wilayah
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Peringatan Stok &amp; Kondisi</span>
            <AlertTriangle className="w-4 h-4 text-amber-600" />
          </div>
          <p className="mt-2 font-display text-xl font-bold text-slate-900 tabular-nums">
            {metrics.lowStock.length + metrics.outOfStock.length} Item Kritis
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {metrics.outOfStock.length} kosong · {metrics.lowStock.length} menipis · {metrics.totalDamaged} rusak
          </p>
        </div>
      </div>

      {/* Charts Section */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Regional Stock Distribution */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Distribusi Stok per Wilayah</h3>
              <p className="text-xs text-slate-500">Total unit fisik tersedia berdasarkan wilayah operasional</p>
            </div>
            <Boxes className="w-4 h-4 text-slate-400" />
          </div>

          <div className="mt-6 flex-1 flex items-end gap-3 min-h-[190px] pt-4 border-b border-slate-200 pb-2">
            {regionalChartData.rows.length === 0 ? (
              <p className="text-xs text-slate-400 m-auto">Belum ada data stok wilayah.</p>
            ) : (
              regionalChartData.rows.map((row) => {
                const heightPct = Math.max(8, Math.round((row.units / regionalChartData.maxUnits) * 100));
                const active = hoveredBar === row.name;
                return (
                  <div
                    key={row.name}
                    onMouseEnter={() => setHoveredBar(row.name)}
                    onMouseLeave={() => setHoveredBar(null)}
                    className="flex-1 flex flex-col items-center justify-end h-[170px] group"
                  >
                    <span className="text-[11px] font-mono tabular-nums text-slate-600 mb-1.5">
                      {row.units}
                    </span>
                    <div
                      className={`w-full max-w-[44px] rounded-t-md transition-colors ${
                        active ? 'bg-[#0B3A63]' : 'bg-[#0F4C81]'
                      }`}
                      style={{ height: `${heightPct}%` }}
                      title={`${row.name}: ${row.units} unit (${formatIDR(row.value)})`}
                    />
                  </div>
                );
              })
            )}
          </div>
          <div className="mt-2 flex items-center gap-3">
            {regionalChartData.rows.map((row) => (
              <div key={row.name} className="flex-1 text-center text-[11px] font-mono text-slate-600 truncate">
                {row.name}
              </div>
            ))}
          </div>
        </div>

        {/* Branch Valuation Comparison */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Perbandingan Nilai Inventaris per Cabang</h3>
              <p className="text-xs text-slate-500">Valuasi stok gudang berdasarkan harga satuan master</p>
            </div>
            <Building2 className="w-4 h-4 text-slate-400" />
          </div>

          <div className="mt-5 space-y-3.5 flex-1">
            {branchValuationData.rows.length === 0 ? (
              <p className="text-xs text-slate-400 py-10 text-center">Belum ada saldo cabang untuk ditampilkan.</p>
            ) : (
              branchValuationData.rows.map((b) => {
                const widthPct = Math.max(4, Math.round((b.value / branchValuationData.maxVal) * 100));
                return (
                  <div key={b.id} className="space-y-1">
                    <div className="flex items-center justify-between gap-4 text-xs">
                      <span className="font-medium text-slate-800 truncate">{b.name}</span>
                      <span className="font-mono tabular-nums text-slate-600 shrink-0">
                        {formatIDR(b.value)} · {b.units} unit
                      </span>
                    </div>
                    <div className="h-2.5 w-full bg-slate-100 rounded-md overflow-hidden">
                      <div
                        className="h-full bg-[#0F4C81] rounded-md"
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Category Breakdown + Low Stock Watchlist + Audit Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Critical Stock Watchlist */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Pemantauan Stok Minimum &amp; Kosong</h3>
              <p className="text-xs text-slate-500">Item dengan jumlah di bawah ambang minimum cabang</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('item-master')}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#0F4C81] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Kelola SKU</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                  <th className="py-2.5 px-4">SKU &amp; Barang</th>
                  <th className="py-2.5 px-4">Gudang / Cabang</th>
                  <th className="py-2.5 px-4 text-right">Stok</th>
                  <th className="py-2.5 px-4 text-right">Min</th>
                  <th className="py-2.5 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {metrics.outOfStock.concat(metrics.lowStock).length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 px-4 text-center text-slate-500">
                      Seluruh stok pada cakupan terpilih berada di atas batas minimum.
                    </td>
                  </tr>
                ) : (
                  metrics.outOfStock.concat(metrics.lowStock).map((bal) => (
                    <tr key={bal.id} className="hover:bg-slate-50/80">
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">{bal.itemName}</div>
                        <div className="font-mono text-[11px] text-slate-500">{bal.sku}</div>
                      </td>
                      <td className="py-3 px-4 text-slate-600">
                        <div>{bal.warehouseName}</div>
                        <div className="text-[11px] text-slate-400">{bal.branchName}</div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums text-slate-900">
                        {bal.qtyOnHand}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-500">
                        {bal.minStock}
                      </td>
                      <td className="py-3 px-4">
                        <StatusText status={bal.qtyOnHand === 0 ? 'OUT_OF_STOCK' : 'LOW_STOCK'} />
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Category Share & Recent Audit */}
        <div className="lg:col-span-5 space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <h3 className="text-sm font-semibold text-slate-900">Komposisi Nilai per Kategori</h3>
            <div className="mt-4 space-y-3">
              {categoryBreakdown.rows.length === 0 ? (
                <p className="text-xs text-slate-400">Belum ada data kategori.</p>
              ) : (
                categoryBreakdown.rows.map((cat) => {
                  const pct = Math.round((cat.value / categoryBreakdown.total) * 100);
                  return (
                    <div key={cat.name} className="flex items-center justify-between gap-3 text-xs">
                      <span className="text-slate-700 truncate">{cat.name}</span>
                      <span className="font-mono tabular-nums text-slate-600 shrink-0">
                        {pct}% · {cat.units} unit
                      </span>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">Aktivitas Audit Terbaru</h3>
              <button
                type="button"
                onClick={() => onNavigate('audit-logs')}
                className="text-xs font-medium text-[#0F4C81] hover:underline cursor-pointer"
              >
                Lihat Semua
              </button>
            </div>
            <div className="mt-3 divide-y divide-slate-100">
              {auditLogs.length === 0 ? (
                <p className="py-4 text-xs text-slate-400">Belum ada catatan aktivitas.</p>
              ) : (
                auditLogs.slice(0, 5).map((log) => (
                  <div key={log.id} className="py-2.5 text-xs">
                    <p className="font-medium text-slate-800">{log.summary}</p>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      <span>{log.actorEmail}</span>
                      <span aria-hidden="true"> · </span>
                      <span className="font-mono">{log.action}</span>
                      <span aria-hidden="true"> · </span>
                      <span>{formatTimestamp(log.createdAt)}</span>
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
