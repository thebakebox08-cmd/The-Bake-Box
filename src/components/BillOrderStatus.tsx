import { useState, useEffect, type ReactNode } from 'react';
import {
  BadgeCheck,
  Bell,
  BellRing,
  Bike,
  CheckCircle2,
  ChefHat,
  Clock3,
  RefreshCw,
  ShoppingBag,
  type LucideIcon,
} from 'lucide-react';
import { ORDER_STATUSES, type OrderStatus } from '../types/bakery';
import { isDeliveryFulfillment } from '../lib/orders';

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

function formatSlotDate(raw: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw.trim());
  if (!match) return raw.trim();
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const date = new Date(year, month, day);
  if (Number.isNaN(date.getTime())) return raw.trim();

  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const target = new Date(year, month, day);
  const diffDays = Math.round((target.getTime() - today.getTime()) / 86_400_000);
  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return 'Tomorrow';

  return date.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    ...(year !== now.getFullYear() ? { year: 'numeric' } : {}),
  });
}

function formatSlotPill(requiredDate: string | undefined, isDelivery: boolean): string | null {
  const mode = isDelivery ? 'Delivery' : 'Pickup';
  const raw = requiredDate?.trim();
  if (!raw) return mode;

  const [datePart, ...rest] = raw.split(/\s*[·•|]\s*/);
  const date = datePart ? formatSlotDate(datePart) : '';
  const time = rest.join(' ').trim();
  return [date, time, mode].filter(Boolean).join(' • ');
}

function formatUpdatedTime(timestamp: number): string {
  return new Date(timestamp).toLocaleTimeString('en-IN', {
    hour: 'numeric',
    minute: '2-digit',
  });
}

function stageCopy(status: OrderStatus, isDelivery: boolean): { headline: string; subtext: string } {
  switch (status) {
    case 'Pending':
      return {
        headline: 'Waiting for bakery confirmation',
        subtext: isDelivery
          ? 'Sit tight — the bakery will confirm your delivery order shortly.'
          : 'Sit tight — the bakery will confirm your pickup order shortly.',
      };
    case 'Confirmed':
      return {
        headline: 'Order confirmed & scheduled',
        subtext: isDelivery
          ? 'Your order is confirmed and scheduled for home delivery.'
          : 'Your order is confirmed and scheduled for store pickup.',
      };
    case 'Preparing':
      return {
        headline: 'Baking & crafting your order',
        subtext: 'Our bakers are preparing everything fresh for you.',
      };
    case 'Ready':
      return isDelivery
        ? {
            headline: 'Out for delivery',
            subtext: 'Your order is on its way to your address.',
          }
        : {
            headline: 'Ready for pickup',
            subtext: 'Your order is packed and ready — collect it from the bakery.',
          };
    case 'Completed':
      return {
        headline: 'Order completed',
        subtext: isDelivery
          ? 'Delivered — thank you for choosing THE BAKE BOX.'
          : 'Picked up — thank you for choosing THE BAKE BOX.',
      };
  }
}

