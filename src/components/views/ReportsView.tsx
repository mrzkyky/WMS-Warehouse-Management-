import React, { useMemo, useState } from 'react';
import {
  Download,
  FileDown,
  FileSpreadsheet,
  FileText,
  Printer,
  Search,
} from 'lucide-react';
import {
  Asset,
  Branch,
  DistributionOrder,
  GoodsReceipt,
  InventoryBalance,
  InventoryTransaction,
  ItemCategory,
  ItemMaster,
  MaintenanceRecord,
  Region,
  Shipment,
  StockRequest,
  UserProfile,
  Warehouse,
} from '../../types/wms';
import { formatIDR, formatTimestamp } from './NationalDashboard';
import { exportToCsv, exportToExcel, exportToPdf, printReportSection } from '../../lib/reportExport';
import { StatusText } from '../StatusText';

type ReportTab = 'STOCK_VALUATION' | 'ASSETS_WARRANTY' | 'LEDGER_MOVEMENTS' | 'REQUESTS_LOGISTICS';

interface ReportsViewProps {
  mode: 'national' | 'branch';
  profile: UserProfile;
  isAdmin: boolean;
  regions: Region[];
  branches: Branch[];
  warehouses: Warehouse[];
  categories: ItemCategory[];
  items: ItemMaster[];
  balances: InventoryBalance[];
  transactions: InventoryTransaction[];
  requests: StockRequest[];
  distributionOrders: DistributionOrder[];
  shipments: Shipment[];
  goodsReceipts: GoodsReceipt[];
  assets: Asset[];
  maintenanceRecords: MaintenanceRecord[];
}

function toTimestampDate(ts: unknown): Date | null {
  if (!ts) return null;
  if (typeof ts === 'object' && ts !== null && 'toDate' in ts && typeof (ts as { toDate: () => Date }).toDate === 'function') {
    return (ts as { toDate: () => Date }).toDate();
  }
  if (typeof ts === 'string' || typeof ts === 'number') {
    const parsed = new Date(ts);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }
  return null;
}

function isWithinDateRange(ts: unknown, startDate: string, endDate: string): boolean {
  if (!startDate && !endDate) return true;
  const d = toTimestampDate(ts);
  if (!d) return true;
  const iso = d.toISOString().slice(0, 10);
  if (startDate && iso < startDate) return false;
  if (endDate && iso > endDate) return false;
  return true;
}

