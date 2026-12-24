import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  ChevronRight,
  Clock,
  MapPin,
  MessageCircle,
  Phone,
  Search,
  User,
  X,
} from 'lucide-react';
import type { Order, StoreSettings } from '../../types/bakery';
import { ORDER_STATUSES } from '../../types/bakery';
import { formatCurrency } from '../../bakeBoxLogic';
import {
  DEFAULT_ORDER_COMPLETED_DELIVERY_MESSAGE,
  DEFAULT_ORDER_COMPLETED_MESSAGE,
  formatOrderCompletedMessage,
  formatOrderItemsSummary,
  isDeliveryFulfillment,
  normalizeWhatsAppNumber,
} from '../../lib/orders';
import { googleMapsLink } from '../../lib/delivery';
import { setOrderStatus } from '../../lib/adminApi';
import type { ToastTone } from '../ToastBanner';
import { getErrorMessage, getStatusStyle } from './adminUtils';

interface OrdersViewProps {
  orders: Order[];
  settings: StoreSettings;
  onRefresh: () => Promise<void>;
  showToast: (message: string, tone?: ToastTone) => void;
}

function customerChatUrl(order: Order, settings: StoreSettings): string {
  const digits = normalizeWhatsAppNumber(order.customerPhone) ?? order.customerPhone.replace(/\D/g, '');
  const isDelivery = isDeliveryFulfillment(order.fulfillment);
  const template = isDelivery
    ? settings.orderCompletedDeliveryMessage
    : settings.orderCompletedMessage;
  const fallback = isDelivery
    ? DEFAULT_ORDER_COMPLETED_DELIVERY_MESSAGE
    : DEFAULT_ORDER_COMPLETED_MESSAGE;
  const text = formatOrderCompletedMessage(
    template,
    {
      name: order.customerName,
      bakery: settings.bakeryName,
      items: formatOrderItemsSummary(order.items),
    },
    fallback
  );
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

const ACTIVE_STATUSES = ORDER_STATUSES.filter((status) => status !== 'Completed');

function customerTelHref(phone: string): string {
  return `tel:${phone.replace(/[^\d+]/g, '')}`;
}

function customerWhatsAppHref(phone: string): string {
  const digits = normalizeWhatsAppNumber(phone) ?? phone.replace(/\D/g, '');
  return `https://wa.me/${digits}`;
}

const PUBLIC_TRACKING_ORIGIN = 'https://the-bake-box.thebakebox08.workers.dev';

function orderTrackingUrl(order: Order): string {
  return `${PUBLIC_TRACKING_ORIGIN}/bill/${encodeURIComponent(order.id || order.ref)}`;
}

const ACTIVE_STATUS_NUDGES: Record<
  Exclude<Order['status'], 'Completed'>,
  (name: string, ref: string, url: string) => string
> = {
  Pending: (name, ref, url) =>
    `Hi ${name}, thanks for your order ${ref}! We've received it and will confirm shortly. Track your live order status here: ${url}`,
  Confirmed: (name, ref, url) =>
    `Hi ${name}, your order ${ref} is confirmed and will be prepared soon. Track your live order status here: ${url}`,
  Preparing: (name, ref, url) =>
    `Hi ${name}, your order ${ref} is being freshly prepared. Track your live order status here: ${url}`,
  Ready: (name, ref, url) =>
    `Hi ${name}, your order ${ref} is ready! Track your live order status here: ${url}`,
};

function activeOrderWhatsAppHref(order: Order): string {
  const digits = normalizeWhatsAppNumber(order.customerPhone) ?? order.customerPhone.replace(/\D/g, '');
  if (order.status === 'Completed') return `https://wa.me/${digits}`;
  const nudge = ACTIVE_STATUS_NUDGES[order.status] ?? ACTIVE_STATUS_NUDGES.Pending;
  const text = nudge(order.customerName || 'there', order.ref, orderTrackingUrl(order));
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

function playNewOrderChime() {
  try {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const AudioCtor =
      window.AudioContext ??
      (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) return;
    const ctx = new AudioCtor();
    const now = ctx.currentTime;
    [880, 1174.66].forEach((freq, index) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const start = now + index * 0.12;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.08, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.22);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.24);
    });
    window.setTimeout(() => {
      void ctx.close();
    }, 600);
  } catch {
    // Audio is best-effort; ignore autoplay or Web Audio failures.
  }
}