/** Read-only, customer-facing order progress tracker shown above the bill. */
export function BillOrderStatus({
  status,
  orderRef,
  requiredDate,
  fulfillment,
  lastUpdated,
  onRefresh,
  refreshing = false,
}: {
  status: OrderStatus;
  orderRef?: string;
  requiredDate?: string;
  fulfillment?: string;
  lastUpdated?: number;
  onRefresh?: () => void;
  refreshing?: boolean;
}): ReactNode {
  const currentIndex = Math.max(0, ORDER_STATUSES.indexOf(status));
  const currentStatus = ORDER_STATUSES[currentIndex];
  const isDelivery = isDeliveryFulfillment(fulfillment);
  const slotPill = formatSlotPill(requiredDate, isDelivery);
  const copy = stageCopy(currentStatus, isDelivery);

  const stageIcons: Record<OrderStatus, LucideIcon> = {
    Pending: Clock3,
    Confirmed: BadgeCheck,
    Preparing: ChefHat,
    Ready: isDelivery ? Bike : ShoppingBag,
    Completed: CheckCircle2,
  };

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
  const showFooter = canNotify || Boolean(onRefresh);

  return (
    <section
      aria-label="Order status"
      className="border border-[#E5DACB] bg-[#F9F6F1] px-4 py-4 sm:px-5 sm:py-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <p className="inline-flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.18em] text-[#5C4A3E]">
          <span className="relative flex h-2.5 w-2.5" aria-hidden="true">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#2E7D32] opacity-60" />
            <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-[#2E7D32]" />
          </span>
          Live Status
        </p>
        {slotPill && (
          <p className="inline-flex max-w-full items-center rounded-full border border-[#E2D7C8] bg-[#EFE8DE]/70 px-3 py-1.5 text-[10px] font-bold tabular-nums text-[#4A251B] sm:text-[11px]">
            <span className="truncate">{slotPill}</span>
          </p>
        )}
      </div>

      <div className="mt-3">
        <h2 className="font-heading text-2xl font-extrabold leading-tight tracking-tight text-[#3D1F16] sm:text-[28px]">
          {copy.headline}
        </h2>
        <p className="mt-1 text-sm leading-relaxed text-[#6B5E55]">{copy.subtext}</p>
      </div>

      <ol className="mt-5 grid grid-cols-5 gap-1" aria-label="Order progress">
        {ORDER_STATUSES.map((step, index) => {
          const isCompleted = index < currentIndex;
          const isCurrent = index === currentIndex;
          const isReached = index <= currentIndex;
          const Icon = stageIcons[step];

          return (
            <li
              key={step}
              className="flex flex-col items-center"
              aria-current={isCurrent ? 'step' : undefined}
            >
              <div className="flex w-full items-center" aria-hidden="true">
                <span
                  className={`h-1.5 flex-1 rounded-full transition-colors duration-500 ${
                    index === 0
                      ? 'bg-transparent'
                      : isReached
                        ? 'bg-[#6E4A3A]'
                        : 'bg-[#DFD3C3]'
                  }`}
                />
                <span className="relative flex h-8 w-8 shrink-0 items-center justify-center sm:h-9 sm:w-9">
                  {isCurrent && (
                    <span className="absolute inset-0 animate-ping rounded-full bg-[#6E4A3A]/20" />
                  )}
                  <span
                    className={`relative z-10 flex h-8 w-8 items-center justify-center rounded-full border-2 transition-colors duration-500 sm:h-9 sm:w-9 ${
                      isCompleted
                        ? 'border-[#6E4A3A] bg-[#6E4A3A] text-[#F9F6F1]'
                        : isCurrent
                          ? 'border-[#6E4A3A] bg-[#F9F6F1] text-[#6E4A3A]'
                          : 'border-[#DFD3C3] bg-[#F9F6F1] text-[#9A8575]'
                    }`}
                  >
                    <Icon className="h-4 w-4 sm:h-[18px] sm:w-[18px]" strokeWidth={2.2} />
                  </span>
                </span>
                <span
                  className={`h-1.5 flex-1 rounded-full transition-colors duration-500 ${
                    index === ORDER_STATUSES.length - 1
                      ? 'bg-transparent'
                      : index < currentIndex
                        ? 'bg-[#6E4A3A]'
                        : 'bg-[#DFD3C3]'
                  }`}
                />
              </div>
              <span className="sr-only">{step}</span>
              <span
                aria-hidden="true"
                className={`mt-2 hidden text-center text-[10px] font-bold leading-tight tracking-[0.02em] sm:block ${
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
      <p className="mt-2.5 text-center text-[11px] font-semibold text-[#6B5E55] sm:hidden">
        Step {currentIndex + 1} of {ORDER_STATUSES.length} · {currentStatus}
      </p>

      {showFooter && (
        <div className="mt-4 flex flex-col gap-2.5 border-t border-[#E2D7C8] pt-3.5 sm:flex-row sm:items-center sm:justify-between">
          {canNotify && (
            <button
              type="button"
              onClick={enableNotifications}
              disabled={subscribed || busy}
              className="inline-flex min-h-9 items-center justify-center gap-2 self-start rounded-full border border-[#E2D7C8] bg-[#F9F6F1] px-4 py-1.5 text-[10px] font-bold uppercase tracking-[0.1em] text-[#6E4A3A] transition-colors hover:border-[#6E4A3A] disabled:cursor-default disabled:border-[#6E4A3A] disabled:bg-[#E7DDD0] disabled:text-[#3D1F16] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#6E4A3A] focus-visible:ring-offset-2 focus-visible:ring-offset-[#F9F6F1]"
            >
              {subscribed ? (
                <BellRing className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Bell className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>{subscribed ? 'Notifications On' : busy ? 'Enabling…' : 'Notify me of updates'}</span>
            </button>
          )}
          {canNotify && error && (
            <p className="text-[11px] leading-snug text-[#A63A2B]" role="alert">
              {error}
            </p>
          )}
          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              disabled={refreshing}
              title="Order status auto-updates every 30 seconds"
              className={`inline-flex min-h-9 items-center gap-1.5 self-start rounded-full px-2.5 py-1.5 text-[11px] font-semibold text-[#8C6D58] transition-colors hover:bg-[#E7DDD0] hover:text-[#4A251B] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#6E4A3A] focus-visible:ring-offset-2 focus-visible:ring-offset-[#F9F6F1] disabled:cursor-default sm:self-auto ${
                canNotify ? 'sm:ml-auto' : ''
              }`}
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>
                {refreshing
                  ? 'Updating…'
                  : lastUpdated
                    ? `Updated ${formatUpdatedTime(lastUpdated)}`
                    : 'Auto-updating'}
              </span>
            </button>
          )}
        </div>
      )}
    </section>
  );
}