export const ReportsView: React.FC<ReportsViewProps> = ({
  mode,
  profile,
  isAdmin,
  regions,
  branches,
  warehouses,
  categories,
  items,
  balances,
  transactions,
  requests,
  distributionOrders,
  shipments,
  goodsReceipts,
  assets,
  maintenanceRecords,
}) => {
  const [activeTab, setActiveTab] = useState<ReportTab>('STOCK_VALUATION');
  const [regionFilter, setRegionFilter] = useState<string>('ALL');
  const [branchFilter, setBranchFilter] = useState<string>(
    mode === 'branch' ? profile.branchId : 'ALL'
  );
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [search, setSearch] = useState<string>('');

  const effectiveBranchId = useMemo(() => {
    if (mode === 'branch' && !isAdmin) return profile.branchId;
    return branchFilter;
  }, [mode, isAdmin, profile.branchId, branchFilter]);

  const branchNameMap = useMemo(() => {
    const map = new Map<string, Branch>();
    branches.forEach((b) => map.set(b.id, b));
    return map;
  }, [branches]);

  const warehouseBranchMap = useMemo(() => {
    const map = new Map<string, Warehouse>();
    warehouses.forEach((w) => map.set(w.id, w));
    return map;
  }, [warehouses]);

  const matchesScope = (branchId?: string, regionId?: string): boolean => {
    if (effectiveBranchId !== 'ALL' && branchId !== effectiveBranchId) return false;
    if (regionFilter !== 'ALL') {
      const resolvedRegion = regionId || (branchId ? branchNameMap.get(branchId)?.regionId : undefined);
      if (resolvedRegion !== regionFilter) return false;
    }
    return true;
  };

  // Filtered Datasets
  const filteredBalances = useMemo(() => {
    const q = search.trim().toLowerCase();
    return balances.filter((b) => {
      if (!matchesScope(b.branchId, b.regionId)) return false;
      if (categoryFilter !== 'ALL' && b.categoryId !== categoryFilter) return false;
      if (!q) return true;
      return (
        b.sku.toLowerCase().includes(q) ||
        b.itemName.toLowerCase().includes(q) ||
        b.warehouseName.toLowerCase().includes(q) ||
        b.branchName.toLowerCase().includes(q)
      );
    });
  }, [balances, effectiveBranchId, regionFilter, categoryFilter, search]);

  const filteredAssets = useMemo(() => {
    const q = search.trim().toLowerCase();
    return assets.filter((a) => {
      if (!matchesScope(a.branchId, a.regionId)) return false;
      if (categoryFilter !== 'ALL' && a.categoryId !== categoryFilter) return false;
      if (!q) return true;
      return (
        a.assetCode.toLowerCase().includes(q) ||
        a.name.toLowerCase().includes(q) ||
        a.serialNumber.toLowerCase().includes(q) ||
        (a.custodianName || '').toLowerCase().includes(q)
      );
    });
  }, [assets, effectiveBranchId, regionFilter, categoryFilter, search]);

  const filteredTransactions = useMemo(() => {
    const q = search.trim().toLowerCase();
    return transactions.filter((t) => {
      const wh = warehouseBranchMap.get(t.warehouseId);
      if (!matchesScope(t.branchId, wh?.regionId)) return false;
      if (categoryFilter !== 'ALL') {
        const itm = items.find((i) => i.id === t.itemId);
        if (itm && itm.categoryId !== categoryFilter) return false;
      }
      if (!isWithinDateRange(t.createdAt, startDate, endDate)) return false;
      if (!q) return true;
      return (
        t.sku.toLowerCase().includes(q) ||
        t.referenceNo.toLowerCase().includes(q) ||
        t.reason.toLowerCase().includes(q) ||
        t.actorEmail.toLowerCase().includes(q)
      );
    });
  }, [transactions, warehouseBranchMap, effectiveBranchId, regionFilter, categoryFilter, items, startDate, endDate, search]);

  const filteredRequests = useMemo(() => {
    const q = search.trim().toLowerCase();
    return requests.filter((r) => {
      if (!matchesScope(r.branchId, r.regionId)) return false;
      if (!isWithinDateRange(r.createdAt, startDate, endDate)) return false;
      if (!q) return true;
      return (
        r.requestNo.toLowerCase().includes(q) ||
        r.branchName.toLowerCase().includes(q) ||
        r.requesterName.toLowerCase().includes(q)
      );
    });
  }, [requests, effectiveBranchId, regionFilter, startDate, endDate, search]);

  const filteredShipments = useMemo(() => {
    const q = search.trim().toLowerCase();
    return shipments.filter((s) => {
      if (!matchesScope(s.toBranchId)) return false;
      if (!isWithinDateRange(s.createdAt, startDate, endDate)) return false;
      if (!q) return true;
      return (
        s.shipmentNo.toLowerCase().includes(q) ||
        s.trackingNo.toLowerCase().includes(q) ||
        s.doNo.toLowerCase().includes(q) ||
        s.toBranchName.toLowerCase().includes(q)
      );
    });
  }, [shipments, effectiveBranchId, regionFilter, startDate, endDate, search]);

  const filteredReceipts = useMemo(() => {
    return goodsReceipts.filter((g) => {
      if (!matchesScope(g.branchId)) return false;
      if (!isWithinDateRange(g.createdAt, startDate, endDate)) return false;
      return true;
    });
  }, [goodsReceipts, effectiveBranchId, regionFilter, startDate, endDate]);

  // Tab KPIs
  const stockSummary = useMemo(() => {
    let onHand = 0;
    let reserved = 0;
    let damaged = 0;
    let value = 0;
    let lowCount = 0;
    for (const b of filteredBalances) {
      onHand += b.qtyOnHand;
      reserved += b.qtyReserved;
      damaged += b.qtyDamaged;
      value += b.qtyOnHand * b.unitPrice;
      if (b.qtyOnHand <= b.minStock) lowCount += 1;
    }
    return { onHand, reserved, damaged, value, lowCount };
  }, [filteredBalances]);

  const assetCostMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const m of maintenanceRecords) {
      const cost = m.status === 'COMPLETED' ? m.actualCost : m.estimatedCost;
      map.set(m.assetId, (map.get(m.assetId) || 0) + cost);
    }
    return map;
  }, [maintenanceRecords]);

  const assetSummary = useMemo(() => {
    const totalValue = filteredAssets.reduce((s, a) => s + a.purchasePrice, 0);
    const totalMaint = filteredAssets.reduce((s, a) => s + (assetCostMap.get(a.id) || 0), 0);
    const todayIso = new Date().toISOString().slice(0, 10);
    const in30Days = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
    const expiringSoon = filteredAssets.filter(
      (a) => a.warrantyUntil && a.warrantyUntil >= todayIso && a.warrantyUntil <= in30Days
    ).length;
    return { count: filteredAssets.length, totalValue, totalMaint, expiringSoon };
  }, [filteredAssets, assetCostMap]);

  const logisticsSummary = useMemo(() => {
    const approvedReqs = filteredRequests.filter((r) =>
      ['APPROVED', 'PARTIALLY_APPROVED', 'PROCESSING', 'READY_TO_SHIP', 'SHIPPED', 'COMPLETED'].includes(r.status)
    ).length;
    const dosScoped = distributionOrders.filter((d) => matchesScope(d.toBranchId)).length;
    const discrepancies = filteredReceipts.filter((r) => r.status === 'DISCREPANCY_REPORTED').length;
    return {
      totalRequests: filteredRequests.length,
      approvedReqs,
      dosScoped,
      totalShipments: filteredShipments.length,
      discrepancies,
    };
  }, [filteredRequests, distributionOrders, filteredShipments, filteredReceipts, effectiveBranchId, regionFilter]);

  const buildExportPayload = (): {
    filename: string;
    title: string;
    headers: string[];
    rows: Array<Array<string | number>>;
  } => {
    const prefix = mode === 'national' ? 'wms-nasional' : `wms-cabang-${effectiveBranchId.toLowerCase()}`;
    const stamp = new Date().toISOString().slice(0, 10);

    if (activeTab === 'STOCK_VALUATION') {
      return {
        filename: `${prefix}-stok-valuasi-${stamp}`,
        title: `Laporan Stok & Valuasi Gudang (${mode === 'national' ? 'Nasional' : effectiveBranchId})`,
        headers: [
          'Cabang',
          'Gudang',
          'Lokasi Rak',
          'SKU',
          'Nama Barang',
          'Stok Fisik',
          'Reserved',
          'Rusak',
          'Min Stok',
          'Harga Satuan (IDR)',
          'Nilai Valuasi (IDR)',
        ],
        rows: filteredBalances.map((b) => [
          b.branchName,
          b.warehouseName,
          b.locationCode || '-',
          b.sku,
          b.itemName,
          b.qtyOnHand,
          b.qtyReserved,
          b.qtyDamaged,
          b.minStock,
          b.unitPrice,
          b.qtyOnHand * b.unitPrice,
        ]),
      };
    }

    if (activeTab === 'ASSETS_WARRANTY') {
      return {
        filename: `${prefix}-aset-garansi-${stamp}`,
        title: `Daftar Aset Tetap, Garansi & Biaya Servis (${mode === 'national' ? 'Nasional' : effectiveBranchId})`,
        headers: [
          'Kode Aset',
          'Nama Aset',
          'Kategori',
          'Serial Number',
          'Cabang',
          'Penanggung Jawab',
          'Status',
          'Kondisi',
          'Tgl Beli',
          'Garansi s/d',
          'Nilai Perolehan (IDR)',
          'Biaya Servis (IDR)',
        ],
        rows: filteredAssets.map((a) => [
          a.assetCode,
          a.name,
          a.categoryName,
          a.serialNumber,
          a.branchName,
          a.custodianName || '-',
          a.status,
          a.condition,
          a.purchaseDate,
          a.warrantyUntil || '-',
          a.purchasePrice,
          assetCostMap.get(a.id) || 0,
        ]),
      };
    }

    if (activeTab === 'LEDGER_MOVEMENTS') {
      return {
        filename: `${prefix}-mutasi-ledger-${stamp}`,
        title: `Riwayat Ledger Transaksi Stok (${mode === 'national' ? 'Nasional' : effectiveBranchId})`,
        headers: [
          'Waktu',
          'Jenis Transaksi',
          'Nomor Referensi',
          'Cabang',
          'Gudang',
          'SKU',
          'Delta',
          'Saldo Sebelum',
          'Saldo Sesudah',
          'Alasan',
          'Pelaku',
        ],
        rows: filteredTransactions.map((t) => [
          formatTimestamp(t.createdAt),
          t.txType,
          t.referenceNo,
          t.branchId,
          warehouseBranchMap.get(t.warehouseId)?.name || t.warehouseId,
          t.sku,
          t.qtyDelta,
          t.balanceBefore,
          t.balanceAfter,
          t.reason,
          t.actorEmail,
        ]),
      };
    }

    return {
      filename: `${prefix}-permintaan-pengiriman-${stamp}`,
      title: `Laporan Permintaan & Pengiriman (${mode === 'national' ? 'Nasional' : effectiveBranchId})`,
      headers: [
        'Tipe Dokumen',
        'Nomor Dokumen',
        'Cabang Tujuan',
        'Detail / Ekspedisi',
        'Total Unit',
        'Status',
        'Waktu',
      ],
      rows: [
        ...filteredRequests.map((r) => [
          'REQUEST',
          r.requestNo,
          r.branchName,
          `${r.departmentName} (${r.requesterName})`,
          r.totalRequestedQty,
          r.status,
          formatTimestamp(r.createdAt),
        ]),
        ...filteredShipments.map((s) => [
          'SHIPMENT',
          `${s.shipmentNo} / ${s.trackingNo}`,
          s.toBranchName,
          `${s.carrierName} · DO ${s.doNo}`,
          s.totalQty,
          s.status,
          formatTimestamp(s.createdAt),
        ]),
      ],
    };
  };

  const handleExportCsv = () => {
    const payload = buildExportPayload();
    exportToCsv(payload.filename, payload.headers, payload.rows);
  };

  const handleExportExcel = () => {
    const payload = buildExportPayload();
    exportToExcel(payload.filename, payload.title, payload.headers, payload.rows);
  };

  const handleExportPdf = () => {
    const payload = buildExportPayload();
    const regionLabel =
      regionFilter === 'ALL'
        ? 'Semua Wilayah'
        : regions.find((r) => r.id === regionFilter)?.name || regionFilter;
    const branchLabel =
      effectiveBranchId === 'ALL'
        ? 'Semua Cabang'
        : branches.find((b) => b.id === effectiveBranchId)?.name || effectiveBranchId;
    const catLabel =
      categoryFilter === 'ALL'
        ? 'Semua Kategori'
        : categories.find((c) => c.id === categoryFilter)?.name || categoryFilter;
    const periodLabel =
      startDate || endDate ? `${startDate || '...'} s/d ${endDate || '...'}` : 'Semua Periode';
    const scopeLabel = `${mode === 'national' ? `${regionLabel} · ` : ''}${branchLabel} · ${catLabel} · ${periodLabel}`;
    const generatedBy = `${profile.fullName} (${profile.email})`;

    if (activeTab === 'STOCK_VALUATION') {
      exportToPdf({
        filename: payload.filename,
        title: payload.title,
        subtitle: 'Rekapitulasi saldo fisik, alokasi reserved, batas minimum stok, dan valuasi gudang.',
        scopeLabel,
        generatedBy,
        kpis: [
          { label: 'Total Stok Fisik', value: `${stockSummary.onHand.toLocaleString('id-ID')} unit` },
          { label: 'Valuasi Inventaris', value: formatIDR(stockSummary.value) },
          { label: 'Baris SKU Gudang', value: String(filteredBalances.length) },
          { label: 'Alert Stok Menipis', value: `${stockSummary.lowCount} SKU` },
        ],
        headers: payload.headers,
        rows: filteredBalances.map((b) => [
          b.branchName,
          b.warehouseName,
          b.locationCode || '-',
          b.sku,
          b.itemName,
          b.qtyOnHand.toLocaleString('id-ID'),
          b.qtyReserved.toLocaleString('id-ID'),
          b.qtyDamaged.toLocaleString('id-ID'),
          b.minStock.toLocaleString('id-ID'),
          formatIDR(b.unitPrice),
          formatIDR(b.qtyOnHand * b.unitPrice),
        ]),
        rightAlignColumns: [5, 6, 7, 8, 9, 10],
      });
      return;
    }

    if (activeTab === 'ASSETS_WARRANTY') {
      exportToPdf({
        filename: payload.filename,
        title: payload.title,
        subtitle: 'Daftar aset tetap perusahaan, penanggung jawab BAST, masa garansi, dan akumulasi biaya servis.',
        scopeLabel,
        generatedBy,
        kpis: [
          { label: 'Total Unit Aset', value: String(assetSummary.count) },
          { label: 'Nilai Perolehan', value: formatIDR(assetSummary.totalValue) },
          { label: 'Biaya Maintenance', value: formatIDR(assetSummary.totalMaint) },
          { label: 'Garansi <= 30 Hari', value: `${assetSummary.expiringSoon} unit` },
        ],
        headers: payload.headers,
        rows: filteredAssets.map((a) => [
          a.assetCode,
          a.name,
          a.categoryName,
          a.serialNumber,
          a.branchName,
          a.custodianName || '-',
          a.status,
          a.condition,
          a.purchaseDate,
          a.warrantyUntil || '-',
          formatIDR(a.purchasePrice),
          formatIDR(assetCostMap.get(a.id) || 0),
        ]),
        rightAlignColumns: [10, 11],
      });
      return;
    }

    if (activeTab === 'LEDGER_MOVEMENTS') {
      exportToPdf({
        filename: payload.filename,
        title: payload.title,
        subtitle: 'Jejak audit transaksi buku besar stok (Stock In, Stock Out, Transfer, Adjustment, Opname).',
        scopeLabel,
        generatedBy,
        kpis: [
          { label: 'Entri Ledger', value: String(filteredTransactions.length) },
          {
            label: 'Total Net Delta',
            value: String(filteredTransactions.reduce((s, t) => s + t.qtyDelta, 0)),
          },
          { label: 'Cakupan Mode', value: mode === 'national' ? 'Nasional' : effectiveBranchId },
          { label: 'Integritas', value: 'Append-Only Ledger' },
        ],
        headers: payload.headers,
        rows: payload.rows,
        rightAlignColumns: [6, 7, 8],
      });
      return;
    }

    exportToPdf({
      filename: payload.filename,
      title: payload.title,
      subtitle: 'Ringkasan pengajuan barang cabang, realisasi Distribution Order, pengiriman resi, dan BAST.',
      scopeLabel,
      generatedBy,
      kpis: [
        { label: 'Total Pengajuan', value: String(logisticsSummary.totalRequests) },
        { label: 'Disetujui / Proses', value: String(logisticsSummary.approvedReqs) },
        { label: 'Pengiriman Ekspedisi', value: String(logisticsSummary.totalShipments) },
        { label: 'Selisih / Discrepancy', value: String(logisticsSummary.discrepancies) },
      ],
      headers: payload.headers,
      rows: payload.rows,
      rightAlignColumns: [4],
    });
  };

  return (
    <div className="space-y-5">
      {/* Control & Export Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3 print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'STOCK_VALUATION', label: 'Stok & Valuasi' },
                { id: 'ASSETS_WARRANTY', label: 'Aset & Garansi' },
                { id: 'LEDGER_MOVEMENTS', label: 'Mutasi Ledger' },
                { id: 'REQUESTS_LOGISTICS', label: 'Permintaan & Pengiriman' },
              ] as Array<{ id: ReportTab; label: string }>
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`min-h-[38px] px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${
                  activeTab === tab.id
                    ? 'bg-[#0F4C81] text-white border-[#0F4C81]'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportCsv}
              className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Ekspor CSV</span>
            </button>
            <button
              type="button"
              onClick={handleExportExcel}
              className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-lg whitespace-nowrap cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Ekspor Excel (.xls)</span>
            </button>
            <button
              type="button"
              onClick={handleExportPdf}
              className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#0F4C81] hover:bg-[#0B3A63] rounded-lg whitespace-nowrap cursor-pointer"
            >
              <FileDown className="w-3.5 h-3.5" />
              <span>Unduh PDF</span>
            </button>
            <button
              type="button"
              onClick={printReportSection}
              className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg whitespace-nowrap cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Cetak</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 pt-1 border-t border-slate-100">
          <div className="relative lg:col-span-2">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari SKU, kode aset, nomor dokumen, cabang..."
              className="w-full h-9 pl-9 pr-3 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
            />
          </div>

          {mode === 'national' && (
            <select
              value={regionFilter}
              onChange={(e) => setRegionFilter(e.target.value)}
              className="h-9 px-3 text-xs border border-slate-200 rounded-lg bg-white text-slate-700"
            >
              <option value="ALL">Semua Wilayah</option>
              {regions.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.code} — {r.name}
                </option>
              ))}
            </select>
          )}

          <select
            value={effectiveBranchId}
            onChange={(e) => setBranchFilter(e.target.value)}
            disabled={mode === 'branch' && !isAdmin}
            className="h-9 px-3 text-xs border border-slate-200 rounded-lg bg-white text-slate-700 disabled:bg-slate-50"
          >
            {mode === 'national' && <option value="ALL">Semua Cabang</option>}
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.code} — {b.name}
              </option>
            ))}
          </select>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="h-9 px-3 text-xs border border-slate-200 rounded-lg bg-white text-slate-700"
          >
            <option value="ALL">Semua Kategori</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.code} — {c.name}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-1.5">
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              aria-label="Tanggal mulai"
              className="w-full h-9 px-2 text-xs border border-slate-200 rounded-lg bg-white text-slate-700"
            />
            <span className="text-slate-400 text-xs">-</span>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              aria-label="Tanggal akhir"
              className="w-full h-9 px-2 text-xs border border-slate-200 rounded-lg bg-white text-slate-700"
            />
          </div>
        </div>
      </div>

      {/* Print Header */}
      <div className="hidden print:block border-b border-slate-300 pb-3 mb-4">
        <div className="text-lg font-bold text-slate-900">
          WMS PUSAT — {mode === 'national' ? 'Laporan Operasional Nasional' : `Laporan Operasional Cabang (${effectiveBranchId})`}
        </div>
        <div className="text-xs text-slate-600 mt-0.5">
          Dicetak oleh: {profile.fullName} ({profile.email}) · Tanggal: {new Date().toLocaleString('id-ID')}
        </div>
      </div>

      {/* Summary Strip */}
      {activeTab === 'STOCK_VALUATION' && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-[11px] font-medium text-slate-500">Total Unit Tersedia</div>
            <div className="mt-1 text-xl font-bold text-slate-900 font-mono tabular-nums">
              {stockSummary.onHand.toLocaleString('id-ID')}
            </div>
            <div className="mt-1 text-[11px] text-slate-500 font-mono tabular-nums">
              Reserved: {stockSummary.reserved.toLocaleString('id-ID')} · Rusak: {stockSummary.damaged.toLocaleString('id-ID')}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-[11px] font-medium text-slate-500">Valuasi Inventaris</div>
            <div className="mt-1 text-xl font-bold text-[#0F4C81] font-mono tabular-nums">
              {formatIDR(stockSummary.value)}
            </div>
            <div className="mt-1 text-[11px] text-slate-500">Berdasarkan harga satuan master</div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-[11px] font-medium text-slate-500">Posisi SKU Gudang</div>
            <div className="mt-1 text-xl font-bold text-slate-900 font-mono tabular-nums">
              {filteredBalances.length}
            </div>
            <div className="mt-1 text-[11px] text-slate-500">Baris saldo terfilter</div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-[11px] font-medium text-slate-500">Peringatan Stok Minimum</div>
            <div className="mt-1 text-xl font-bold text-amber-700 font-mono tabular-nums">
              {stockSummary.lowCount}
            </div>
            <div className="mt-1 text-[11px] text-slate-500">SKU di bawah/setara min stok</div>
          </div>
        </div>
      )}

      {activeTab === 'ASSETS_WARRANTY' && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-[11px] font-medium text-slate-500">Total Unit Aset</div>
            <div className="mt-1 text-xl font-bold text-slate-900 font-mono tabular-nums">
              {assetSummary.count}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-[11px] font-medium text-slate-500">Nilai Perolehan Aset</div>
            <div className="mt-1 text-xl font-bold text-[#0F4C81] font-mono tabular-nums">
              {formatIDR(assetSummary.totalValue)}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-[11px] font-medium text-slate-500">Total Biaya Maintenance</div>
            <div className="mt-1 text-xl font-bold text-slate-900 font-mono tabular-nums">
              {formatIDR(assetSummary.totalMaint)}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-[11px] font-medium text-slate-500">Garansi Habis ≤ 30 Hari</div>
            <div className="mt-1 text-xl font-bold text-amber-700 font-mono tabular-nums">
              {assetSummary.expiringSoon}
            </div>
          </div>
        </div>
      )}

      {activeTab === 'LEDGER_MOVEMENTS' && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-center justify-between text-xs">
          <div className="flex items-center gap-2 text-slate-700 font-medium">
            <FileText className="w-4 h-4 text-[#0F4C81]" />
            <span>Menampilkan {filteredTransactions.length} entri mutasi ledger sesuai filter periode &amp; cakupan.</span>
          </div>
          <span className="font-mono text-slate-500 tabular-nums">
            Total Net Delta: {filteredTransactions.reduce((s, t) => s + t.qtyDelta, 0)}
          </span>
        </div>
      )}

      {activeTab === 'REQUESTS_LOGISTICS' && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-[11px] font-medium text-slate-500">Total Pengajuan Cabang</div>
            <div className="mt-1 text-xl font-bold text-slate-900 font-mono tabular-nums">
              {logisticsSummary.totalRequests}
            </div>
            <div className="mt-1 text-[11px] text-slate-500">
              Disetujui/Proses: {logisticsSummary.approvedReqs}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-[11px] font-medium text-slate-500">Distribution Orders</div>
            <div className="mt-1 text-xl font-bold text-[#0F4C81] font-mono tabular-nums">
              {logisticsSummary.dosScoped}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-[11px] font-medium text-slate-500">Pengiriman Ekspedisi</div>
            <div className="mt-1 text-xl font-bold text-slate-900 font-mono tabular-nums">
              {logisticsSummary.totalShipments}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-[11px] font-medium text-slate-500">Selisih / Discrepancy BAST</div>
            <div className="mt-1 text-xl font-bold text-amber-700 font-mono tabular-nums">
              {logisticsSummary.discrepancies}
            </div>
          </div>
        </div>
      )}

      {/* Report Data Tables */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          {activeTab === 'STOCK_VALUATION' && (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold text-slate-500">
                  <th className="py-2.5 px-4">Cabang &amp; Gudang</th>
                  <th className="py-2.5 px-4">SKU &amp; Barang</th>
                  <th className="py-2.5 px-4 text-right">Fisik</th>
                  <th className="py-2.5 px-4 text-right">Reserved</th>
                  <th className="py-2.5 px-4 text-right">Min Stok</th>
                  <th className="py-2.5 px-4 text-right">Valuasi (IDR)</th>
                  <th className="py-2.5 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredBalances.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-500">
                      Tidak ada saldo gudang sesuai filter laporan.
                    </td>
                  </tr>
                ) : (
                  filteredBalances.map((b) => {
                    const status =
                      b.qtyOnHand === 0
                        ? 'OUT_OF_STOCK'
                        : b.qtyOnHand <= b.minStock
                        ? 'LOW_STOCK'
                        : 'NOMINAL';
                    return (
                      <tr key={b.id} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-4">
                          <div className="font-medium text-slate-900">{b.branchName}</div>
                          <div className="text-[11px] text-slate-500">
                            {b.warehouseName} · {b.locationCode}
                          </div>
                        </td>
                        <td className="py-2.5 px-4">
                          <div className="font-mono font-semibold text-[#0F4C81]">{b.sku}</div>
                          <div className="text-slate-700">{b.itemName}</div>
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono font-semibold tabular-nums">
                          {b.qtyOnHand}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono text-slate-500 tabular-nums">
                          {b.qtyReserved}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono text-slate-500 tabular-nums">
                          {b.minStock}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono font-semibold text-slate-900 tabular-nums">
                          {formatIDR(b.qtyOnHand * b.unitPrice)}
                        </td>
                        <td className="py-2.5 px-4">
                          <StatusText status={status} />
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          )}

          {activeTab === 'ASSETS_WARRANTY' && (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold text-slate-500">
                  <th className="py-2.5 px-4">Kode &amp; Nama Aset</th>
                  <th className="py-2.5 px-4">Cabang &amp; Penanggung Jawab</th>
                  <th className="py-2.5 px-4">Status &amp; Kondisi</th>
                  <th className="py-2.5 px-4">Garansi s/d</th>
                  <th className="py-2.5 px-4 text-right">Perolehan (IDR)</th>
                  <th className="py-2.5 px-4 text-right">Biaya Servis</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredAssets.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-slate-500">
                      Tidak ada data aset sesuai filter laporan.
                    </td>
                  </tr>
                ) : (
                  filteredAssets.map((a) => (
                    <tr key={a.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-4">
                        <div className="font-mono font-semibold text-[#0F4C81]">{a.assetCode}</div>
                        <div className="font-medium text-slate-900">{a.name}</div>
                        <div className="text-[11px] font-mono text-slate-500">SN: {a.serialNumber}</div>
                      </td>
                      <td className="py-2.5 px-4">
                        <div className="text-slate-800">{a.branchName}</div>
                        <div className="text-[11px] text-slate-500">
                          {a.custodianName || 'Gudang / Belum Ditugaskan'}
                        </div>
                      </td>
                      <td className="py-2.5 px-4">
                        <div className="flex flex-col gap-1">
                          <StatusText status={a.status} />
                          <StatusText status={a.condition} />
                        </div>
                      </td>
                      <td className="py-2.5 px-4 font-mono text-slate-700 tabular-nums">
                        {a.warrantyUntil || '-'}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono font-semibold tabular-nums">
                        {formatIDR(a.purchasePrice)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-slate-700 tabular-nums">
                        {formatIDR(assetCostMap.get(a.id) || 0)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {activeTab === 'LEDGER_MOVEMENTS' && (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold text-slate-500">
                  <th className="py-2.5 px-4">Waktu</th>
                  <th className="py-2.5 px-4">Transaksi &amp; Referensi</th>
                  <th className="py-2.5 px-4">SKU &amp; Gudang</th>
                  <th className="py-2.5 px-4 text-right">Delta</th>
                  <th className="py-2.5 px-4 text-right">Saldo Akhir</th>
                  <th className="py-2.5 px-4">Alasan &amp; Pelaku</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredTransactions.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-slate-500">
                      Tidak ada transaksi ledger sesuai filter laporan.
                    </td>
                  </tr>
                ) : (
                  filteredTransactions.map((t) => (
                    <tr key={t.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-4 font-mono text-[11px] text-slate-500 whitespace-nowrap tabular-nums">
                        {formatTimestamp(t.createdAt)}
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <div className="font-mono font-semibold text-[#0F4C81]">{t.txType}</div>
                        <div className="font-mono text-[11px] text-slate-500">{t.referenceNo}</div>
                      </td>
                      <td className="py-2.5 px-4">
                        <div className="font-mono font-semibold text-slate-900">{t.sku}</div>
                        <div className="text-[11px] text-slate-500">
                          {warehouseBranchMap.get(t.warehouseId)?.name || t.warehouseId}
                        </div>
                      </td>
                      <td
                        className={`py-2.5 px-4 text-right font-mono font-bold tabular-nums ${
                          t.qtyDelta > 0 ? 'text-emerald-700' : t.qtyDelta < 0 ? 'text-red-700' : 'text-slate-600'
                        }`}
                      >
                        {t.qtyDelta > 0 ? `+${t.qtyDelta}` : t.qtyDelta}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono font-semibold text-slate-900 tabular-nums">
                        {t.balanceAfter}
                      </td>
                      <td className="py-2.5 px-4 max-w-xs">
                        <div className="text-slate-800">{t.reason}</div>
                        <div className="text-[11px] text-slate-400">{t.actorEmail}</div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {activeTab === 'REQUESTS_LOGISTICS' && (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold text-slate-500">
                  <th className="py-2.5 px-4">Jenis &amp; Nomor Dokumen</th>
                  <th className="py-2.5 px-4">Cabang</th>
                  <th className="py-2.5 px-4">Detail</th>
                  <th className="py-2.5 px-4 text-right">Kuantitas</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4">Waktu</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredRequests.length === 0 && filteredShipments.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-slate-500">
                      Tidak ada data permintaan atau pengiriman sesuai filter.
                    </td>
                  </tr>
                ) : (
                  <>
                    {filteredRequests.map((r) => (
                      <tr key={r.id} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-4 whitespace-nowrap">
                          <div className="text-[11px] font-semibold text-slate-500">REQUEST</div>
                          <div className="font-mono font-semibold text-[#0F4C81]">{r.requestNo}</div>
                        </td>
                        <td className="py-2.5 px-4">{r.branchName}</td>
                        <td className="py-2.5 px-4">
                          {r.departmentName} · Pemohon: {r.requesterName}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                          {r.totalRequestedQty}
                        </td>
                        <td className="py-2.5 px-4">
                          <StatusText status={r.status} />
                        </td>
                        <td className="py-2.5 px-4 font-mono text-[11px] text-slate-500 whitespace-nowrap tabular-nums">
                          {formatTimestamp(r.createdAt)}
                        </td>
                      </tr>
                    ))}
                    {filteredShipments.map((s) => (
                      <tr key={s.id} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-4 whitespace-nowrap">
                          <div className="text-[11px] font-semibold text-slate-500">SHIPMENT</div>
                          <div className="font-mono font-semibold text-[#0F4C81]">{s.shipmentNo}</div>
                        </td>
                        <td className="py-2.5 px-4">{s.toBranchName}</td>
                        <td className="py-2.5 px-4">
                          {s.carrierName} · Resi <span className="font-mono">{s.trackingNo}</span>
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                          {s.totalQty}
                        </td>
                        <td className="py-2.5 px-4">
                          <StatusText status={s.status} />
                        </td>
                        <td className="py-2.5 px-4 font-mono text-[11px] text-slate-500 whitespace-nowrap tabular-nums">
                          {formatTimestamp(s.createdAt)}
                        </td>
                      </tr>
                    ))}
                  </>
                )}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
};
