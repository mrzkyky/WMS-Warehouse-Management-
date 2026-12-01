import React, { useMemo, useState } from 'react';
import { ArrowRight, Network, Search } from 'lucide-react';
import { InventoryBalance, ItemMaster, Warehouse } from '../../types/wms';
import { StatusText } from '../StatusText';

interface InterBranchStockViewProps {
  canOperateStock: boolean;
  items: ItemMaster[];
  warehouses: Warehouse[];
  balances: InventoryBalance[];
  onCreateRecommendedTransfer: (fromWhId: string, toWhId: string, itemId: string, qty: number) => void;
}

export const InterBranchStockView: React.FC<InterBranchStockViewProps> = ({
  canOperateStock,
  items,
  warehouses,
  balances,
  onCreateRecommendedTransfer,
}) => {
  const [search, setSearch] = useState('');
  const [selectedSkuId, setSelectedSkuId] = useState<string>('ALL');

  const matchingItems = useMemo(() => {
    const q = search.toLowerCase();
    return items.filter((i) => {
      if (selectedSkuId !== 'ALL' && i.id !== selectedSkuId) return false;
      if (!q) return true;
      return i.sku.toLowerCase().includes(q) || i.name.toLowerCase().includes(q) || i.brand.toLowerCase().includes(q);
    });
  }, [items, selectedSkuId, search]);

  const transferRecommendations = useMemo(() => {
    const recs: Array<{
      item: ItemMaster;
      needing: InventoryBalance;
      surplus: InventoryBalance;
      suggestedQty: number;
    }> = [];

    for (const itm of matchingItems) {
      const itemBals = balances.filter((b) => b.itemId === itm.id);
      const needingList = itemBals.filter((b) => b.qtyOnHand <= itm.minStock);
      const surplusList = itemBals
        .filter((b) => b.qtyOnHand - b.qtyReserved > itm.minStock * 2)
        .sort((a, b) => (b.qtyOnHand - b.qtyReserved) - (a.qtyOnHand - a.qtyReserved));

      if (surplusList.length === 0) continue;
      const bestSurplus = surplusList[0];
      const surplusAvailable = bestSurplus.qtyOnHand - bestSurplus.qtyReserved - itm.minStock;

      for (const need of needingList) {
        if (need.warehouseId === bestSurplus.warehouseId) continue;
        const neededQty = Math.max(1, itm.minStock * 2 - need.qtyOnHand);
        const suggestedQty = Math.min(neededQty, surplusAvailable);
        if (suggestedQty > 0) {
          recs.push({ item: itm, needing: need, surplus: bestSurplus, suggestedQty });
        }
      }
    }
    return recs;
  }, [matchingItems, balances]);

  return (
    <div className="space-y-5">
      {/* National SKU Search Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <div className="relative flex-1 min-w-[220px] max-w-md">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari barang secara nasional (mis: Switch, UPS, Scanner)..."
              className="w-full h-9 pl-9 pr-3 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
            />
          </div>

          <select
            value={selectedSkuId}
            onChange={(e) => setSelectedSkuId(e.target.value)}
            className="h-9 px-3 text-xs border border-slate-200 rounded-lg bg-white text-slate-700"
          >
            <option value="ALL">Semua SKU Nasional ({items.length})</option>
            {items.map((i) => (
              <option key={i.id} value={i.id}>
                {i.sku} — {i.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-1.5 text-xs text-slate-500">
          <Network className="w-3.5 h-3.5 text-[#0F4C81]" />
          <span>Transparansi Lintas {warehouses.length} Gudang</span>
        </div>
      </div>

      {/* Internal Transfer Recommendations */}
      {transferRecommendations.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50/70">
            <h3 className="text-sm font-semibold text-slate-900">
              Rekomendasi Transfer Internal Antar-Cabang ({transferRecommendations.length})
            </h3>
            <p className="text-xs text-slate-500">
              Pencocokan otomatis antara gudang berkekurangan/kosong dengan gudang yang memiliki stok berlebih
            </p>
          </div>
          <div className="divide-y divide-slate-100">
            {transferRecommendations.map((rec) => (
              <div
                key={`${rec.item.id}_${rec.needing.warehouseId}`}
                className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
              >
                <div>
                  <div className="font-semibold text-slate-900">
                    {rec.item.sku} · {rec.item.name}
                  </div>
                  <div className="mt-1 text-slate-600">
                    <span className="font-medium text-red-700">{rec.needing.branchName}</span> (sisa{' '}
                    <span className="font-mono font-semibold">{rec.needing.qtyOnHand}</span>, min{' '}
                    <span className="font-mono">{rec.item.minStock}</span>) dapat dipasok dari{' '}
                    <span className="font-medium text-[#0F4C81]">{rec.surplus.warehouseName}</span> (tersedia{' '}
                    <span className="font-mono font-semibold">
                      {rec.surplus.qtyOnHand - rec.surplus.qtyReserved}
                    </span>
                    ).
                  </div>
                </div>
                {canOperateStock && (
                  <button
                    type="button"
                    onClick={() =>
                      onCreateRecommendedTransfer(
                        rec.surplus.warehouseId,
                        rec.needing.warehouseId,
                        rec.item.id,
                        rec.suggestedQty
                      )
                    }
                    className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#0F4C81] hover:bg-[#0B3A63] rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <span>Transfer {rec.suggestedQty} {rec.item.unit}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* National Availability Matrix per SKU */}
      <div className="space-y-4">
        {matchingItems.map((itm) => {
          const rows = balances.filter((b) => b.itemId === itm.id);
          const totalOnHand = rows.reduce((s, r) => s + r.qtyOnHand, 0);
          const totalAvailable = rows.reduce((s, r) => s + (r.qtyOnHand - r.qtyReserved), 0);

          return (
            <div key={itm.id} className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-mono text-xs font-semibold text-[#0F4C81]">{itm.sku}</span>
                  <span className="mx-2 text-slate-300">·</span>
                  <span className="text-sm font-semibold text-slate-900">{itm.name}</span>
                </div>
                <div className="text-xs font-mono tabular-nums text-slate-600">
                  Nasional: <strong className="text-slate-900">{totalOnHand}</strong> on-hand ·{' '}
                  <strong className="text-emerald-700">{totalAvailable}</strong> tersedia · Min/Cabang:{' '}
                  {itm.minStock}
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-100 bg-slate-50/50 text-[11px] font-semibold text-slate-500">
                      <th className="py-2 px-4">Cabang &amp; Gudang</th>
                      <th className="py-2 px-4 text-right">On-Hand</th>
                      <th className="py-2 px-4 text-right">Reserved</th>
                      <th className="py-2 px-4 text-right">Tersedia</th>
                      <th className="py-2 px-4">Status Ketersediaan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {rows.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-4 px-4 text-slate-400">
                          Belum ada cabang yang menyimpan stok SKU ini.
                        </td>
                      </tr>
                    ) : (
                      rows.map((r) => {
                        const avail = r.qtyOnHand - r.qtyReserved;
                        const status =
                          r.qtyOnHand === 0
                            ? 'OUT_OF_STOCK'
                            : r.qtyOnHand <= itm.minStock
                            ? 'LOW_STOCK'
                            : avail > itm.minStock * 2
                            ? 'SURPLUS'
                            : 'NOMINAL';
                        return (
                          <tr key={r.id} className="hover:bg-slate-50/70">
                            <td className="py-2.5 px-4">
                              <span className="font-medium text-slate-900">{r.branchName}</span>
                              <span className="mx-1.5 text-slate-300">·</span>
                              <span className="text-slate-500">{r.warehouseName}</span>
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums font-medium text-slate-900">
                              {r.qtyOnHand}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-500">
                              {r.qtyReserved}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                              {avail}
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
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
