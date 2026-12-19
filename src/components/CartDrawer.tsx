import { useState } from 'react';
import { MessageCircle, Minus, Plus, ShoppingBag, Store, Trash2, Truck, X } from 'lucide-react';
import type { CartItem, CheckoutDetails, StoreSettings } from '../types/bakery';
import { cartTotal, todayIso, validateCheckout } from '../bakeBoxLogic';
import { BakeryImage, formatINR } from './Brand';

interface CartDrawerProps {
  open: boolean;
  onClose: () => void;
  cart: CartItem[];
  settings: StoreSettings;
  onUpdateQty: (key: string, delta: number) => void;
  onRemove: (key: string) => void;
  onSubmit: (details: CheckoutDetails) => void;
}

export function CartDrawer({
  open,
  onClose,
  cart,
  settings,
  onUpdateQty,
  onRemove,
  onSubmit,
}: CartDrawerProps) {
  const currencySymbol = settings.currencySymbol || '₹';
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [fulfillment, setFulfillment] = useState('Store Pickup');
  const [address, setAddress] = useState('');
  const [requiredDate, setRequiredDate] = useState(todayIso);
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');

  if (!open) return null;

  const total = cartTotal(cart);

  const handleCheckout = (event: React.FormEvent) => {
    event.preventDefault();
    setError('');

    const details: CheckoutDetails = {
      customerName: customerName.trim(),
      customerPhone: customerPhone.trim(),
      fulfillment,
      address:
        fulfillment === 'Home Delivery'
          ? address.trim()
          : `Store Pickup — ${settings.address}`,
      requiredDate,
      notes: notes.trim(),
    };

    const message = validateCheckout(details, { hasItems: cart.length > 0 });
    if (message) {
      setError(message);
      return;
    }

    onSubmit(details);
    setCustomerName('');
    setCustomerPhone('');
    setAddress('');
    setNotes('');
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-[#2B1D16]/55 backdrop-blur-xs">
      <div
        className="bg-[#F9F6F1] w-full max-w-md h-full flex flex-col shadow-2xl border-l border-[#E2D7C8] pb-[calc(1.25rem+env(safe-area-inset-bottom))]"
        role="dialog"
        aria-modal="true"
        aria-label="Your bake box"
      >
        <div className="px-6 py-4 border-b border-[#E2D7C8] flex items-center justify-between bg-[#EFE8DE]">
          <div className="flex items-center gap-2.5">
            <ShoppingBag className="w-5 h-5 text-[#4A251B]" aria-hidden="true" />
            <h2 className="font-heading text-lg font-extrabold text-[#3D1F16]">Your Bake Box</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full hover:bg-[#E2D7C8] text-[#4A251B]"
            aria-label="Close Cart"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {cart.length === 0 ? (
            <div className="text-center py-16 space-y-3">
              <ShoppingBag className="w-10 h-10 text-[#C2B29F] mx-auto" aria-hidden="true" />
              <p className="font-heading font-bold text-[#3D1F16]">Your box is empty</p>
              <p className="text-xs text-[#6B5E55]">
                Explore our cake menu or build a custom cake to get started.
              </p>
              <button
                type="button"
                onClick={onClose}
                className="mt-2 px-5 py-2 rounded-full bg-[#6E4A3A] text-[#F9F6F1] text-xs font-bold uppercase tracking-wider"
              >
                Browse the Menu
              </button>
            </div>
          ) : (
            <>
              <div className="space-y-3">
                {cart.map((item) => (
                  <div
                    key={item.key}
                    className="flex gap-3.5 p-3 bg-white border border-[#E5DACB] rounded-xl"
                  >
                    <BakeryImage
                      src={item.image}
                      alt={item.name}
                      className="w-14 h-14 rounded-lg object-cover shrink-0 bg-[#EFE8DE]"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <p className="font-heading text-sm font-bold text-[#3D1F16] leading-snug">
                          {item.name}
                        </p>
                        <button
                          type="button"
                          onClick={() => onRemove(item.key)}
                          className="text-[#9A8575] hover:text-red-700 p-0.5 shrink-0"
                          aria-label={`Remove ${item.name}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>

                      {item.customDetails && (
                        <p className="text-[11px] text-[#6B5E55] mt-1 leading-snug">
                          {[
                            item.customDetails.weight || item.customDetails.size,
                            item.customDetails.flavour,
                            item.customDetails.eggless ? 'Eggless' : null,
                            item.customDetails.toppings?.join(', '),
                            item.customDetails.customTopping
                              ? `Custom: ${item.customDetails.customTopping}`
                              : null,
                            item.customDetails.occasion,
                          ]
                            .filter(Boolean)
                            .join(' • ')}
                        </p>
                      )}

                      <div className="flex items-center justify-between mt-2.5">
                        <span className="text-sm font-bold text-[#4A251B] tabular-nums">
                          {formatINR(item.unitPrice * item.quantity, currencySymbol)}
                        </span>
                        <div className="flex items-center gap-2 bg-[#EFE8DE] rounded-full px-1.5 py-0.5">
                          <button
                            type="button"
                            onClick={() => onUpdateQty(item.key, -1)}
                            className="w-6 h-6 rounded-full bg-white flex items-center justify-center text-[#4A251B]"
                            aria-label={`Reduce quantity of ${item.name}`}
                          >
                            <Minus className="w-3 h-3" aria-hidden="true" />
                          </button>
                          <span className="text-xs font-bold tabular-nums w-4 text-center">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => onUpdateQty(item.key, 1)}
                            className="w-6 h-6 rounded-full bg-[#6E4A3A] text-white flex items-center justify-center"
                            aria-label={`Increase quantity of ${item.name}`}
                          >
                            <Plus className="w-3 h-3" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <form
                id="cart-checkout-form"
                onSubmit={handleCheckout}
                className="space-y-3.5 pt-2 border-t border-[#E5DACB]"
              >
                <h3 className="font-heading text-sm font-bold uppercase tracking-wider text-[#3D1F16]">
                  Order &amp; Fulfillment Details
                </h3>

                <div className="grid grid-cols-2 gap-2.5">
                  {['Store Pickup', 'Home Delivery'].map((mode) => (
                    <button
                      type="button"
                      key={mode}
                      onClick={() => setFulfillment(mode)}
                      aria-pressed={fulfillment === mode}
                      className={`py-2 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition-colors ${
                        fulfillment === mode
                          ? 'bg-[#6E4A3A] text-white border-[#6E4A3A]'
                          : 'bg-white text-[#4A251B] border-[#DFD3C3]'
                      }`}
                    >
                      {mode === 'Store Pickup' ? (
                        <Store className="w-3.5 h-3.5" aria-hidden="true" />
                      ) : (
                        <Truck className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      <span>{mode}</span>
                    </button>
                  ))}
                </div>

                <label className="sr-only" htmlFor="cart-name">
                  Your full name
                </label>
                <input
                  id="cart-name"
                  type="text"
                  value={customerName}
                  onChange={(event) => setCustomerName(event.target.value)}
                  maxLength={120}
                  autoComplete="name"
                  placeholder="Your Full Name *"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#DFD3C3] text-sm focus:outline-none focus:border-[#6E4A3A]"
                />

                <label className="sr-only" htmlFor="cart-phone">
                  Phone or WhatsApp number
                </label>
                <input
                  id="cart-phone"
                  type="tel"
                  value={customerPhone}
                  onChange={(event) => setCustomerPhone(event.target.value)}
                  maxLength={30}
                  autoComplete="tel"
                  placeholder="10-digit mobile number (e.g. 9876543210) *"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#DFD3C3] text-sm focus:outline-none focus:border-[#6E4A3A]"
                />

                <div>
                  <label
                    htmlFor="cart-date"
                    className="block text-[11px] font-bold uppercase tracking-wider text-[#6B5E55] mb-1"
                  >
                    Preferred Date
                  </label>
                  <input
                    id="cart-date"
                    type="date"
                    value={requiredDate}
                    min={todayIso()}
                    onChange={(event) => setRequiredDate(event.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl bg-white border border-[#DFD3C3] text-sm focus:outline-none focus:border-[#6E4A3A]"
                  />
                </div>

                {fulfillment === 'Home Delivery' && (
                  <>
                    <label className="sr-only" htmlFor="cart-address">
                      Delivery address
                    </label>
                    <textarea
                      id="cart-address"
                      rows={2}
                      value={address}
                      onChange={(event) => setAddress(event.target.value)}
                      maxLength={500}
                      placeholder="Complete Delivery Address & Landmark *"
                      className="w-full px-3.5 py-2 rounded-xl bg-white border border-[#DFD3C3] text-sm focus:outline-none focus:border-[#6E4A3A]"
                    />
                  </>
                )}

                <label className="sr-only" htmlFor="cart-notes">
                  Special notes
                </label>
                <input
                  id="cart-notes"
                  type="text"
                  value={notes}
                  onChange={(event) => setNotes(event.target.value)}
                  maxLength={1000}
                  placeholder="Special notes or cake message (optional)"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#DFD3C3] text-sm focus:outline-none focus:border-[#6E4A3A]"
                />

                {error && (
                  <p
                    role="alert"
                    className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2"
                  >
                    {error}
                  </p>
                )}
              </form>
            </>
          )}
        </div>

        {cart.length > 0 && (
          <div className="p-5 border-t border-[#E2D7C8] bg-[#EFE8DE] space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-[#5C4A3E]">
                Total Amount
              </span>
              <span className="font-heading text-xl font-extrabold text-[#3D1F16] tabular-nums">
                {formatINR(total, currencySymbol)}
              </span>
            </div>
            <button
              type="submit"
              form="cart-checkout-form"
              className="w-full py-3.5 px-5 rounded-full bg-[#6E4A3A] hover:bg-[#4A251B] text-[#F9F6F1] text-xs font-bold uppercase tracking-[0.12em] flex items-center justify-center gap-2 transition-colors shadow-sm"
            >
              <MessageCircle className="w-4 h-4" aria-hidden="true" />
              <span>Send Order on WhatsApp</span>
            </button>
            <p className="text-[11px] text-[#6B5E55] text-center leading-relaxed">
              Your order is sent to our kitchen on WhatsApp for confirmation.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
