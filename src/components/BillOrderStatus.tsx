import { useState, useEffect, type ReactNode } from 'react';
import { Bell, BellRing, Check } from 'lucide-react';
import { ORDER_STATUSES, type OrderStatus } from '../types/bakery';

function urlBase64ToUint8Array(value: string): Uint8Array<ArrayBuffer> {
  const padded = value.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(value.length / 4) * 4, '=');
  const binary = atob(padded);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function pushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

/** Read-only, customer-facing order progress tracker shown above the bill. */
export function BillOrderStatus({
  status,
  orderRef,
}: {
  status: OrderStatus;
  orderRef?: string;
}): ReactNode {
  const currentIndex = Math.max(0, ORDER_STATUSES.indexOf(status));
  const currentStatus = ORDER_STATUSES[currentIndex];

  const [vapidKey, setVapidKey] = useState<string | null>(null);
  const [subscribed, setSubscribed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!pushSupported() || !orderRef) return;
    let cancelled = false;
    fetch('/api/push/vapid-public-key', { headers: { Accept: 'application/json' } })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled) return;
        if (data?.enabled && typeof data.publicKey === 'string' && data.publicKey) {
          setVapidKey(data.publicKey);
        }
      })
      .catch(() => {});

    if (Notification.permission === 'granted' && 'serviceWorker' in navigator) {
      navigator.serviceWorker
        .getRegistration('/sw.js')
        .then((reg) => reg?.pushManager.getSubscription())
        .then((sub) => {
          if (!cancelled && sub) setSubscribed(true);
        })
        .catch(() => {});
    }
    return () => {
      cancelled = true;
    };
  }, [orderRef]);

  const enableNotifications = async () => {
    if (!orderRef || !vapidKey || busy) return;
    setBusy(true);
    setError(null);
    try {
      const permission =
        Notification.permission === 'granted'
          ? 'granted'
          : await Notification.requestPermission();
      if (permission !== 'granted') {
        setError('Notifications blocked in browser.');
        return;
      }
      const registration = await navigator.serviceWorker.register('/sw.js');
      let subscription = await registration.pushManager.getSubscription();
      if (!subscription) {
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(vapidKey),
        });
      }
      const res = await fetch('/api/push/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ order_ref: orderRef, subscription: subscription.toJSON() }),
      });
      if (!res.ok) {
        throw new Error(await res.text().catch(() => '') || `Subscribe failed (${res.status})`);
      }
      setSubscribed(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not enable notifications.');
    } finally {
      setBusy(false);
    }
  };

  const canNotify = pushSupported() && Boolean(orderRef) && Boolean(vapidKey);

  return (
    <section
      aria-label="Order status"
      className="border border-[#E5DACB] bg-[#F9F6F1] px-4 py-4 sm:px-5"
    >
      <div className="flex items-center justify-between gap-3">
        <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#8C6D58]">
          Order Status
        </p>
        <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#6E4A3A]">
          {currentStatus}
        </p>
      </div>
      <ol className="mt-4 grid grid-cols-5" aria-label="Order progress">
        {ORDER_STATUSES.map((step, index) => {
          const isCompleted = index < currentIndex;
          const isCurrent = index === currentIndex;
          const isReached = index <= currentIndex;

          return (
            <li
              key={step}
              className="relative flex flex-col items-center text-center"
              aria-current={isCurrent ? 'step' : undefined}
            >
              {index > 0 && (
                <span
                  aria-hidden="true"
                  className={`absolute right-1/2 top-3.5 h-[2px] w-full -translate-y-1/2 ${
                    isReached ? 'bg-[#6E4A3A]' : 'bg-[#DFD3C3]'
                  }`}
                />
              )}
              <span
                aria-hidden="true"
                className={`relative z-10 flex h-7 w-7 items-center justify-center rounded-full border-2 transition-colors ${
                  isCompleted
                    ? 'border-[#6E4A3A] bg-[#6E4A3A] text-[#F9F6F1]'
                    : isCurrent
                      ? 'border-[#6E4A3A] bg-[#F9F6F1] text-[#6E4A3A]'
                      : 'border-[#DFD3C3] bg-[#F9F6F1] text-[#9A8575]'
                }`}
              >
                {isCompleted ? (
                  <Check className="h-3.5 w-3.5" strokeWidth={3} />
                ) : (
                  <span
                    className={`h-2 w-2 rounded-full ${
                      isCurrent ? 'bg-[#6E4A3A]' : 'bg-[#DFD3C3]'
                    }`}
                  />
                )}
              </span>
              <span
                className={`mt-2 text-[9px] font-bold uppercase leading-tight tracking-[0.04em] sm:text-[10px] sm:tracking-[0.08em] ${
                  isCurrent
                    ? 'text-[#3D1F16]'
                    : isCompleted
                      ? 'text-[#6E4A3A]'
                      : 'text-[#9A8575]'
                }`}
              >
                {step}
              </span>
            </li>
          );
        })}
      </ol>
      {canNotify && (
        <div className="mt-4 flex flex-col items-start gap-1.5 border-t border-[#E5DACB] pt-3 sm:flex-row sm:items-center sm:justify-between">
          <button
            type="button"
            onClick={enableNotifications}
            disabled={subscribed || busy}
            className="inline-flex min-h-9 items-center justify-center gap-2 rounded-full border border-[#E2D7C8] bg-[#F9F6F1] px-4 py-1.5 text-[10px] font-bold uppercase tracking-[0.1em] text-[#6E4A3A] transition-colors hover:border-[#6E4A3A] disabled:cursor-default disabled:border-[#6E4A3A] disabled:bg-[#E7DDD0] disabled:text-[#3D1F16] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#6E4A3A] focus-visible:ring-offset-2 focus-visible:ring-offset-[#F9F6F1]"
          >
            {subscribed ? (
              <BellRing className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Bell className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{subscribed ? 'Notifications On' : busy ? 'Enabling…' : 'Notify me of updates'}</span>
          </button>
          {error && (
            <p className="text-[11px] leading-snug text-[#A63A2B]" role="alert">
              {error}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
