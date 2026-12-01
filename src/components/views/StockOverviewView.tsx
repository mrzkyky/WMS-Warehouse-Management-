import React, { useMemo, useState } from 'react';
import { ArrowLeftRight, Plus, Search } from 'lucide-react';
import {
  Branch,
  InventoryBalance,
  ItemCategory,
  ItemMaster,
  Region,
  UserProfile,
  Warehouse,
} from '../../types/wms';
import { executeInventoryTransaction } from '../../services/wmsService';
import { formatIDR } from './NationalDashboard';
import { Modal } from '../Modal';
import { StatusText } from '../StatusText';

interface StockOverviewViewProps {
  profile: UserProfile;
  isAdmin: boolean;
  canOperateStock: boolean;
  regions: Region[];
  branches: Branch[];
  warehouses: Warehouse[];
  categories: ItemCategory[];
  items: ItemMaster[];
  balances: InventoryBalance[];
  onQuickTransfer: (fromWhId: string, itemId: string) => void;
}

type TxModalMode =
  | 'STOCK_IN'
  | 'STOCK_OUT'
  | 'ADJUSTMENT'
  | 'RESERVATION'
  | 'RELEASE_RESERVATION'
  | 'DAMAGE_WRITE_OFF';

export const StockOverviewView: React.FC<StockOverviewViewProps> = ({
  profile,
  isAdmin,
  canOperateStock,
  regions,
  branches,
  warehouses,
  categories,
  items,
  balances,
  onQuickTransfer,
}) => {
  const [search, setSearch] = useState('');
  const [regionFilter, setRegionFilter] = useState('ALL');
  const [whFilter, setWhFilter] = useState('ALL');
  const [catFilter, setCatFilter] = useState('ALL');
  const [healthFilter, setHealthFilter] = useState<'ALL' | 'LOW' | 'EMPTY' | 'RESERVED'>('ALL');

  const [txModalOpen, setTxModalOpen] = useState(false);
  const [txType, setTxType] = useState<TxModalMode>('STOCK_IN');
  const [txWarehouseId, setTxWarehouseId] = useState('');
  const [txItemId, setTxItemId] = useState('');
  const [txQty, setTxQty] = useState('10');
  const [txRef, setTxRef] = useState('');
  const [txReason, setTxReason] = useState('');
  const [txLoc, setTxLoc] = useState('');
  const [saving, setSaving] = useState(false);
  const [txError, setTxError] = useState<string | null>(null);

  const scopedWarehouses = useMemo(
    () => warehouses.filter((w) => isAdmin || w.branchId === profile.branchId),
    [warehouses, isAdmin, profile.branchId]
  );

  const openTxModal = (mode: TxModalMode, bal?: InventoryBalance) => {
    setTxType(mode);
    setTxWarehouseId(bal?.warehouseId || scopedWarehouses[0]?.id || '');
    setTxItemId(bal?.itemId || items[0]?.id || '');
    setTxQty(mode === 'ADJUSTMENT' ? '1' : '5');
    setTxRef(`TX-${new Date().getFullYear()}-${Date.now().toString().slice(-4)}`);
    setTxReason('');
    setTxLoc(bal?.locationCode || 'ZONE-A');
    setTxError(null);
    setTxModalOpen(true);
  };

  const handleSubmitTx = async (e: React.FormEvent) => {
    e.preventDefault();
    const wh = warehouses.find((w) => w.id === txWarehouseId);
    const itm = items.find((i) => i.id === txItemId);
    if (!wh || !itm) return;
    setSaving(true);
    setTxError(null);
    try {
      await executeInventoryTransaction({
        txType,
        warehouse: wh,
        item: itm,
        qty: Number(txQty),
        referenceNo: txRef,
        reason: txReason,
        locationCode: txLoc,
        actor: profile,
      });
      setTxModalOpen(false);
    } catch (err) {
      setTxError(err instanceof Error ? err.message : 'Gagal mengeksekusi transaksi stok.');
    } finally {
      setSaving(false);
    }
  };

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return balances.filter((b) => {
      if (!isAdmin && b.branchId !== profile.branchId) return false;
      if (regionFilter !== 'ALL' && b.regionId !== regionFilter) return false;
      if (whFilter !== 'ALL' && b.warehouseId !== whFilter) return false;
      if (catFilter !== 'ALL' && b.categoryId !== catFilter) return false;
      if (healthFilter === 'LOW' && !(b.qtyOnHand > 0 && b.qtyOnHand <= b.minStock)) return false;
      if (healthFilter === 'EMPTY' && b.qtyOnHand !== 0) return false;
      if (healthFilter === 'RESERVED' && b.qtyReserved <= 0) return false;
      if (!q) return true;
      return (
        b.sku.toLowerCase().includes(q) ||
        b.itemName.toLowerCase().includes(q) ||
        b.warehouseName.toLowerCase().includes(q) ||
        b.branchName.toLowerCase().includes(q)
      );
    });
  }, [balances, isAdmin, profile.branchId, regionFilter, whFilter, catFilter, healthFilter, search]);

  const summary = useMemo(() => {
    const onHand = filtered.reduce((s, b) => s + b.qtyOnHand, 0);
    const reserved = filtered.reduce((s, b) => s + b.qtyReserved, 0);
    const damaged = filtered.reduce((s, b) => s + b.qtyDamaged, 0);
    const val = filtered.reduce((s, b) => s + b.qtyOnHand * b.unitPrice, 0);
    return { onHand, reserved, available: onHand - reserved, damaged, val };
  }, [filtered]);

  return (
    <div className="space-y-5">
      {/* Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Fisik On-Hand</div>
          <div className="mt-1 font-display text-lg font-bold text-slate-900 tabular-nums">
            {summary.onHand.toLocaleString('id-ID')} unit
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Tersedia Bebas (Available)</div>
          <div className="mt-1 font-display text-lg font-bold text-emerald-700 tabular-nums">
            {summary.available.toLocaleString('id-ID')} unit
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Direservasi (Reserved)</div>
          <div className="mt-1 font-display text-lg font-bold text-[#0F4C81] tabular-nums">
            {summary.reserved.toLocaleString('id-ID')} unit
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Valuasi Stok Tampil</div>
          <div className="mt-1 font-display text-lg font-bold text-slate-900 tabular-nums">
            {formatIDR(summary.val)}
          </div>
        </div>
      </div>

      {/* Filters & Primary CTA */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari SKU, barang, atau gudang..."
              className="w-full h-9 pl-9 pr-3 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
            />
          </div>

          {isAdmin && (
            <select
              value={regionFilter}
              onChange={(e) => setRegionFilter(e.target.value)}
              className="h-9 px-3 text-xs border border-slate-200 rounded-lg bg-white text-slate-700"
            >
              <option value="ALL">Semua Wilayah</option>
              {regions.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.code}
                </option>
              ))}
            </select>
          )}

          <select
            value={whFilter}
            onChange={(e) => setWhFilter(e.target.value)}
            className="h-9 px-3 text-xs border border-slate-200 rounded-lg bg-white text-slate-700"
          >
            <option value="ALL">Semua Gudang</option>
            {scopedWarehouses.map((w) => (
              <option key={w.id} value={w.id}>
                {w.code} — {w.name}
              </option>
            ))}
          </select>

          <select
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value)}
            className="h-9 px-3 text-xs border border-slate-200 rounded-lg bg-white text-slate-700"
          >
            <option value="ALL">Semua Kategori</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.code}
              </option>
            ))}
          </select>

          <select
            value={healthFilter}
            onChange={(e) => setHealthFilter(e.target.value as typeof healthFilter)}
            className="h-9 px-3 text-xs border border-slate-200 rounded-lg bg-white text-slate-700"
          >
            <option value="ALL">Semua Kondisi</option>
            <option value="LOW">Stok Menipis</option>
            <option value="EMPTY">Stok Kosong</option>
            <option value="RESERVED">Ada Reservasi</option>
          </select>
        </div>

        {canOperateStock && (
          <button
            type="button"
            onClick={() => openTxModal('STOCK_IN')}
            disabled={scopedWarehouses.length === 0 || items.length === 0}
            className="min-h-[38px] inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-white bg-[#0F4C81] hover:bg-[#0B3A63] disabled:opacity-50 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Catat Transaksi Stok</span>
          </button>
        )}
      </div>

      {/* Balances Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                <th className="py-2.5 px-4">SKU &amp; Barang</th>
                <th className="py-2.5 px-4">Gudang &amp; Lokasi</th>
                <th className="py-2.5 px-4 text-right">On-Hand</th>
                <th className="py-2.5 px-4 text-right">Reserved</th>
                <th className="py-2.5 px-4 text-right">Available</th>
                <th className="py-2.5 px-4 text-right">Rusak</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-4 text-right">Aksi Cepat</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-500">
                    Tidak ada posisi stok yang sesuai dengan filter.
                  </td>
                </tr>
              ) : (
                filtered.map((bal) => {
                  const available = bal.qtyOnHand - bal.qtyReserved;
                  const status =
                    bal.qtyOnHand === 0
                      ? 'OUT_OF_STOCK'
                      : bal.qtyOnHand <= bal.minStock
                      ? 'LOW_STOCK'
                      : 'NOMINAL';
                  return (
                    <tr key={bal.id} className="hover:bg-slate-50/80">
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">{bal.itemName}</div>
                        <div className="font-mono text-[11px] text-[#0F4C81]">{bal.sku}</div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="text-slate-800">{bal.warehouseName}</div>
                        <div className="font-mono text-[11px] text-slate-500">
                          {bal.locationCode || '-'} · {branches.find((b) => b.id === bal.branchId)?.code || bal.branchId}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums text-slate-900">
                        {bal.qtyOnHand}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600">
                        {bal.qtyReserved}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums text-emerald-700">
                        {available}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-500">
                        {bal.qtyDamaged}
                      </td>
                      <td className="py-3 px-4">
                        <StatusText status={status} />
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {canOperateStock && (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openTxModal('STOCK_IN', bal)}
                              className="px-2 py-1 text-[11px] font-medium text-[#0F4C81] hover:bg-sky-50 rounded cursor-pointer"
                            >
                              +Masuk
                            </button>
                            <button
                              type="button"
                              onClick={() => openTxModal('STOCK_OUT', bal)}
                              disabled={available <= 0}
                              className="px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40 rounded cursor-pointer"
                            >
                              -Keluar
                            </button>
                            <button
                              type="button"
                              onClick={() => onQuickTransfer(bal.warehouseId, bal.itemId)}
                              disabled={available <= 0}
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40 rounded cursor-pointer"
                              title="Transfer ke gudang lain"
                            >
                              <ArrowLeftRight className="w-3 h-3" />
                              <span>Transfer</span>
                            </button>
                          </div>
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

      {/* Stock Transaction Modal */}
      <Modal
        open={txModalOpen}
        onClose={() => setTxModalOpen(false)}
        title="Eksekusi Transaksi Ledger Inventaris"
        subtitle="Setiap perubahan stok dicatat ke inventory_transactions secara atomik"
      >
        <form onSubmit={handleSubmitTx} className="space-y-4 text-xs">
          {txError && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-700">
              {txError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Jenis Transaksi</label>
              <select
                value={txType}
                onChange={(e) => setTxType(e.target.value as TxModalMode)}
                className="w-full h-9 px-3 border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-[#0F4C81]"
              >
                <option value="STOCK_IN">STOCK_IN (Barang Masuk)</option>
                <option value="STOCK_OUT">STOCK_OUT (Barang Keluar)</option>
                <option value="ADJUSTMENT">ADJUSTMENT (Penyesuaian +/-)</option>
                <option value="RESERVATION">RESERVATION (Kunci Stok)</option>
                <option value="RELEASE_RESERVATION">RELEASE_RESERVATION (Lepas Kunci)</option>
                <option value="DAMAGE_WRITE_OFF">DAMAGE_WRITE_OFF (Catat Barang Rusak)</option>
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Nomor Referensi</label>
              <input
                required
                value={txRef}
                onChange={(e) => setTxRef(e.target.value)}
                className="w-full h-9 px-3 border border-slate-200 rounded-lg font-mono uppercase focus:outline-none focus:border-[#0F4C81]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Gudang</label>
              <select
                required
                value={txWarehouseId}
                onChange={(e) => setTxWarehouseId(e.target.value)}
                className="w-full h-9 px-3 border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-[#0F4C81]"
              >
                {scopedWarehouses.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.code} — {w.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">SKU Barang</label>
              <select
                required
                value={txItemId}
                onChange={(e) => setTxItemId(e.target.value)}
                className="w-full h-9 px-3 border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-[#0F4C81]"
              >
                {items.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.sku} — {i.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                {txType === 'ADJUSTMENT' ? 'Selisih Kuantitas (+/-)' : 'Kuantitas'}
              </label>
              <input
                type="number"
                required
                min={txType === 'ADJUSTMENT' ? undefined : 1}
                value={txQty}
                onChange={(e) => setTxQty(e.target.value)}
                className="w-full h-9 px-3 border border-slate-200 rounded-lg font-mono focus:outline-none focus:border-[#0F4C81]"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Kode Lokasi Rak/Bin</label>
              <input
                value={txLoc}
                onChange={(e) => setTxLoc(e.target.value)}
                placeholder="JKT-ZA-01-R1-B1"
                className="w-full h-9 px-3 border border-slate-200 rounded-lg font-mono uppercase focus:outline-none focus:border-[#0F4C81]"
              />
            </div>
          </div>

          <div>
            <label className="block font-medium text-slate-700 mb-1">Alasan / Keterangan Transaksi</label>
            <input
              required
              minLength={3}
              value={txReason}
              onChange={(e) => setTxReason(e.target.value)}
              placeholder="Contoh: Penerimaan PO vendor #PO-2026-102 atau Pengeluaran operasional cabang"
              className="w-full h-9 px-3 border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
            />
          </div>

          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setTxModalOpen(false)}
              className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#0F4C81] hover:bg-[#0B3A63] rounded-lg disabled:opacity-50"
            >
              {saving ? 'Memproses...' : 'Posting Transaksi Ledger'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