export function OrdersView({ orders, settings, onRefresh, showToast }: OrdersViewProps) {
  const [activeTab, setActiveTab] = useState<'active' | 'completed'>('active');
  const [statusFilter, setStatusFilter] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [busy, setBusy] = useState(false);
  const seenOrderIds = useRef<Set<string> | null>(null);

  const activeOrders = useMemo(
    () => orders.filter((order) => order.status !== 'Completed'),
    [orders]
  );
  const completedOrders = useMemo(
    () => orders.filter((order) => order.status === 'Completed'),
    [orders]
  );

  const filtered = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const base =
      activeTab === 'active'
        ? activeOrders.filter((order) => statusFilter === 'All' || order.status === statusFilter)
        : completedOrders;
    if (!query) return base;
    return base.filter((order) => (order.customerName || '').toLowerCase().includes(query));
  }, [activeTab, activeOrders, completedOrders, statusFilter, searchQuery]);

  useEffect(() => {
    const currentIds = orders.map((order) => order.id);
    const seen = seenOrderIds.current;
    if (!seen) {
      seenOrderIds.current = new Set(currentIds);
      return;
    }
    const hasNewOrder = currentIds.some((id) => !seen.has(id));
    currentIds.forEach((id) => seen.add(id));
    if (hasNewOrder) playNewOrderChime();
  }, [orders]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      void onRefresh();
    }, 30000);
    return () => window.clearInterval(timer);
  }, [onRefresh]);

  const updateOrderStatus = async (order: Order, status: string) => {
    setBusy(true);
    try {
      await setOrderStatus(order.id, status);
      await onRefresh();
      setSelectedOrder((prev) => (prev && prev.id === order.id ? { ...prev, status } : prev));
      showToast(`Order for ${order.customerName} marked as ${status}`, 'success');
    } catch (error) {
      showToast(getErrorMessage(error, 'Could not update the order.'), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-heading text-2xl font-extrabold text-[#3D1F16]">
          Order &amp; Inquiry Management
        </h1>
        <p className="text-sm text-[#6B5E55]">
          Review customer details and update preparation status. Orders are deleted automatically 72
          hours after they are placed.
        </p>
      </div>

      <div className="relative max-w-sm">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8C6D58]"
          aria-hidden="true"
        />
        <input
          type="search"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search by customer name..."
          aria-label="Search orders by customer name"
          className="w-full min-h-10 rounded-full border border-[#E2D7C8] bg-[#F9F6F1] py-2 pl-9 pr-9 text-sm text-[#3D1F16] placeholder:text-[#8C6D58] focus:border-[#6E4A3A] focus:outline-none"
        />
        {searchQuery && (
          <button
            type="button"
            onClick={() => setSearchQuery('')}
            aria-label="Clear search"
            className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-[#8C6D58] hover:text-[#3D1F16]"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
      </div>

      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Order views">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'active'}
          onClick={() => setActiveTab('active')}
          className={`px-4 py-2 rounded-full text-xs font-bold transition-colors ${
            activeTab === 'active'
              ? 'bg-[#6E4A3A] text-[#F9F6F1]'
              : 'bg-[#F9F6F1] text-[#5C4A3E] border border-[#E2D7C8]'
          }`}
        >
          Active Queue ({activeOrders.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'completed'}
          onClick={() => setActiveTab('completed')}
          className={`px-4 py-2 rounded-full text-xs font-bold transition-colors ${
            activeTab === 'completed'
              ? 'bg-[#6E4A3A] text-[#F9F6F1]'
              : 'bg-[#F9F6F1] text-[#5C4A3E] border border-[#E2D7C8]'
          }`}
        >
          Completed ({completedOrders.length})
        </button>
      </div>

      {activeTab === 'active' && (
        <div className="flex flex-wrap gap-2">
          {['All', ...ACTIVE_STATUSES].map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => setStatusFilter(status)}
              aria-pressed={statusFilter === status}
              className={`px-4 py-1.5 rounded-full text-xs font-bold transition-colors ${
                statusFilter === status
                  ? 'bg-[#6E4A3A] text-[#F9F6F1]'
                  : 'bg-[#F9F6F1] text-[#5C4A3E] border border-[#E2D7C8]'
              }`}
            >
              {status}
            </button>
          ))}
        </div>
      )}

      <div className="bg-[#F9F6F1] border border-[#E2D7C8] rounded-xl divide-y divide-[#E5DACB]">
        {filtered.length === 0 ? (
          <p className="p-8 text-center text-sm text-[#6B5E55]">
            {activeTab === 'active' ? 'No orders in this status.' : 'No completed orders yet.'}
          </p>
        ) : (
          filtered.map((order) => (
            <div
              key={order.id}
              role="button"
              tabIndex={0}
              onClick={() => setSelectedOrder(order)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  setSelectedOrder(order);
                }
              }}
              className="w-full text-left p-4 sm:p-5 hover:bg-[#EFE8DE]/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors cursor-pointer"
            >
              <div>
                <div>
                  <span className="text-sm font-semibold text-[#3D1F16]">
                    {order.customerName}
                  </span>
                  <span className="text-xs text-[#6B5E55] ml-2.5">{order.customerPhone}</span>
                </div>
                <p className="text-xs text-[#6B5E55] mt-1">
                  {order.type} • {order.fulfillment} • Needed: {order.requiredDate || 'ASAP'}
                </p>
                <div className="flex flex-wrap items-center gap-2 mt-2">
                  <a
                    href={customerTelHref(order.customerPhone)}
                    onClick={(event) => event.stopPropagation()}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#F9F6F1] border border-[#E2D7C8] text-[#4A251B] text-[11px] font-bold"
                  >
                    <Phone className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Call</span>
                  </a>
                  <a
                    href={activeOrderWhatsAppHref(order)}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(event) => event.stopPropagation()}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#25D366] hover:bg-[#1FB858] text-white text-[11px] font-bold"
                  >
                    <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>WhatsApp</span>
                  </a>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <span className="font-heading font-bold text-sm text-[#3D1F16] tabular-nums">
                  {formatCurrency(order.total, settings.currencySymbol)}
                </span>
                <span
                  className={`px-3 py-1 rounded-full text-xs font-bold border ${getStatusStyle(
                    order.status
                  )}`}
                >
                  {order.status}
                </span>
                <ChevronRight className="w-4 h-4 text-[#8C7B6E]" aria-hidden="true" />
              </div>
            </div>
          ))
        )}
      </div>

      {selectedOrder && (
        <div className="fixed inset-0 z-50 bg-[#2B1D16]/55 flex justify-end">
          <div
            className="bg-[#F9F6F1] w-full max-w-lg h-full flex flex-col shadow-2xl border-l border-[#E2D7C8]"
            role="dialog"
            aria-modal="true"
            aria-label="Order details"
          >
            <div className="px-6 py-4 border-b border-[#E2D7C8] bg-[#EFE8DE] flex items-center justify-between">
              <div>
                <h2 className="font-heading text-lg font-extrabold text-[#3D1F16]">
                  Order Details
                </h2>
                <p className="text-xs text-[#6B5E55]">{selectedOrder.type}</p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedOrder(null)}
                className="p-2 rounded-full hover:bg-[#E2D7C8]"
                aria-label="Close order details"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-5">
              <div className="space-y-2">
                <p className="block text-xs font-bold uppercase tracking-wider text-[#5C4A3E]">
                  Update Order Status
                </p>
                <div className="flex flex-wrap gap-2">
                  {ORDER_STATUSES.map((status) => (
                    <button
                      key={status}
                      type="button"
                      disabled={busy}
                      onClick={() => updateOrderStatus(selectedOrder, status)}
                      aria-pressed={selectedOrder.status === status}
                      className={`px-3.5 py-1.5 rounded-full text-xs font-bold border transition-colors disabled:opacity-60 ${
                        selectedOrder.status === status
                          ? 'bg-[#6E4A3A] text-white border-[#6E4A3A]'
                          : 'bg-white text-[#4A251B] border-[#DFD3C3] hover:bg-[#EFE8DE]'
                      }`}
                    >
                      {status}
                    </button>
                  ))}
                </div>
              </div>

              <div className="bg-white border border-[#E5DACB] rounded-xl p-4 space-y-2 text-sm">
                <p className="font-bold text-[#3D1F16] flex items-center gap-2">
                  <User className="w-4 h-4 text-[#6E4A3A]" aria-hidden="true" />
                  <span>{selectedOrder.customerName}</span>
                </p>
                <p className="text-[#6B5E55] flex items-center gap-2">
                  <Phone className="w-4 h-4 text-[#6E4A3A]" aria-hidden="true" />
                  <span>{selectedOrder.customerPhone}</span>
                </p>
                <p className="text-[#6B5E55] flex items-start gap-2">
                  <MapPin className="w-4 h-4 text-[#6E4A3A] shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    <strong>{selectedOrder.fulfillment}:</strong> {selectedOrder.address}
                  </span>
                </p>
                {typeof selectedOrder.delivery_lat === 'number' &&
                  typeof selectedOrder.delivery_lng === 'number' && (
                    <p className="text-[#6B5E55] flex flex-wrap items-center gap-2 text-xs">
                      <a
                        href={googleMapsLink(selectedOrder.delivery_lat, selectedOrder.delivery_lng)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-bold text-[#6E4A3A] underline"
                      >
                        Open in Google Maps
                      </a>
                      {typeof selectedOrder.delivery_distance_km === 'number' && (
                        <span>· {selectedOrder.delivery_distance_km.toFixed(1)} km</span>
                      )}
                      {Number(selectedOrder.delivery_fee) > 0 && (
                        <span>· Delivery Fee: ₹{Math.round(Number(selectedOrder.delivery_fee))}</span>
                      )}
                    </p>
                  )}
                {selectedOrder.requiredDate && (
                  <p className="text-[#6B5E55] flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-[#6E4A3A]" aria-hidden="true" />
                    <span>Required Date: {selectedOrder.requiredDate}</span>
                  </p>
                )}
                <p className="text-[#6B5E55] flex items-center gap-2">
                  <Clock className="w-4 h-4 text-[#6E4A3A]" aria-hidden="true" />
                  <span>Placed: {new Date(selectedOrder.createdAt).toLocaleString('en-IN')}</span>
                </p>
              </div>

              <div className="space-y-2.5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#5C4A3E]">
                  Ordered Items
                </h3>
                {selectedOrder.items.map((item, index) => (
                  <div
                    key={`${item.name}-${index}`}
                    className="bg-white border border-[#E5DACB] rounded-xl p-4 space-y-1.5"
                  >
                    <div className="flex justify-between gap-2 text-sm font-bold text-[#3D1F16]">
                      <span>
                        {item.name} × {item.quantity}
                      </span>
                      <span className="tabular-nums">
                        {formatCurrency(
                          item.unitPrice * item.quantity,
                          settings.currencySymbol
                        )}
                      </span>
                    </div>
                    {item.customDetails && (
                      <div className="text-xs text-[#6B5E55] pt-1 space-y-1 border-t border-[#EFE8DE]">
                        {item.customDetails.flavour && (
                          <p>
                            Flavour: <strong>{item.customDetails.flavour}</strong>
                          </p>
                        )}
                        {(item.customDetails.weight || item.customDetails.size) && (
                          <p>
                            Size:{' '}
                            <strong>
                              {item.customDetails.weight || item.customDetails.size}
                            </strong>
                          </p>
                        )}
                        <p>
                          Eggless:{' '}
                          <strong>{item.customDetails.eggless ? 'Yes' : 'No'}</strong>
                        </p>
                        {item.customDetails.toppings && item.customDetails.toppings.length > 0 && (
                          <p>
                            Toppings: <strong>{item.customDetails.toppings.join(', ')}</strong>
                          </p>
                        )}
                        {item.customDetails.customTopping && (
                          <p>
                            Custom Topping:{' '}
                            <strong>{item.customDetails.customTopping}</strong>
                          </p>
                        )}
                        {item.customDetails.occasion && (
                          <p>
                            Occasion: <strong>{item.customDetails.occasion}</strong>
                          </p>
                        )}
                        {item.customDetails.cakeMessage && (
                          <p>
                            Message: <strong>&quot;{item.customDetails.cakeMessage}&quot;</strong>
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {selectedOrder.notes && (
                <div className="bg-[#EFE8DE] rounded-xl p-3.5 text-xs text-[#3D1F16]">
                  <strong>Notes:</strong> {selectedOrder.notes}
                </div>
              )}
            </div>

            <div className="p-5 border-t border-[#E2D7C8] bg-[#EFE8DE] flex items-center justify-between gap-3">
              <div>
                <p className="text-xs text-[#6B5E55]">Total Amount</p>
                <p className="font-heading text-xl font-extrabold text-[#3D1F16] tabular-nums">
                  {formatCurrency(selectedOrder.total, settings.currencySymbol)}
                </p>
              </div>
              <a
                href={customerChatUrl(selectedOrder, settings)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#25D366] hover:bg-[#1FB858] text-white text-xs font-bold"
              >
                <MessageCircle className="w-4 h-4" aria-hidden="true" />
                <span>Message Customer</span>
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
