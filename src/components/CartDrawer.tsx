import { useEffect, useState } from 'react';
import { MessageCircle, Minus, Plus, ShoppingBag, Store, Trash2, Truck, X } from 'lucide-react';
import type { CartItem, CheckoutDetails, StoreSettings } from '../types/bakery';
import { cartTotal, todayIso, validateCheckout, type SharedCustomerDetails } from '../bakeBoxLogic';
import { calculateDeliveryFee, DEFAULT_MAP_CENTER, fetchRoadDistanceKm, splitAddress } from '../lib/delivery';
import { LocationPicker } from './LocationPicker';
import { BakeryImage, formatINR } from './Brand';

interface CartDrawerProps {
  open: boolean;
  onClose: () => void;
  cart: CartItem[];
  settings: StoreSettings;
  customerDetails?: SharedCustomerDetails;
  onCustomerDetailsChange?: (next: SharedCustomerDetails) => void;
  onUpdateQty: (key: string, delta: number) => void;
  onRemove: (key: string) => void;
  onSubmit: (details: CheckoutDetails) => void;
}

export function CartDrawer({
  open,
  onClose,
  cart,
  settings,
  customerDetails,
  onCustomerDetailsChange,
  onUpdateQty,
  onRemove,
  onSubmit,
}: CartDrawerProps) {
  const currencySymbol = settings.currencySymbol || '₹';
  const [customerName, setCustomerName] = useState(customerDetails?.customerName || '');
  const [customerPhone, setCustomerPhone] = useState(customerDetails?.customerPhone || '');
  const [fulfillment, setFulfillment] = useState(customerDetails?.fulfillment || 'Store Pickup');
  const [address, setAddress] = useState(customerDetails?.address || '');
  const [requiredDate, setRequiredDate] = useState(customerDetails?.requiredDate || todayIso);
  const [notes, setNotes] = useState(customerDetails?.notes || '');
  const [error, setError] = useState('');
  const [deliveryLat, setDeliveryLat] = useState<number | null>(customerDetails?.deliveryLat ?? null);
  const [deliveryLng, setDeliveryLng] = useState<number | null>(customerDetails?.deliveryLng ?? null);
  const [deliveryDistanceKm, setDeliveryDistanceKm] = useState<number | null>(customerDetails?.deliveryDistanceKm ?? null);
  const [deliveryEstimated, setDeliveryEstimated] = useState(customerDetails?.deliveryEstimated ?? false);
  const [deliveryFee, setDeliveryFee] = useState(customerDetails?.deliveryFee ?? 0);
  const [calcBusy, setCalcBusy] = useState(false);
  const [locationConfirmed, setLocationConfirmed] = useState(customerDetails?.locationConfirmed ?? false);
  const [confirmedAddress, setConfirmedAddress] = useState(customerDetails?.confirmedAddress || '');
  const [confirmedLandmark, setConfirmedLandmark] = useState(customerDetails?.confirmedLandmark || '');
  const [editingDetails, setEditingDetails] = useState(false);

  const isDetailsComplete = (
    name: string,
    phone: string,
    mode: string,
    confirmed: boolean,
    landmark: string,
    lat: number | null,
    lng: number | null
  ) => {
    const validName = name.trim().length >= 2;
    const validPhone = phone.replace(/\D/g, '').length >= 10;
    const validDelivery =
      mode !== 'Home Delivery' ||
      (confirmed && landmark.trim().length >= 3 && lat !== null && lng !== null);
    return validName && validPhone && validDelivery;
  };

  const hasValidSavedDetails = isDetailsComplete(
    customerName,
    customerPhone,
    fulfillment,
    locationConfirmed,
    confirmedLandmark,
    deliveryLat,
    deliveryLng
  );

  useEffect(() => {
    if (!open || !customerDetails) return;
    setCustomerName(customerDetails.customerName || '');
    setCustomerPhone(customerDetails.customerPhone || '');
    setFulfillment(customerDetails.fulfillment || 'Store Pickup');
    setAddress(customerDetails.address || '');
    if (customerDetails.requiredDate) setRequiredDate(customerDetails.requiredDate);
    setNotes(customerDetails.notes || '');
    setDeliveryLat(customerDetails.deliveryLat ?? null);
    setDeliveryLng(customerDetails.deliveryLng ?? null);
    setDeliveryDistanceKm(customerDetails.deliveryDistanceKm ?? null);
    setDeliveryEstimated(customerDetails.deliveryEstimated ?? false);
    setDeliveryFee(customerDetails.deliveryFee ?? 0);
    setLocationConfirmed(customerDetails.locationConfirmed ?? false);
    setConfirmedAddress(customerDetails.confirmedAddress || '');
    setConfirmedLandmark(customerDetails.confirmedLandmark || '');
    setEditingDetails(
      !isDetailsComplete(
        customerDetails.customerName || '',
        customerDetails.customerPhone || '',
        customerDetails.fulfillment || 'Store Pickup',
        customerDetails.locationConfirmed ?? false,
        customerDetails.confirmedLandmark || '',
        customerDetails.deliveryLat ?? null,
        customerDetails.deliveryLng ?? null
      )
    );
  }, [open]);

  useEffect(() => {
    if (!onCustomerDetailsChange) return;
    onCustomerDetailsChange({
      customerName,
      customerPhone,
      fulfillment,
      address,
      requiredDate,
      notes,
      deliveryLat,
      deliveryLng,
      deliveryDistanceKm,
      deliveryEstimated,
      deliveryFee,
      locationConfirmed,
      confirmedAddress,
      confirmedLandmark,
    });
  }, [
    customerName,
    customerPhone,
    fulfillment,
    address,
    requiredDate,
    notes,
    deliveryLat,
    deliveryLng,
    deliveryDistanceKm,
    deliveryEstimated,
    deliveryFee,
    locationConfirmed,
    confirmedAddress,
    confirmedLandmark,
    onCustomerDetailsChange,
  ]);

  const hasBakerLocation = true;
  const bakerLat =
    typeof settings.baker_lat === 'number' && Number.isFinite(settings.baker_lat)
      ? settings.baker_lat
      : DEFAULT_MAP_CENTER.lat;
  const bakerLng =
    typeof settings.baker_lng === 'number' && Number.isFinite(settings.baker_lng)
      ? settings.baker_lng
      : DEFAULT_MAP_CENTER.lng;

  useEffect(() => {
    if (fulfillment !== 'Home Delivery' || deliveryLat === null || deliveryLng === null) {
      setDeliveryDistanceKm(null);
      setDeliveryEstimated(false);
      setDeliveryFee(0);
      return;
    }
    let active = true;
    setCalcBusy(true);
    void fetchRoadDistanceKm(
      bakerLat,
      bakerLng,
      deliveryLat,
      deliveryLng
    ).then((result) => {
      if (!active) return;
      setDeliveryDistanceKm(result.distanceKm);
      setDeliveryEstimated(result.estimated);
      setDeliveryFee(calculateDeliveryFee(result.distanceKm, settings));
      setCalcBusy(false);
    });
    return () => {
      active = false;
    };
  }, [
    fulfillment,
    deliveryLat,
    deliveryLng,
    bakerLat,
    bakerLng,
    settings.delivery_base_fare,
    settings.delivery_per_km_rate,
    settings.delivery_free_km,
    settings.delivery_buffer_fee,
  ]);

  if (!open) return null;

  const subtotal = cartTotal(cart);
  const activeDeliveryFee = fulfillment === 'Home Delivery' ? deliveryFee : 0;
  const total = subtotal + activeDeliveryFee;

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
      delivery_lat: fulfillment === 'Home Delivery' ? deliveryLat : null,
      delivery_lng: fulfillment === 'Home Delivery' ? deliveryLng : null,
      delivery_distance_km: fulfillment === 'Home Delivery' ? deliveryDistanceKm : null,
      delivery_fee: activeDeliveryFee,
    };

    const message = validateCheckout(details, { hasItems: cart.length > 0 });
    if (message) {
      setError(message);
      return;
    }
    if (fulfillment === 'Home Delivery' && !locationConfirmed) {
      setError('Please tap "Confirm Location" on the map before placing your delivery order.');
      return;
    }
    if (fulfillment === 'Home Delivery' && confirmedLandmark.trim().length < 3) {
      setError('Please enter your House No., Flat, or Landmark (at least 3 characters) and confirm your location.');
      return;
    }
    if (fulfillment === 'Home Delivery' && calcBusy) {
      setError('Calculating delivery fee — please wait a moment and try again.');
      return;
    }

    onSubmit(details);
    setCustomerName('');
    setCustomerPhone('');
    setAddress('');
    setNotes('');
    setDeliveryLat(null);
    setDeliveryLng(null);
    setDeliveryDistanceKm(null);
    setDeliveryFee(0);
    setLocationConfirmed(false);
    setConfirmedAddress('');
    setConfirmedLandmark('');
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
                <div className="flex items-center justify-between">
                  <h3 className="font-heading text-sm font-bold uppercase tracking-wider text-[#3D1F16]">
                    Order &amp; Fulfillment Details
                  </h3>
                  {!editingDetails && hasValidSavedDetails && (
                    <button
                      type="button"
                      onClick={() => setEditingDetails(true)}
                      className="text-xs font-bold text-[#6E4A3A] underline underline-offset-2 hover:text-[#4A251B]"
                    >
                      Change
                    </button>
                  )}
                </div>

                {!editingDetails && hasValidSavedDetails ? (
                  <div className="rounded-xl border border-[#DFD3C3] bg-[#FBF8F4] p-3.5 space-y-1.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-[#3D1F16]">{customerName}</span>
                      <span className="text-[#6B5E55] tabular-nums">{customerPhone}</span>
                    </div>
                    <div className="flex items-center gap-1.5 text-[#4A251B] font-semibold">
                      {fulfillment === 'Store Pickup' ? (
                        <Store className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      ) : (
                        <Truck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      )}
                      <span>{fulfillment}</span>
                    </div>
                    {fulfillment === 'Home Delivery' && (confirmedLandmark || confirmedAddress) && (
                      <p className="text-[#6B5E55] leading-snug">
                        {confirmedLandmark || confirmedAddress}
                      </p>
                    )}
                  </div>
                ) : (
                  <>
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
                  </>
                )}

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

                {(editingDetails || !hasValidSavedDetails) && fulfillment === 'Home Delivery' && (
                  <>
                    <label className="sr-only" htmlFor="cart-address">
                      Delivery address
                    </label>
                    {!locationConfirmed ? (
                      <LocationPicker
                        showSearch={true}
                        initialLat={deliveryLat}
                        initialLng={deliveryLng}
                        fallbackLat={settings.baker_lat}
                        fallbackLng={settings.baker_lng}
                        distanceKm={hasBakerLocation ? deliveryDistanceKm : undefined}
                        deliveryFee={activeDeliveryFee}
                        calculating={calcBusy}
                        estimated={deliveryEstimated}
                        showConfirmButton={true}
                        heightClass="h-80 sm:h-96"
                        onChange={(loc) => {
                          setDeliveryLat(loc.lat);
                          setDeliveryLng(loc.lng);
                          if (loc.address && !address.trim()) {
                            setAddress(loc.address);
                          }
                        }}
                        onConfirm={(loc) => {
                          setDeliveryLat(loc.lat);
                          setDeliveryLng(loc.lng);
                          setConfirmedAddress(loc.address);
                          setConfirmedLandmark(loc.landmark ?? '');
                          if (loc.address) {
                            setAddress(loc.address);
                          }
                          setLocationConfirmed(true);
                          setError('');
                        }}
                      />
                    ) : (
                      <div className="rounded-xl border border-[#DFD3C3] bg-white p-3 space-y-2">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0 flex-1">
                            {(() => {
                              const split = splitAddress(confirmedAddress || address);
                              return (
                                <>
                                  <p className="truncate text-sm font-bold text-[#442116]">
                                    {split.title || 'Pinned Delivery Location'}
                                  </p>
                                  {split.subtitle && (
                                    <p className="mt-0.5 line-clamp-2 text-[11px] text-[#6B5E55]">
                                      {split.subtitle}
                                    </p>
                                  )}
                                </>
                              );
                            })()}
                          </div>
                          <button
                            type="button"
                            onClick={() => setLocationConfirmed(false)}
                            className="shrink-0 rounded-lg border border-[#442116] px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-[#442116] hover:bg-[#EFE8DE]"
                          >
                            Change
                          </button>
                        </div>
                        {hasBakerLocation && deliveryDistanceKm !== null && (
                          <div className="flex items-center justify-between border-t border-[#EFE8DE] pt-2 text-xs">
                            <span className="text-[#5C4A3E]">
                              Road Distance: <strong>{deliveryDistanceKm.toFixed(1)} km</strong>
                              {deliveryEstimated ? ' (est.)' : ''}
                            </span>
                            <span className="font-bold text-[#3D1F16] tabular-nums">
                              {calcBusy ? '…' : formatINR(activeDeliveryFee, currencySymbol)}
                            </span>
                          </div>
                        )}
                      </div>
                    )}
                    {!hasBakerLocation && (
                      <p className="text-[11px] font-medium text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-1.5">
                        Delivery fee will be confirmed on WhatsApp.
                      </p>
                    )}
                    {hasBakerLocation && deliveryDistanceKm !== null && (
                      <div className="flex items-center justify-between border border-[#DFD3C3] bg-white px-3 py-2 text-xs">
                        <span className="text-[#5C4A3E]">
                          Road Distance: <strong>{deliveryDistanceKm.toFixed(1)} km</strong>
                          {deliveryEstimated ? ' (estimated)' : ''}
                        </span>
                        <span className="font-bold text-[#3D1F16] tabular-nums">
                          {calcBusy ? '…' : formatINR(activeDeliveryFee, currencySymbol)}
                        </span>
                      </div>
                    )}
                    <textarea
                      id="cart-address"
                      rows={2}
                      value={address}
                      onChange={(event) => setAddress(event.target.value)}
                      maxLength={500}
                      placeholder="Flat / House No., Building & Landmark *"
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
          <div className="p-5 border-t border-[#E2D7C8] bg-[#EFE8DE] space-y-2.5">
            {fulfillment === 'Home Delivery' && activeDeliveryFee > 0 && (
              <div className="flex items-center justify-between text-xs text-[#5C4A3E]">
                <span>
                  Delivery Fee{deliveryDistanceKm !== null ? ` (${deliveryDistanceKm.toFixed(1)} km)` : ''}
                </span>
                <span className="font-bold tabular-nums">
                  {formatINR(activeDeliveryFee, currencySymbol)}
                </span>
              </div>
            )}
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
