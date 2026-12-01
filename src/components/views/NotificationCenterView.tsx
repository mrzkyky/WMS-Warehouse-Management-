import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  Check,
  CheckCheck,
  Megaphone,
  Plus,
  X,
} from 'lucide-react';
import {
  Asset,
  Branch,
  GoodsReceipt,
  InventoryBalance,
  MaintenanceRecord,
  NavModuleId,
  NotificationCategory,
  NotificationRecord,
  NotificationSeverity,
  Shipment,
  StockRequest,
  UserProfile,
} from '../../types/wms';
import { createNotification, updateNotificationStatus } from '../../services/wmsService';
import { formatTimestamp } from './NationalDashboard';
import { StatusText } from '../StatusText';

interface NotificationCenterViewProps {
  profile: UserProfile;
  isAdmin: boolean;
  branches: Branch[];
  balances: InventoryBalance[];
  requests: StockRequest[];
  shipments: Shipment[];
  goodsReceipts: GoodsReceipt[];
  assets: Asset[];
  maintenanceRecords: MaintenanceRecord[];
  notifications: NotificationRecord[];
  onNavigate: (id: NavModuleId) => void;
}

interface LiveAlertItem {
  id: string;
  severity: NotificationSeverity;
  category: NotificationCategory;
  title: string;
  detail: string;
  targetModule: NavModuleId;
}

