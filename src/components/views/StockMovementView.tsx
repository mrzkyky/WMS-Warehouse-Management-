import React, { useMemo, useState } from 'react';
import { Activity, Search } from 'lucide-react';
import { InventoryTransaction, UserProfile, Warehouse } from '../../types/wms';
import { formatTimestamp } from './NationalDashboard';

interface StockMovementViewProps {
  profile: UserProfile;
  isAdmin: boolean;
  warehouses: Warehouse[];
  transactions: InventoryTransaction[];
}

export const StockMovementView: React.FC<StockMovementViewProps> = ({
  profile,
  isAdmin,
  warehouses,
  transactions,
}) => {
  const [search, setSearch] = useState('');
  const [txTypeFilter, setTxTypeFilter] = useState('ALL');
  const [whFilter, setWhFilter] = useState('ALL');

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return transactions.filter((tx) => {
      if (!isAdmin && tx.branchId !== profile.branchId) return false;
      if (txTypeFilter !== 'ALL' && tx.txType !== txTypeFilter) return false;
      if (whFilter !== 'ALL' && tx.warehouseId !== whFilter) return false;
      if (!q) return true;
      return (
        tx.sku.toLowerCase().includes(q) ||
        tx.referenceNo.toLowerCase().includes(q) ||
        tx.reason.toLowerCase().includes(q) ||
        tx.actorEmail.toLowerCase().includes(q)
      );
    });
  }, [transactions, isAdmin, profile.branchId, txTypeFilter, whFilter, search]);

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari SKU, nomor referensi, alasan, atau pelaku..."
              className="w-full h-9 pl-9 pr-3 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
            />
          </div>

          <select
            value={txTypeFilter}
            onChange={(e) => setTxTypeFilter(e.target.value)}
            className="h-9 px-3 text-xs border border-slate-200 rounded-lg bg-white text-slate-700"
          >
            <option value="ALL">Semua Jenis Transaksi</option>
            <option value="OPENING_BALANCE">OPENING_BALANCE</option>
            <option value="STOCK_IN">STOCK_IN</option>
            <option value="STOCK_OUT">STOCK_OUT</option>
            <option value="ADJUSTMENT">ADJUSTMENT</option>
            <option value="TRANSFER_OUT">TRANSFER_OUT</option>
            <option value="TRANSFER_IN">TRANSFER_IN</option>
            <option value="RESERVATION">RESERVATION</option>
            <option value="RELEASE_RESERVATION">RELEASE_RESERVATION</option>
            <option value="DAMAGE_WRITE_OFF">DAMAGE_WRITE_OFF</option>
          </select>

          <select
            value={whFilter}
            onChange={(e) => setWhFilter(e.target.value)}
            className="h-9 px-3 text-xs border border-slate-200 rounded-lg bg-white text-slate-700"
          >
            <option value="ALL">Semua Gudang</option>
            {warehouses.map((w) => (
              <option key={w.id} value={w.id}>
                {w.code} — {w.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-1.5 text-xs text-slate-500">
          <Activity className="w-3.5 h-3.5" />
          <span>Ledger Transaksi Permanen ({filtered.length})</span>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                <th className="py-2.5 px-4">Waktu</th>
                <th className="py-2.5 px-4">Jenis &amp; Referensi</th>
                <th className="py-2.5 px-4">SKU &amp; Gudang</th>
                <th className="py-2.5 px-4 text-right">Delta</th>
                <th className="py-2.5 px-4 text-right">Saldo (Sblm → Ssdh)</th>
                <th className="py-2.5 px-4">Alasan &amp; Pelaku</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-500">
                    Belum ada transaksi ledger yang cocok.
                  </td>
                </tr>
              ) : (
                filtered.map((tx) => {
                  const wh = warehouses.find((w) => w.id === tx.warehouseId);
                  const deltaColor =
                    tx.qtyDelta > 0
                      ? 'text-emerald-700'
                      : tx.qtyDelta < 0
                      ? 'text-red-700'
                      : 'text-slate-600';
                  return (
                    <tr key={tx.id} className="hover:bg-slate-50/80 align-top">
                      <td className="py-3 px-4 font-mono text-[11px] text-slate-500 whitespace-nowrap tabular-nums">
                        {formatTimestamp(tx.createdAt)}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="font-mono font-semibold text-[#0F4C81]">{tx.txType}</div>
                        <div className="font-mono text-[11px] text-slate-500">{tx.referenceNo}</div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-mono font-semibold text-slate-900">{tx.sku}</div>
                        <div className="text-[11px] text-slate-500">{wh ? wh.name : tx.warehouseId}</div>
                      </td>
                      <td className={`py-3 px-4 text-right font-mono font-bold tabular-nums ${deltaColor}`}>
                        {tx.qtyDelta > 0 ? `+${tx.qtyDelta}` : tx.qtyDelta}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                        {tx.balanceBefore} → <span className="font-semibold text-slate-900">{tx.balanceAfter}</span>
                      </td>
                      <td className="py-3 px-4 max-w-xs">
                        <div className="text-slate-800">{tx.reason}</div>
                        <div className="text-[11px] text-slate-400 mt-0.5">{tx.actorEmail}</div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
