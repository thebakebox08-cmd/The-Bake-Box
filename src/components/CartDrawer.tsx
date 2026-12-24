import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Clock, MessageCircle, Minus, Plus, ShoppingBag, Store, Trash2, Truck, X } from 'lucide-react';
import type { CartItem, CheckoutDetails, StoreSettings } from '../types/bakery';
import { cartTotal, formatPreferredTime12h, nextValidPreferredSlot, todayIso, validateCheckout, validateRequiredDateTime, type SavedAddress, type SharedCustomerDetails } from '../bakeBoxLogic';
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
  onBrowseMenu?: () => void;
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
  onBrowseMenu,
}: CartDrawerProps) {
  const currencySymbol = settings.currencySymbol || '₹';
  const [customerName, setCustomerName] = useState(customerDetails?.customerName || '');
  const [customerPhone, setCustomerPhone] = useState(customerDetails?.customerPhone || '');
  const [fulfillment, setFulfillment] = useState(customerDetails?.fulfillment || 'Store Pickup');
  const [address, setAddress] = useState(customerDetails?.address || '');
  const [initialSlot] = useState(() => nextValidPreferredSlot());
  const [requiredDate, setRequiredDate] = useState(customerDetails?.requiredDate || initialSlot.date);
  const [preferredTime, setPreferredTime] = useState(initialSlot.time);
  const [timePickerOpen, setTimePickerOpen] = useState(false);
  const [tpHour, setTpHour] = useState(5);
  const [tpMin, setTpMin] = useState('30');
  const [tpPeriod, setTpPeriod] = useState<'AM' | 'PM'>('PM');
  const hourWheelRef = useRef<HTMLDivElement | null>(null);
  const minWheelRef = useRef<HTMLDivElement | null>(null);
  const periodWheelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!timePickerOpen) return;
    const mins = ['00', '15', '30', '45'];
    const [rawHour, rawMin] = (preferredTime || '17:30').split(':');
    const h24 = Number(rawHour) || 17;
    const minNum = Number(rawMin) || 0;
    const period: 'AM' | 'PM' = h24 >= 12 ? 'PM' : 'AM';
    const hour12 = h24 % 12 === 0 ? 12 : h24 % 12;
    const minLabel = mins.reduce((best, candidate) =>
      Math.abs(Number(candidate) - minNum) < Math.abs(Number(best) - minNum) ? candidate : best
    );
    const hourIndex = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].indexOf(hour12);
    const minIndex = mins.indexOf(minLabel);
    const periodIndex = period === 'AM' ? 0 : 1;
    setTpHour(hour12);
    setTpMin(minLabel);
    setTpPeriod(period);
    if (hourWheelRef.current && hourIndex >= 0) hourWheelRef.current.scrollTop = hourIndex * 40;
    if (minWheelRef.current && minIndex >= 0) minWheelRef.current.scrollTop = minIndex * 40;
    if (periodWheelRef.current) periodWheelRef.current.scrollTop = periodIndex * 40;
  }, [timePickerOpen, preferredTime]);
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
  const [savedAddresses, setSavedAddresses] = useState<SavedAddress[]>(customerDetails?.savedAddresses || []);
  const [selectedAddressId, setSelectedAddressId] = useState(customerDetails?.selectedAddressId || '');
  const [addingNewAddress, setAddingNewAddress] = useState(false);
  const [newAddressLabel, setNewAddressLabel] = useState('Home');
  const [orderingForSomeoneElse, setOrderingForSomeoneElse] = useState(false);
  const [recipientName, setRecipientName] = useState('');
  const [recipientPhone, setRecipientPhone] = useState('');
  const [detailsModalOpen, setDetailsModalOpen] = useState(false);
  const [pendingCheckout, setPendingCheckout] = useState(false);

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
    const slot = nextValidPreferredSlot();
    const today = todayIso();
    if (customerDetails.requiredDate && customerDetails.requiredDate > today) {
      setRequiredDate(customerDetails.requiredDate);
    } else if (customerDetails.requiredDate === today && slot.date === today) {
      setRequiredDate(customerDetails.requiredDate);
    } else {
      setRequiredDate(slot.date);
    }
    setPreferredTime(slot.time);
    setTimePickerOpen(false);
    setDetailsModalOpen(false);
    setPendingCheckout(false);
  }, [open]);

  const handleRequiredDateChange = (value: string) => {
    setError('');
    setRequiredDate(value);
    if (!value) return;
    const today = todayIso();
    if (value < today) {
      const slot = nextValidPreferredSlot();
      setRequiredDate(slot.date);
      setPreferredTime(slot.time);
      return;
    }
    if (value === today) {
      const chosen = preferredTime ? formatPreferredTime12h(preferredTime) : '';
      const problem =
        !chosen ||
        validateRequiredDateTime(`${value} · ${chosen}`, { now: new Date(), minDate: today }) !== null;
      if (problem) {
        const slot = nextValidPreferredSlot();
        setRequiredDate(slot.date);
        setPreferredTime(slot.time);
      }
    }
  };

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
      savedAddresses,
      selectedAddressId,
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
    savedAddresses,
    selectedAddressId,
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

  const buildCheckoutDetails = (): CheckoutDetails => {
    const recipientNote =
      orderingForSomeoneElse && (recipientName.trim() || recipientPhone.trim())
        ? `Recipient: ${recipientName.trim() || 'Guest'}${recipientPhone.trim() ? ` (${recipientPhone.trim()})` : ''}`
        : '';
    const combinedNotes = [notes.trim(), recipientNote].filter(Boolean).join(' · ');
    const formattedTime = preferredTime ? formatPreferredTime12h(preferredTime) : '';
    const dateWithTime = formattedTime ? `${requiredDate} · ${formattedTime}` : requiredDate;
    return {
      customerName: customerName.trim(),
      customerPhone: customerPhone.trim(),
      fulfillment,
      address:
        fulfillment === 'Home Delivery'
          ? address.trim()
          : `Store Pickup — ${settings.address}`,
      requiredDate: dateWithTime,
      notes: combinedNotes,
      delivery_lat: fulfillment === 'Home Delivery' ? deliveryLat : null,
      delivery_lng: fulfillment === 'Home Delivery' ? deliveryLng : null,
      delivery_distance_km: fulfillment === 'Home Delivery' ? deliveryDistanceKm : null,
      delivery_fee: activeDeliveryFee,
    };
  };

  const validateDetailsForm = (details: CheckoutDetails): boolean => {
    const message = validateCheckout(details, { hasItems: cart.length > 0 });
    if (message) {
      setError(message);
      return false;
    }
    if (orderingForSomeoneElse && recipientPhone.trim() && recipientPhone.replace(/\D/g, '').length < 10) {
      setError('Please enter a valid 10-digit recipient phone number.');
      return false;
    }
    if (fulfillment === 'Home Delivery' && !locationConfirmed) {
      setError('Please tap "Confirm Location" on the map before placing your delivery order.');
      return false;
    }
    if (fulfillment === 'Home Delivery' && confirmedLandmark.trim().length < 3) {
      setError('Please enter your House No., Flat, or Landmark (at least 3 characters) and confirm your location.');
      return false;
    }
    if (fulfillment === 'Home Delivery' && calcBusy) {
      setError('Calculating delivery fee — please wait a moment and try again.');
      return false;
    }
    return true;
  };

  const handleCheckout = (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    if (!hasValidSavedDetails) {
      setPendingCheckout(true);
      setDetailsModalOpen(true);
      return;
    }
    const details = buildCheckoutDetails();
    if (!validateDetailsForm(details)) return;
    onSubmit(details);
    setNotes('');
  };

  const handleSaveDetailsModal = (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    const details = buildCheckoutDetails();
    if (!validateDetailsForm(details)) return;
    setDetailsModalOpen(false);
    if (pendingCheckout) {
      setPendingCheckout(false);
      onSubmit(details);
      setNotes('');
    }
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
                onClick={() => {
                  onClose();
                  onBrowseMenu?.();
                }}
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
                {hasValidSavedDetails && (
                  <div className="flex items-center justify-between gap-2 text-xs text-[#5C4A3E] bg-[#FBF8F4] border border-[#E5DACB] rounded-xl px-3 py-2">
                    <span className="truncate">
                      <strong className="text-[#3D1F16]">{customerName}</strong> · {fulfillment}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setPendingCheckout(false);
                        setError('');
                        setDetailsModalOpen(true);
                      }}
                      className="shrink-0 font-bold text-[#6E4A3A] underline underline-offset-2 hover:text-[#4A251B]"
                    >
                      Change
                    </button>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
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
                      onChange={(event) => handleRequiredDateChange(event.target.value)}
                      className="w-full px-3.5 py-2 rounded-xl bg-white border border-[#DFD3C3] text-sm focus:outline-none focus:border-[#6E4A3A]"
                    />
                  </div>
                  <div className="relative">
                    <label
                      htmlFor="cart-time-trigger"
                      className="block text-[11px] font-bold uppercase tracking-wider text-[#6B5E55] mb-1"
                    >
                      {fulfillment === 'Home Delivery' ? 'Preferred Delivery Time' : 'Preferred Pickup Time'}
                    </label>
                    <div className="w-full border border-[#D4C3B1] rounded-full p-3 flex items-center justify-between cursor-pointer bg-white">
                      <button
                        id="cart-time-trigger"
                        type="button"
                        onClick={() => setTimePickerOpen((v) => !v)}
                        className="flex flex-1 items-center gap-2 text-left min-w-0"
                      >
                        <Clock className="w-4 h-4 text-[#6E4A3A] shrink-0" aria-hidden="true" />
                        <span className={preferredTime ? 'text-sm font-bold text-[#2B1B15] truncate' : 'text-sm text-[#9A8575] truncate'}>
                          {preferredTime ? formatPreferredTime12h(preferredTime) : 'Select time'}
                        </span>
                      </button>
                      {preferredTime && (
                        <button
                          type="button"
                          onClick={() => {
                            setPreferredTime('');
                            setTimePickerOpen(false);
                          }}
                          aria-label="Clear preferred time"
                          className="ml-1.5 p-0.5 rounded-full text-[#8C6D58] hover:text-[#2B1B15]"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                    {timePickerOpen && (
                      <div className="border border-[#DFD3C3] rounded-2xl p-4 w-full bg-white shadow-sm mt-1">
                        <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#8C6D58] text-center mb-2">
                          Set Preferred Time
                        </p>
                        <div className="relative grid grid-cols-3 gap-1 isolate">
                          <div
                            aria-hidden="true"
                            className="bg-[#F4EDE2] border-y border-[#D0BDAB] h-10 w-full absolute left-0 top-[40px] pointer-events-none -z-10 rounded-lg"
                          />
                          <div
                            ref={hourWheelRef}
                            onScroll={(e) => {
                              const idx = Math.min(11, Math.max(0, Math.round(e.currentTarget.scrollTop / 40)));
                              const nextH = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12][idx];
                              if (nextH !== tpHour) setTpHour(nextH);
                            }}
                            className="h-[120px] overflow-y-auto scrollbar-none text-center flex flex-col items-center py-10 snap-y snap-mandatory"
                          >
                            {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((h, i) => (
                              <button
                                key={h}
                                type="button"
                                onClick={() => {
                                  setTpHour(h);
                                  hourWheelRef.current?.scrollTo({ top: i * 40, behavior: 'smooth' });
                                }}
                                className={`h-10 shrink-0 snap-center px-3 flex items-center justify-center transition-all ${
                                  tpHour === h ? 'text-[#2B1B15] font-semibold text-lg' : 'text-[#8C6D58]/70 text-sm'
                                }`}
                              >
                                {h}
                              </button>
                            ))}
                          </div>
                          <div
                            ref={minWheelRef}
                            onScroll={(e) => {
                              const mins = ['00', '15', '30', '45'];
                              const idx = Math.min(3, Math.max(0, Math.round(e.currentTarget.scrollTop / 40)));
                              if (mins[idx] !== tpMin) setTpMin(mins[idx]);
                            }}
                            className="h-[120px] overflow-y-auto scrollbar-none text-center flex flex-col items-center py-10 snap-y snap-mandatory"
                          >
                            {['00', '15', '30', '45'].map((m, i) => (
                              <button
                                key={m}
                                type="button"
                                onClick={() => {
                                  setTpMin(m);
                                  minWheelRef.current?.scrollTo({ top: i * 40, behavior: 'smooth' });
                                }}
                                className={`h-10 shrink-0 snap-center px-3 flex items-center justify-center transition-all ${
                                  tpMin === m ? 'text-[#2B1B15] font-semibold text-lg' : 'text-[#8C6D58]/70 text-sm'
                                }`}
                              >
                                {m}
                              </button>
                            ))}
                          </div>
                          <div
                            ref={periodWheelRef}
                            onScroll={(e) => {
                              const idx = Math.min(1, Math.max(0, Math.round(e.currentTarget.scrollTop / 40)));
                              const nextP = idx === 0 ? 'AM' : 'PM';
                              if (nextP !== tpPeriod) setTpPeriod(nextP);
                            }}
                            className="h-[120px] overflow-y-auto scrollbar-none text-center flex flex-col items-center py-10 snap-y snap-mandatory"
                          >
                            {(['AM', 'PM'] as const).map((p, i) => (
                              <button
                                key={p}
                                type="button"
                                onClick={() => {
                                  setTpPeriod(p);
                                  periodWheelRef.current?.scrollTo({ top: i * 40, behavior: 'smooth' });
                                }}
                                className={`h-10 shrink-0 snap-center px-3 flex items-center justify-center transition-all ${
                                  tpPeriod === p ? 'text-[#2B1B15] font-semibold text-lg' : 'text-[#8C6D58]/70 text-sm'
                                }`}
                              >
                                {p}
                              </button>
                            ))}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            const h24 = tpPeriod === 'PM' ? (tpHour === 12 ? 12 : tpHour + 12) : (tpHour === 12 ? 0 : tpHour);
                            const nextTime = `${String(h24).padStart(2, '0')}:${tpMin}`;
                            const nextDateValue =
                              requiredDate === todayIso() &&
                              validateRequiredDateTime(`${requiredDate} · ${formatPreferredTime12h(nextTime)}`, {
                                now: new Date(),
                                minDate: todayIso(),
                              }) !== null
                                ? nextValidPreferredSlot()
                                : null;
                            if (nextDateValue) {
                              setRequiredDate(nextDateValue.date);
                              setPreferredTime(nextDateValue.time);
                            } else {
                              setPreferredTime(nextTime);
                            }
                            setTimePickerOpen(false);
                          }}
                          className="bg-[#2B1B15] text-white font-medium py-3 rounded-xl w-full text-center hover:bg-[#3B231A] transition-colors mt-3 text-xs"
                        >
                          Set Time
                        </button>
                      </div>
                    )}
                  </div>
                </div>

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
            <p className="text-center text-xs text-[#6B5E55]">
              Free self-pickup · Delivery fee calculated by distance at checkout
            </p>
            <button
              type="submit"
              form="cart-checkout-form"
              className="w-full min-h-12 py-3.5 px-5 rounded-full bg-[#6E4A3A] hover:bg-[#4A251B] text-[#F9F6F1] text-xs font-bold uppercase tracking-[0.12em] flex items-center justify-center gap-2 transition-colors shadow-sm"
            >
              <MessageCircle className="w-4 h-4" aria-hidden="true" />
              <span>Send Order on WhatsApp</span>
            </button>
            <p className="text-[11px] text-[#6B5E55] text-center leading-relaxed">
              Your order is sent to our kitchen on WhatsApp for confirmation.
            </p>
          </div>
        )}
        {detailsModalOpen &&
          typeof document !== 'undefined' &&
          createPortal(
            <div className="fixed inset-0 z-[70] bg-black/55 backdrop-blur-sm flex items-stretch sm:items-center justify-center p-0 sm:p-4">
              <div className="w-full h-[100dvh] sm:h-auto sm:max-h-[90vh] sm:max-w-lg bg-[#F9F6F1] rounded-none sm:rounded-2xl shadow-2xl border-0 sm:border sm:border-[#E2D7C8] flex flex-col overflow-hidden">
                <div className="shrink-0 flex items-center justify-between px-5 py-4 border-b border-[#E2D7C8] bg-[#EFE8DE]">
                  <h3 className="font-heading text-base font-bold text-[#3D1F16]">
                    {pendingCheckout ? 'Enter Your Details to Order' : 'Edit Contact & Delivery Details'}
                  </h3>
                  <button
                    type="button"
                    onClick={() => {
                      setDetailsModalOpen(false);
                      setPendingCheckout(false);
                    }}
                    className="p-1.5 rounded-full hover:bg-[#E5DACB]/60 text-[#4A251B]"
                    aria-label="Close details"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <form id="cart-details-modal-form" onSubmit={handleSaveDetailsModal} className="flex-1 overflow-y-auto p-5 space-y-3.5">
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
                  <input
                    type="text"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    maxLength={120}
                    autoComplete="name"
                    placeholder="Your Full Name *"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#DFD3C3] text-sm focus:outline-none focus:border-[#6E4A3A]"
                  />
                  <input
                    type="tel"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    maxLength={30}
                    autoComplete="tel"
                    placeholder="10-digit mobile number (e.g. 9876543210) *"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#DFD3C3] text-sm focus:outline-none focus:border-[#6E4A3A]"
                  />
                  {fulfillment === 'Home Delivery' && (
                    <div className="space-y-2.5">
                      {savedAddresses.length > 0 && !addingNewAddress && (
                        <div className="space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="text-[11px] font-bold uppercase tracking-wider text-[#6B5E55]">
                              Saved Addresses ({savedAddresses.length}/5)
                            </span>
                            <button
                              type="button"
                              disabled={savedAddresses.length >= 5}
                              onClick={() => {
                                setAddingNewAddress(true);
                                setLocationConfirmed(false);
                              }}
                              className="text-xs font-bold text-[#6E4A3A] underline underline-offset-2 disabled:opacity-40 disabled:no-underline"
                              title={savedAddresses.length >= 5 ? 'Delete an address to add a new one' : 'Add a new address'}
                            >
                              + Add New Address
                            </button>
                          </div>
                          {savedAddresses.length >= 5 && (
                            <p className="text-[11px] text-[#8C6D58]">Maximum 5 addresses saved. Delete one to add another.</p>
                          )}
                          <div className="space-y-1.5">
                            {savedAddresses.map((addr) => {
                              const selected = selectedAddressId === addr.id && locationConfirmed;
                              return (
                                <div
                                  key={addr.id}
                                  className={`flex items-start justify-between gap-2 rounded-xl border p-3 text-xs transition-colors ${
                                    selected ? 'border-[#6E4A3A] bg-white' : 'border-[#DFD3C3] bg-[#FBF8F4]'
                                  }`}
                                >
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setSelectedAddressId(addr.id);
                                      setDeliveryLat(addr.lat);
                                      setDeliveryLng(addr.lng);
                                      setDeliveryDistanceKm(addr.distanceKm);
                                      setDeliveryFee(addr.deliveryFee);
                                      setConfirmedAddress(addr.address);
                                      setConfirmedLandmark(addr.landmark);
                                      setAddress(addr.address);
                                      setLocationConfirmed(true);
                                      setError('');
                                    }}
                                    className="min-w-0 flex-1 text-left space-y-0.5"
                                  >
                                    <div className="flex items-center gap-1.5 font-bold text-[#3D1F16]">
                                      <span>{addr.label || 'Saved'}</span>
                                      {selected && <span className="text-[10px] text-emerald-700">✓ Selected</span>}
                                    </div>
                                    <p className="font-medium text-[#4A251B] truncate">{addr.landmark}</p>
                                    <p className="text-[#6B5E55] truncate">{addr.address}</p>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const next = savedAddresses.filter((a) => a.id !== addr.id);
                                      setSavedAddresses(next);
                                      if (selectedAddressId === addr.id) {
                                        setSelectedAddressId('');
                                        setLocationConfirmed(false);
                                      }
                                    }}
                                    className="p-1 text-[#8C6D58] hover:text-red-700"
                                    aria-label={`Delete ${addr.label || 'saved'} address`}
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {(addingNewAddress || savedAddresses.length === 0 || !locationConfirmed) && (
                        <div className="space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5">
                              {['Home', 'Work', 'Other'].map((lbl) => (
                                <button
                                  type="button"
                                  key={lbl}
                                  onClick={() => setNewAddressLabel(lbl)}
                                  className={`px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                                    newAddressLabel === lbl
                                      ? 'bg-[#6E4A3A] text-white border-[#6E4A3A]'
                                      : 'bg-white text-[#5C4A3E] border-[#DFD3C3]'
                                  }`}
                                >
                                  {lbl}
                                </button>
                              ))}
                            </div>
                            {addingNewAddress && savedAddresses.length > 0 && (
                              <button
                                type="button"
                                onClick={() => setAddingNewAddress(false)}
                                className="text-xs font-bold text-[#6B5E55] underline"
                              >
                                Cancel
                              </button>
                            )}
                          </div>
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
                            heightClass="h-64"
                            onChange={(loc) => {
                              setDeliveryLat(loc.lat);
                              setDeliveryLng(loc.lng);
                              if (loc.address && !address.trim()) setAddress(loc.address);
                            }}
                            onConfirm={(loc) => {
                              setDeliveryLat(loc.lat);
                              setDeliveryLng(loc.lng);
                              setConfirmedAddress(loc.address);
                              setConfirmedLandmark(loc.landmark ?? '');
                              if (loc.address) setAddress(loc.address);
                              setLocationConfirmed(true);
                              setAddingNewAddress(false);
                              const newEntry: SavedAddress = {
                                id: `addr_${Date.now()}`,
                                label: newAddressLabel,
                                address: loc.address,
                                landmark: loc.landmark ?? '',
                                lat: loc.lat,
                                lng: loc.lng,
                                distanceKm: deliveryDistanceKm,
                                deliveryFee: activeDeliveryFee,
                              };
                              setSavedAddresses((prev) => [newEntry, ...prev].slice(0, 5));
                              setSelectedAddressId(newEntry.id);
                              setError('');
                            }}
                          />
                        </div>
                      )}
                    </div>
                  )}

                  <div className="pt-1 space-y-2 border-t border-[#E5DACB]">
                    <label className="flex items-center gap-2 text-xs font-semibold text-[#3D1F16] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={orderingForSomeoneElse}
                        onChange={(e) => setOrderingForSomeoneElse(e.target.checked)}
                        className="rounded border-[#DFD3C3] text-[#6E4A3A] focus:ring-[#6E4A3A]"
                      />
                      <span>Ordering for someone else?</span>
                    </label>
                    {orderingForSomeoneElse && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <input
                          type="text"
                          value={recipientName}
                          onChange={(e) => setRecipientName(e.target.value)}
                          maxLength={80}
                          placeholder="Recipient Name (optional)"
                          className="w-full px-3 py-2 rounded-xl bg-white border border-[#DFD3C3] text-xs focus:outline-none focus:border-[#6E4A3A]"
                        />
                        <input
                          type="tel"
                          value={recipientPhone}
                          onChange={(e) => setRecipientPhone(e.target.value)}
                          maxLength={20}
                          placeholder="10-digit Recipient Phone"
                          className="w-full px-3 py-2 rounded-xl bg-white border border-[#DFD3C3] text-xs focus:outline-none focus:border-[#6E4A3A]"
                        />
                      </div>
                    )}
                  </div>
                  {error && (
                    <p role="alert" className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                      {error}
                    </p>
                  )}
                </form>
                <div className="shrink-0 p-4 border-t border-[#E2D7C8] bg-[#EFE8DE] pb-[calc(1rem+env(safe-area-inset-bottom))]">
                  <button
                    type="submit"
                    form="cart-details-modal-form"
                    className="w-full py-3.5 px-5 rounded-full bg-[#6E4A3A] hover:bg-[#4A251B] text-[#F9F6F1] text-xs font-bold uppercase tracking-[0.12em] transition-colors"
                  >
                    {pendingCheckout ? 'Save & Send Order' : 'Save Details'}
                  </button>
                </div>
              </div>
            </div>,
            document.body
          )}
      </div>
    </div>
  );
}