export const NotificationCenterView: React.FC<NotificationCenterViewProps> = ({
  profile,
  isAdmin,
  branches,
  balances,
  requests,
  shipments,
  goodsReceipts,
  assets,
  maintenanceRecords,
  notifications,
  onNavigate,
}) => {
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'UNREAD' | 'READ' | 'RESOLVED'>('ALL');
  const [composeOpen, setComposeOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [severity, setSeverity] = useState<NotificationSeverity>('INFO');
  const [category, setCategory] = useState<NotificationCategory>('SYSTEM');
  const [targetBranchId, setTargetBranchId] = useState<string>('ALL');
  const [linkModule, setLinkModule] = useState<NavModuleId>('national-dashboard');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const liveAlerts = useMemo<LiveAlertItem[]>(() => {
    const alerts: LiveAlertItem[] = [];
    const todayIso = new Date().toISOString().slice(0, 10);
    const in30Days = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);

    for (const b of balances) {
      if (!isAdmin && b.branchId !== profile.branchId) continue;
      if (b.qtyOnHand === 0) {
        alerts.push({
          id: `oos_${b.id}`,
          severity: 'CRITICAL',
          category: 'STOCK',
          title: `Stok Kosong: ${b.sku} (${b.warehouseName})`,
          detail: `${b.itemName} di ${b.branchName} habis (0 unit, batas min ${b.minStock}).`,
          targetModule: 'inter-branch-stock',
        });
      } else if (b.qtyOnHand <= b.minStock) {
        alerts.push({
          id: `low_${b.id}`,
          severity: 'WARNING',
          category: 'STOCK',
          title: `Stok Menipis: ${b.sku} (${b.qtyOnHand}/${b.minStock})`,
          detail: `${b.itemName} di ${b.warehouseName} menyentuh batas stok minimum.`,
          targetModule: 'stock-overview',
        });
      }
    }

    for (const r of requests) {
      if (!isAdmin && r.branchId !== profile.branchId) continue;
      if (['SUBMITTED', 'UNDER_REVIEW', 'REVISION_REQUIRED'].includes(r.status)) {
        alerts.push({
          id: `req_${r.id}`,
          severity: r.priority === 'URGENT' || r.priority === 'HIGH' ? 'WARNING' : 'INFO',
          category: 'APPROVAL',
          title: `Persetujuan Tertunda: ${r.requestNo}`,
          detail: `${r.branchName} (${r.totalRequestedQty} unit) menunggu ${r.currentApproverRole}.`,
          targetModule: r.status === 'REVISION_REQUIRED' ? 'request-management' : 'approval-center',
        });
      }
    }

    for (const s of shipments) {
      if (!isAdmin && s.toBranchId !== profile.branchId) continue;
      if (s.status === 'ISSUE_REPORTED') {
        alerts.push({
          id: `shp_${s.id}`,
          severity: 'CRITICAL',
          category: 'SHIPMENT',
          title: `Kendala Pengiriman: ${s.shipmentNo}`,
          detail: `Resi ${s.trackingNo} tujuan ${s.toBranchName} melaporkan kendala transit.`,
          targetModule: 'shipment-tracking',
        });
      }
    }

    for (const g of goodsReceipts) {
      if (!isAdmin && g.branchId !== profile.branchId) continue;
      if (g.status === 'DISCREPANCY_REPORTED') {
        alerts.push({
          id: `gr_${g.id}`,
          severity: 'WARNING',
          category: 'SHIPMENT',
          title: `Selisih Penerimaan BAST: ${g.receiptNo}`,
          detail: `${g.warehouseName} mencatat selisih/rusak (${g.totalReceivedQty}/${g.totalExpectedQty}).`,
          targetModule: 'goods-receiving',
        });
      }
    }

    for (const a of assets) {
      if (!isAdmin && a.branchId !== profile.branchId) continue;
      if (a.warrantyUntil && a.warrantyUntil >= todayIso && a.warrantyUntil <= in30Days) {
        alerts.push({
          id: `war_${a.id}`,
          severity: 'WARNING',
          category: 'ASSET',
          title: `Garansi Aset Segera Habis: ${a.assetCode}`,
          detail: `${a.name} (${a.branchName}) garansi berakhir pada ${a.warrantyUntil}.`,
          targetModule: 'asset-maintenance',
        });
      }
    }

    for (const m of maintenanceRecords) {
      if (!isAdmin && m.branchId !== profile.branchId) continue;
      if (m.status === 'SCHEDULED' || m.status === 'IN_PROGRESS') {
        alerts.push({
          id: `mnt_${m.id}`,
          severity: m.priority === 'URGENT' ? 'CRITICAL' : 'INFO',
          category: 'ASSET',
          title: `Tiket Servis Aktif: ${m.ticketNo}`,
          detail: `${m.assetCode} — ${m.assetName} (${m.vendorName}, jadwal ${m.scheduledDate}).`,
          targetModule: 'asset-maintenance',
        });
      }
    }

    const order: Record<NotificationSeverity, number> = { CRITICAL: 0, WARNING: 1, INFO: 2 };
    return alerts.sort((a, b) => order[a.severity] - order[b.severity]);
  }, [assets, balances, goodsReceipts, isAdmin, maintenanceRecords, profile.branchId, requests, shipments]);

  const scopedNotifications = useMemo(() => {
    return notifications.filter((n) => {
      if (!isAdmin && n.targetBranchId !== 'ALL' && n.targetBranchId !== profile.branchId) {
        return false;
      }
      if (statusFilter !== 'ALL' && n.status !== statusFilter) return false;
      return true;
    });
  }, [isAdmin, notifications, profile.branchId, statusFilter]);

  const handleCreateBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg(null);
    try {
      await createNotification({
        title,
        message,
        severity,
        category,
        targetBranchId,
        linkModule,
        actor: profile,
      });
      setTitle('');
      setMessage('');
      setComposeOpen(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mengirim pengumuman.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Live Operational Alerts */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-600" />
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Peringatan Operasional Real-Time ({liveAlerts.length})
              </h2>
              <p className="text-xs text-slate-500">
                Terdeteksi otomatis dari saldo stok kritis, approval tertunda, kendala ekspedisi, dan garansi aset.
              </p>
            </div>
          </div>
          <span className="text-[11px] font-mono text-slate-500 tabular-nums">
            Cakupan: {isAdmin ? 'Nasional' : profile.branchId}
          </span>
        </div>

        <div className="divide-y divide-slate-100">
          {liveAlerts.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              Tidak ada peringatan operasional aktif saat ini. Seluruh parameter dalam kondisi normal.
            </div>
          ) : (
            liveAlerts.slice(0, 20).map((alert) => (
              <div
                key={alert.id}
                className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70"
              >
                <div className="space-y-0.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <StatusText status={alert.severity} />
                    <span className="text-slate-300">/</span>
                    <span className="font-mono text-[11px] text-slate-500">{alert.category}</span>
                    <span className="text-slate-300">·</span>
                    <span className="font-semibold text-slate-900">{alert.title}</span>
                  </div>
                  <p className="text-xs text-slate-600">{alert.detail}</p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate(alert.targetModule)}
                  className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0F4C81] bg-white border border-slate-200 hover:bg-sky-50 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>Tindak Lanjut</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            ))
          )}
        </div>
      </section>

      {/* Persistent Broadcast & Notices */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Bell className="w-4 h-4 text-[#0F4C81]" />
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Pengumuman &amp; Instruksi Operasional ({scopedNotifications.length})
              </h2>
              <p className="text-xs text-slate-500">
                Catatan koordinasi antar-pusat dan cabang yang tercatat permanen dengan status tindak lanjut.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(['ALL', 'UNREAD', 'READ', 'RESOLVED'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`min-h-[34px] px-2.5 py-1 text-xs font-medium rounded-lg border whitespace-nowrap cursor-pointer ${
                  statusFilter === st
                    ? 'bg-[#0F4C81] text-white border-[#0F4C81]'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {st === 'ALL' ? 'Semua' : st}
              </button>
            ))}

            <button
              type="button"
              onClick={() => setComposeOpen(true)}
              className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#0F4C81] hover:bg-[#0B3A63] rounded-lg whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Buat Pengumuman</span>
            </button>
          </div>
        </div>

        <div className="divide-y divide-slate-100">
          {scopedNotifications.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              Belum ada pengumuman atau pesan koordinasi operasional pada filter ini.
            </div>
          ) : (
            scopedNotifications.map((ntf) => (
              <div
                key={ntf.id}
                className="px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 hover:bg-slate-50/70"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <StatusText status={ntf.status} />
                    <span className="text-slate-300">·</span>
                    <StatusText status={ntf.severity} />
                    <span className="text-slate-300">/</span>
                    <span className="font-mono text-[11px] text-slate-500">{ntf.category}</span>
                    <span className="text-slate-300">·</span>
                    <span className="font-mono text-[11px] text-slate-500">
                      Target: {ntf.targetBranchId}
                    </span>
                  </div>
                  <div className="text-sm font-semibold text-slate-900">{ntf.title}</div>
                  <p className="text-xs text-slate-600">{ntf.message}</p>
                  <div className="text-[11px] text-slate-400">
                    Oleh {ntf.createdByEmail} · {formatTimestamp(ntf.createdAt)}
                    {ntf.acknowledgedByEmail ? ` · Ditindaklanjuti oleh ${ntf.acknowledgedByEmail}` : ''}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {ntf.status === 'UNREAD' && (
                    <button
                      type="button"
                      onClick={() => updateNotificationStatus({ notification: ntf, status: 'READ', actor: profile })}
                      className="min-h-[34px] inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg whitespace-nowrap cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Tandai Dibaca</span>
                    </button>
                  )}
                  {ntf.status !== 'RESOLVED' && (
                    <button
                      type="button"
                      onClick={() => updateNotificationStatus({ notification: ntf, status: 'RESOLVED', actor: profile })}
                      className="min-h-[34px] inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-lg whitespace-nowrap cursor-pointer"
                    >
                      <CheckCheck className="w-3.5 h-3.5" />
                      <span>Selesai</span>
                    </button>
                  )}
                  {ntf.linkModule && ntf.linkModule !== 'notification-center' && (
                    <button
                      type="button"
                      onClick={() => onNavigate(ntf.linkModule as NavModuleId)}
                      className="min-h-[34px] inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-[#0F4C81] bg-white border border-slate-200 hover:bg-sky-50 rounded-lg whitespace-nowrap cursor-pointer"
                    >
                      <span>Buka Modul</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </section>

      {/* Compose Broadcast Modal */}
      {composeOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <div className="w-full max-w-lg bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Megaphone className="w-4 h-4 text-[#0F4C81]" />
                <h3 className="text-sm font-semibold text-slate-900">Buat Pengumuman / Peringatan</h3>
              </div>
              <button
                type="button"
                onClick={() => setComposeOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
                aria-label="Tutup form pengumuman"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateBroadcast} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Judul</label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={140}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Contoh: Jadwal Stock Opname Nasional Triwulan II"
                  className="w-full h-9 px-3 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Tingkat Prioritas</label>
                  <select
                    value={severity}
                    onChange={(e) => setSeverity(e.target.value as NotificationSeverity)}
                    className="w-full h-9 px-3 text-xs border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="INFO">INFO — Informasi</option>
                    <option value="WARNING">WARNING — Peringatan</option>
                    <option value="CRITICAL">CRITICAL — Kritis</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Kategori</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as NotificationCategory)}
                    className="w-full h-9 px-3 text-xs border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="SYSTEM">SYSTEM</option>
                    <option value="STOCK">STOCK</option>
                    <option value="APPROVAL">APPROVAL</option>
                    <option value="SHIPMENT">SHIPMENT</option>
                    <option value="ASSET">ASSET</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Target Cabang</label>
                  <select
                    value={targetBranchId}
                    onChange={(e) => setTargetBranchId(e.target.value)}
                    className="w-full h-9 px-3 text-xs border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="ALL">Semua Cabang Nasional</option>
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.code} — {b.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Modul Terkait</label>
                  <select
                    value={linkModule}
                    onChange={(e) => setLinkModule(e.target.value as NavModuleId)}
                    className="w-full h-9 px-3 text-xs border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="stock-overview">Stock Overview</option>
                    <option value="stock-opname">Stock Opname</option>
                    <option value="approval-center">Approval Center</option>
                    <option value="shipment-tracking">Shipment Tracking</option>
                    <option value="asset-maintenance">Asset Maintenance</option>
                    <option value="national-reports">National Reports</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Pesan Instruksi</label>
                <textarea
                  required
                  minLength={2}
                  maxLength={400}
                  rows={3}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Tuliskan detail instruksi operasional untuk gudang/cabang..."
                  className="w-full p-3 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F4C81]"
                />
              </div>

              {errorMsg && <p className="text-xs text-red-700">{errorMsg}</p>}

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setComposeOpen(false)}
                  className="min-h-[38px] px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-[38px] px-4 py-2 text-xs font-semibold text-white bg-[#0F4C81] hover:bg-[#0B3A63] disabled:opacity-50 rounded-lg cursor-pointer"
                >
                  {submitting ? 'Mengirim...' : 'Terbitkan Pengumuman'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
