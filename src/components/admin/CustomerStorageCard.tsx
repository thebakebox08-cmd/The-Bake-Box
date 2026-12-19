import { useCallback, useEffect, useState } from 'react';
import { Download, RefreshCw, RotateCcw, Trash2 } from 'lucide-react';
import { supabase } from '../../supabase';
import { buildZipBlob } from '../../lib/zipExport';

interface StorageUsage {
  usedBytes: number;
  limitBytes: number;
  orderCount: number;
  photoCount: number;
  pendingDelete: {
    count: number;
    expiresAt: string;
  } | null;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function formatCountdown(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

interface CustomerStorageCardProps {
  onOrdersChanged?: () => Promise<void> | void;
}

export function CustomerStorageCard({ onOrdersChanged }: CustomerStorageCardProps) {
  const [usage, setUsage] = useState<StorageUsage | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState<'backup' | 'delete' | 'restore' | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [remainingMs, setRemainingMs] = useState(0);

  const getToken = async (): Promise<string | null> => {
    const { data } = await supabase.auth.getSession();
    return data.session?.access_token ?? null;
  };

  const fetchUsage = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await getToken();
      if (!token) return;
      const res = await fetch('/api/admin/storage-usage', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(body?.error || 'Failed to load storage usage');
      }
      const data = (await res.json()) as StorageUsage;
      setUsage(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load storage');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchUsage();
  }, [fetchUsage]);

  useEffect(() => {
    if (!usage?.pendingDelete?.expiresAt) {
      setRemainingMs(0);
      return;
    }
    const expiresMs = new Date(usage.pendingDelete.expiresAt).getTime();
    const tick = () => {
      const diff = expiresMs - Date.now();
      if (diff <= 0) {
        setRemainingMs(0);
        void fetchUsage();
        void onOrdersChanged?.();
      } else {
        setRemainingMs(diff);
      }
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [usage?.pendingDelete?.expiresAt, fetchUsage]);

  const handleBackup = async () => {
    setBusy('backup');
    setError(null);
    try {
      const token = await getToken();
      if (!token) throw new Error('Admin session expired');
      const res = await fetch('/api/admin/customer-data/export', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error('Failed to export customer data');
      const { orders } = (await res.json()) as { orders: Array<Record<string, unknown>> };

      const encoder = new TextEncoder();
      const entries: Array<{ name: string; data: Uint8Array }> = [];

      const csvHeaders = ['id', 'ref', 'type', 'customerName', 'fulfillment', 'address', 'requiredDate', 'total', 'createdAt'];
      const csvRows = [
        csvHeaders.join(','),
        ...orders.map((o) =>
          csvHeaders
            .map((k) => `"${String(o[k] ?? '').replace(/"/g, '""')}"`)
            .join(',')
        ),
      ];
      entries.push({ name: 'customer-orders.csv', data: encoder.encode(csvRows.join('\n')) });
      entries.push({ name: 'customer-orders.json', data: encoder.encode(JSON.stringify(orders, null, 2)) });

      for (const order of orders) {
        const ref = String(order.ref || order.id || 'order');
        entries.push({
          name: `receipts/${ref}.json`,
          data: encoder.encode(JSON.stringify(order, null, 2)),
        });
        if (order.hasReferencePhoto && order.id) {
          try {
            const photoRes = await fetch(`/api/orders/${order.id}/photo`);
            if (photoRes.ok) {
              const buf = new Uint8Array(await photoRes.arrayBuffer());
              entries.push({ name: `photos/${ref}.jpg`, data: buf });
            }
          } catch {
            // Skip unreachable photo
          }
        }
      }

      const zipBlob = buildZipBlob(entries);
      const url = URL.createObjectURL(zipBlob);
      const dateStr = new Date().toISOString().slice(0, 10);
      const a = document.createElement('a');
      a.href = url;
      a.download = `bakebox-customer-backup-${dateStr}.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Backup failed');
    } finally {
      setBusy(null);
    }
  };

  const handleSoftDelete = async () => {
    setBusy('delete');
    setError(null);
    try {
      const token = await getToken();
      if (!token) throw new Error('Admin session expired');
      const res = await fetch('/api/admin/customer-data', {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(body?.error || 'Failed to clear customer data');
      }
      setConfirmOpen(false);
      await fetchUsage();
      await onOrdersChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed');
    } finally {
      setBusy(null);
    }
  };

  const handleRestore = async () => {
    setBusy('restore');
    setError(null);
    try {
      const token = await getToken();
      if (!token) throw new Error('Admin session expired');
      const res = await fetch('/api/admin/customer-data/restore', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(body?.error || 'Failed to restore customer data');
      }
      await fetchUsage();
      await onOrdersChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Restore failed');
    } finally {
      setBusy(null);
    }
  };

  const usedBytes = usage?.usedBytes ?? 0;
  const limitBytes = usage?.limitBytes ?? 1024 * 1024 * 1024;
  const pct = Math.min(100, Math.round((usedBytes / limitBytes) * 100));
  const barColor = pct >= 90 ? 'bg-red-600' : pct >= 75 ? 'bg-amber-500' : 'bg-[#120D0B]';

  return (
    <div className="border border-[#120D0B] bg-[#F9F6F1] p-4 text-[#120D0B]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[#6B5A4E]">
            Customer Storage
          </p>
          <p className="mt-0.5 text-sm font-semibold">
            {usage
              ? `${formatBytes(usedBytes)} / 1 GB · ${usage.orderCount} orders · ${usage.photoCount} photos`
              : loading
              ? 'Calculating customer storage...'
              : 'Storage unavailable'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => void fetchUsage()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 border border-[#120D0B] bg-white px-3 py-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.12em] hover:bg-[#EFE7DC] disabled:opacity-50"
        >
          <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      <div className="mt-3 h-2 w-full border border-[#120D0B] bg-white">
        <div
          className={`h-full transition-all duration-300 ${barColor}`}
          style={{ width: `${pct}%` }}
        />
      </div>

      {usage?.pendingDelete && remainingMs > 0 && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border border-[#120D0B] bg-[#FFF4E5] px-3 py-2">
          <span className="font-mono text-[11px] font-semibold">
            {usage.pendingDelete.count} orders scheduled for permanent deletion in{' '}
            <strong>{formatCountdown(remainingMs)}</strong>
          </span>
          <button
            type="button"
            onClick={() => void handleRestore()}
            disabled={busy === 'restore'}
            className="inline-flex items-center gap-1.5 border border-[#120D0B] bg-[#120D0B] px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[#F9F6F1] hover:bg-[#2A1F1B]"
          >
            <RotateCcw className="h-3 w-3" />
            Undo Delete
          </button>
        </div>
      )}

      {error && (
        <p className="mt-2 font-mono text-[11px] text-red-700">{error}</p>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => void handleBackup()}
          disabled={busy !== null}
          className="inline-flex items-center gap-1.5 border border-[#120D0B] bg-[#120D0B] px-3 py-2 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[#F9F6F1] hover:bg-[#2A1F1B] disabled:opacity-50"
        >
          <Download className="h-3.5 w-3.5" />
          {busy === 'backup' ? 'Bundling ZIP...' : 'Download All Customer Data'}
        </button>

        <button
          type="button"
          onClick={() => setConfirmOpen(true)}
          disabled={busy !== null || (usage?.orderCount ?? 0) === 0}
          className="inline-flex items-center gap-1.5 border border-red-700 bg-white px-3 py-2 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-red-700 hover:bg-red-50 disabled:opacity-40"
        >
          <Trash2 className="h-3.5 w-3.5" />
          Clear Customer Data
        </button>
      </div>

      {confirmOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
        >
          <div className="w-full max-w-sm border border-[#120D0B] bg-[#F9F6F1] p-5 text-[#120D0B]">
            <h3 className="font-mono text-xs font-bold uppercase tracking-[0.16em]">
              Confirm Customer Data Clear
            </h3>
            <p className="mt-2 text-xs leading-relaxed text-[#4E3D32]">
              Delete all {usage?.orderCount ?? 0} orders and {usage?.photoCount ?? 0} customer photos?
              You can undo this for 30 minutes. Your menu and settings stay safe.
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmOpen(false)}
                className="border border-[#120D0B] bg-white px-3 py-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.12em]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleSoftDelete()}
                disabled={busy === 'delete'}
                className="border border-red-700 bg-red-700 px-3 py-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-white"
              >
                {busy === 'delete' ? 'Deleting...' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
