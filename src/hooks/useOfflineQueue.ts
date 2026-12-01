import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ItemMaster, OfflineQueueItem, UserProfile, Warehouse } from '../types/wms';
import { executeInventoryTransaction, makeId } from '../services/wmsService';

const STORAGE_KEY = 'wms_pusat_offline_queue_v1';

function loadInitialQueue(): OfflineQueueItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as OfflineQueueItem[]) : [];
  } catch {
    return [];
  }
}

export interface OfflineSyncSummary {
  synced: number;
  failed: number;
}

export function useOfflineQueue(params: {
  warehouses: Warehouse[];
  items: ItemMaster[];
  actor: UserProfile | null;
}) {
  const { warehouses, items, actor } = params;
  const [queue, setQueue] = useState<OfflineQueueItem[]>(loadInitialQueue);
  const [syncing, setSyncing] = useState(false);
  const [lastSyncResult, setLastSyncResult] = useState<OfflineSyncSummary | null>(null);
  const syncingRef = useRef(false);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(queue));
    } catch {
      // Ignore storage quota issues silently
    }
  }, [queue]);

  const enqueueStockOp = useCallback(
    (input: {
      kind: 'STOCK_IN' | 'STOCK_OUT' | 'ADJUSTMENT';
      warehouse: Warehouse;
      item: ItemMaster;
      qtyDelta: number;
      referenceNo: string;
      reason: string;
    }): OfflineQueueItem => {
      const entry: OfflineQueueItem = {
        id: makeId('off'),
        kind: input.kind,
        warehouseId: input.warehouse.id,
        warehouseName: input.warehouse.name,
        itemId: input.item.id,
        sku: input.item.sku,
        itemName: input.item.name,
        qtyDelta: input.qtyDelta,
        referenceNo: input.referenceNo.trim() || `OFF-${Date.now().toString().slice(-6)}`,
        reason: input.reason.trim() || 'Transaksi lapangan mode offline PWA',
        createdAtIso: new Date().toISOString(),
        syncStatus: 'PENDING',
      };
      setQueue((prev) => [entry, ...prev]);
      return entry;
    },
    []
  );

  const removeQueueItem = useCallback((id: string) => {
    setQueue((prev) => prev.filter((q) => q.id !== id));
  }, []);

  const clearSynced = useCallback(() => {
    setQueue((prev) => prev.filter((q) => q.syncStatus !== 'SYNCED'));
  }, []);

  const syncPendingQueue = useCallback(async (): Promise<OfflineSyncSummary> => {
    if (syncingRef.current || !actor) {
      return { synced: 0, failed: 0 };
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return { synced: 0, failed: 0 };
    }

    const targets = queue.filter((q) => q.syncStatus === 'PENDING' || q.syncStatus === 'FAILED');
    if (targets.length === 0) {
      return { synced: 0, failed: 0 };
    }

    syncingRef.current = true;
    setSyncing(true);

    let synced = 0;
    let failed = 0;
    const statusMap = new Map<string, { syncStatus: 'SYNCED' | 'FAILED'; errorMessage?: string }>();

    for (const entry of targets) {
      const wh = warehouses.find((w) => w.id === entry.warehouseId);
      const item = items.find((i) => i.id === entry.itemId);

      if (!wh || !item) {
        failed += 1;
        statusMap.set(entry.id, {
          syncStatus: 'FAILED',
          errorMessage: 'Gudang atau SKU tidak ditemukan di master terbaru.',
        });
        continue;
      }

      try {
        await executeInventoryTransaction({
          txType: entry.kind,
          warehouse: wh,
          item,
          qty: entry.qtyDelta,
          referenceNo: entry.referenceNo,
          reason: `[PWA Sync] ${entry.reason}`,
          actor,
        });
        synced += 1;
        statusMap.set(entry.id, { syncStatus: 'SYNCED' });
      } catch (err) {
        failed += 1;
        statusMap.set(entry.id, {
          syncStatus: 'FAILED',
          errorMessage: err instanceof Error ? err.message : 'Gagal sinkronisasi ke Firestore.',
        });
      }
    }

    setQueue((prev) =>
      prev.map((q) => {
        const update = statusMap.get(q.id);
        if (!update) return q;
        return {
          ...q,
          syncStatus: update.syncStatus,
          errorMessage: update.errorMessage,
        };
      })
    );

    const summary = { synced, failed };
    setLastSyncResult(summary);
    syncingRef.current = false;
    setSyncing(false);
    return summary;
  }, [actor, items, queue, warehouses]);

  useEffect(() => {
    const handleOnline = () => {
      if (actor && warehouses.length > 0 && items.length > 0) {
        void syncPendingQueue();
      }
    };
    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, [actor, items.length, syncPendingQueue, warehouses.length]);

  const pendingCount = useMemo(
    () => queue.filter((q) => q.syncStatus === 'PENDING' || q.syncStatus === 'FAILED').length,
    [queue]
  );

  return {
    queue,
    pendingCount,
    syncing,
    lastSyncResult,
    enqueueStockOp,
    syncPendingQueue,
    removeQueueItem,
    clearSynced,
  };
}
