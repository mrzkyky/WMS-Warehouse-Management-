import React, { useMemo, useState } from 'react';
import { History, Search } from 'lucide-react';
import { AuditLog } from '../../types/wms';
import { formatTimestamp } from './NationalDashboard';

interface AuditLogsViewProps {
  logs: AuditLog[];
}

export const AuditLogsView: React.FC<AuditLogsViewProps> = ({ logs }) => {
  const [search, setSearch] = useState('');
  const [actionFilter, setActionFilter] = useState('ALL');

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return logs.filter((l) => {
      if (actionFilter !== 'ALL' && l.action !== actionFilter) return false;
      if (!q) return true;
      return (
        l.summary.toLowerCase().includes(q) ||
        l.actorEmail.toLowerCase().includes(q) ||
        l.module.toLowerCase().includes(q) ||
        l.entityId.toLowerCase().includes(q)
      );
    });
  }, [logs, actionFilter, search]);

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 flex-1">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari pelaku, modul, entity ID, atau deskripsi..."
              className="w-full h-9 pl-9 pr-3 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
            />
          </div>
          <select
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
            className="h-9 px-3 text-xs border border-slate-200 rounded-lg bg-white text-slate-700"
          >
            <option value="ALL">Semua Aksi</option>
            <option value="CREATE">CREATE</option>
            <option value="UPDATE">UPDATE</option>
            <option value="SOFT_DELETE">SOFT_DELETE</option>
            <option value="ROLE_CHANGE">ROLE_CHANGE</option>
            <option value="BOOTSTRAP">BOOTSTRAP</option>
          </select>
        </div>
        <div className="flex items-center gap-1.5 text-xs text-slate-500">
          <History className="w-3.5 h-3.5" />
          <span>Rekam jejak permanen (Append-Only)</span>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                <th className="py-2.5 px-4">Waktu</th>
                <th className="py-2.5 px-4">Pelaku</th>
                <th className="py-2.5 px-4">Modul &amp; Aksi</th>
                <th className="py-2.5 px-4">Ringkasan Aktivitas</th>
                <th className="py-2.5 px-4">Perubahan Nilai</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-slate-500">
                    Belum ada catatan audit yang cocok.
                  </td>
                </tr>
              ) : (
                filtered.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/80 align-top">
                    <td className="py-3 px-4 font-mono text-[11px] text-slate-500 whitespace-nowrap tabular-nums">
                      {formatTimestamp(log.createdAt)}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-900">{log.actorEmail}</div>
                      <div className="font-mono text-[11px] text-slate-400">{log.branchId}</div>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="font-mono font-semibold text-[#0F4C81]">{log.action}</div>
                      <div className="text-[11px] text-slate-500">
                        {log.module} · {log.entityType}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-slate-800 max-w-sm">
                      <div>{log.summary}</div>
                      <div className="font-mono text-[11px] text-slate-400 mt-0.5">{log.entityId}</div>
                    </td>
                    <td className="py-3 px-4 font-mono text-[11px] text-slate-600 max-w-xs">
                      {log.beforeSummary && <div className="text-slate-400">Sebelum: {log.beforeSummary}</div>}
                      {log.afterSummary && <div className="text-slate-700">Sesudah: {log.afterSummary}</div>}
                      {!log.beforeSummary && !log.afterSummary && <span className="text-slate-400">—</span>}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
