import React from 'react';

interface StatusTextProps {
  status: string;
}

const STATUS_MAP: Record<string, { label: string; textClass: string; markClass: string }> = {
  ACTIVE: { label: 'Aktif', textClass: 'text-emerald-700', markClass: 'bg-emerald-600' },
  NOMINAL: { label: 'Normal', textClass: 'text-emerald-700', markClass: 'bg-emerald-600' },
  SURPLUS: { label: 'Surplus', textClass: 'text-[#0F4C81]', markClass: 'bg-[#0F4C81]' },
  COMPLETED: { label: 'Selesai', textClass: 'text-emerald-700', markClass: 'bg-emerald-600' },
  APPROVED: { label: 'Disetujui', textClass: 'text-emerald-700', markClass: 'bg-emerald-600' },
  PARTIALLY_APPROVED: { label: 'Disetujui Sebagian', textClass: 'text-[#0F4C81]', markClass: 'bg-[#0F4C81]' },
  RECONCILED: { label: 'Terekonsiliasi', textClass: 'text-emerald-700', markClass: 'bg-emerald-600' },
  LOW_STOCK: { label: 'Stok Menipis', textClass: 'text-amber-700', markClass: 'bg-amber-600' },
  MAINTENANCE: { label: 'Pemeliharaan', textClass: 'text-amber-700', markClass: 'bg-amber-600' },
  PENDING: { label: 'Menunggu Kirim', textClass: 'text-amber-700', markClass: 'bg-amber-600' },
  IN_TRANSIT: { label: 'Dalam Pengiriman', textClass: 'text-[#0F4C81]', markClass: 'bg-[#0F4C81]' },
  UNDER_REVIEW: { label: 'Dalam Persetujuan', textClass: 'text-[#0F4C81]', markClass: 'bg-[#0F4C81]' },
  REVISION_REQUIRED: { label: 'Perlu Revisi', textClass: 'text-amber-700', markClass: 'bg-amber-600' },
  PROCESSING: { label: 'Diproses Gudang', textClass: 'text-[#0F4C81]', markClass: 'bg-[#0F4C81]' },
  READY_TO_SHIP: { label: 'Siap Kirim', textClass: 'text-[#0F4C81]', markClass: 'bg-[#0F4C81]' },
  SHIPPED: { label: 'Dikirim', textClass: 'text-[#0F4C81]', markClass: 'bg-[#0F4C81]' },
  DRAFT: { label: 'Draf', textClass: 'text-slate-600', markClass: 'bg-slate-400' },
  SUBMITTED: { label: 'Diajukan', textClass: 'text-amber-700', markClass: 'bg-amber-600' },
  FULL: { label: 'Penuh', textClass: 'text-amber-700', markClass: 'bg-amber-600' },
  OUT_OF_STOCK: { label: 'Stok Kosong', textClass: 'text-red-700', markClass: 'bg-red-600' },
  SUSPENDED: { label: 'Ditangguhkan', textClass: 'text-red-700', markClass: 'bg-red-600' },
  REJECTED: { label: 'Ditolak', textClass: 'text-red-700', markClass: 'bg-red-600' },
  CANCELLED: { label: 'Dibatalkan', textClass: 'text-red-700', markClass: 'bg-red-600' },
  LOCKED: { label: 'Terkunci', textClass: 'text-red-700', markClass: 'bg-red-600' },
  INACTIVE: { label: 'Nonaktif', textClass: 'text-slate-500', markClass: 'bg-slate-400' },
  ARCHIVED: { label: 'Diarsipkan', textClass: 'text-slate-500', markClass: 'bg-slate-400' },
  DISCONTINUED: { label: 'Dihentikan', textClass: 'text-slate-500', markClass: 'bg-slate-400' },
  ISSUED: { label: 'DO Terbit (Reserved)', textClass: 'text-amber-700', markClass: 'bg-amber-600' },
  PICKING: { label: 'Sedang Picking', textClass: 'text-[#0F4C81]', markClass: 'bg-[#0F4C81]' },
  PACKED: { label: 'Siap Muat (Packed)', textClass: 'text-[#0F4C81]', markClass: 'bg-[#0F4C81]' },
  READY: { label: 'Siap Dikirim', textClass: 'text-amber-700', markClass: 'bg-amber-600' },
  DISPATCHED: { label: 'Diberangkatkan', textClass: 'text-[#0F4C81]', markClass: 'bg-[#0F4C81]' },
  ARRIVED: { label: 'Tiba di Tujuan', textClass: 'text-[#0F4C81]', markClass: 'bg-[#0F4C81]' },
  DELIVERED: { label: 'Diterima', textClass: 'text-emerald-700', markClass: 'bg-emerald-600' },
  ISSUE_REPORTED: { label: 'Kendala Pengiriman', textClass: 'text-red-700', markClass: 'bg-red-600' },
  RECEIVED: { label: 'Diterima Lengkap', textClass: 'text-emerald-700', markClass: 'bg-emerald-600' },
  DISCREPANCY_REPORTED: { label: 'Selisih / Rusak', textClass: 'text-amber-700', markClass: 'bg-amber-600' },
  LOW: { label: 'Prioritas Rendah', textClass: 'text-slate-600', markClass: 'bg-slate-400' },
  NORMAL: { label: 'Prioritas Normal', textClass: 'text-slate-700', markClass: 'bg-slate-500' },
  HIGH: { label: 'Prioritas Tinggi', textClass: 'text-amber-700', markClass: 'bg-amber-600' },
  URGENT: { label: 'Mendesak', textClass: 'text-red-700', markClass: 'bg-red-600' },
  // Phase 5 Asset & Maintenance
  AVAILABLE: { label: 'Tersedia', textClass: 'text-emerald-700', markClass: 'bg-emerald-600' },
  ASSIGNED: { label: 'Diserahterimakan', textClass: 'text-[#0F4C81]', markClass: 'bg-[#0F4C81]' },
  IN_USE: { label: 'Digunakan', textClass: 'text-[#0F4C81]', markClass: 'bg-[#0F4C81]' },
  UNDER_MAINTENANCE: { label: 'Dalam Servis', textClass: 'text-amber-700', markClass: 'bg-amber-600' },
  DAMAGED: { label: 'Rusak', textClass: 'text-red-700', markClass: 'bg-red-600' },
  LOST: { label: 'Hilang', textClass: 'text-red-700', markClass: 'bg-red-600' },
  DISPOSED: { label: 'Dihapusbukukan', textClass: 'text-slate-500', markClass: 'bg-slate-400' },
  GOOD: { label: 'Baik', textClass: 'text-emerald-700', markClass: 'bg-emerald-600' },
  FAIR: { label: 'Cukup Baik', textClass: 'text-[#0F4C81]', markClass: 'bg-[#0F4C81]' },
  POOR: { label: 'Kurang Baik', textClass: 'text-amber-700', markClass: 'bg-amber-600' },
  ASSIGN: { label: 'Penyerahan Awal', textClass: 'text-[#0F4C81]', markClass: 'bg-[#0F4C81]' },
  TRANSFER: { label: 'Mutasi Antar-Unit', textClass: 'text-amber-700', markClass: 'bg-amber-600' },
  RETURN: { label: 'Pengembalian Gudang', textClass: 'text-emerald-700', markClass: 'bg-emerald-600' },
  PREVENTIVE: { label: 'Preventif', textClass: 'text-[#0F4C81]', markClass: 'bg-[#0F4C81]' },
  REPAIR: { label: 'Perbaikan', textClass: 'text-amber-700', markClass: 'bg-amber-600' },
  CALIBRATION: { label: 'Kalibrasi', textClass: 'text-[#0F4C81]', markClass: 'bg-[#0F4C81]' },
  INSPECTION: { label: 'Inspeksi', textClass: 'text-slate-700', markClass: 'bg-slate-500' },
  SCHEDULED: { label: 'Terjadwal', textClass: 'text-amber-700', markClass: 'bg-amber-600' },
  IN_PROGRESS: { label: 'Sedang Dikerjakan', textClass: 'text-[#0F4C81]', markClass: 'bg-[#0F4C81]' },
  // Phase 6 Notifications & Queue
  UNREAD: { label: 'Belum Dibaca', textClass: 'text-amber-700', markClass: 'bg-amber-600' },
  READ: { label: 'Dibaca', textClass: 'text-slate-600', markClass: 'bg-slate-400' },
  RESOLVED: { label: 'Ditindaklanjuti', textClass: 'text-emerald-700', markClass: 'bg-emerald-600' },
  INFO: { label: 'Informasi', textClass: 'text-[#0F4C81]', markClass: 'bg-[#0F4C81]' },
  WARNING: { label: 'Peringatan', textClass: 'text-amber-700', markClass: 'bg-amber-600' },
  CRITICAL: { label: 'Kritis', textClass: 'text-red-700', markClass: 'bg-red-600' },
  SYNCED: { label: 'Tersinkronisasi', textClass: 'text-emerald-700', markClass: 'bg-emerald-600' },
  FAILED: { label: 'Gagal Sinkronisasi', textClass: 'text-red-700', markClass: 'bg-red-600' },
};

export const StatusText: React.FC<StatusTextProps> = ({ status }) => {
  const cfg = STATUS_MAP[status] || {
    label: status,
    textClass: 'text-slate-700',
    markClass: 'bg-slate-500',
  };

  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap ${cfg.textClass}`}>
      <span className={`w-1.5 h-1.5 rounded-xs shrink-0 ${cfg.markClass}`} aria-hidden="true" />
      <span>{cfg.label}</span>
    </span>
  );
};
