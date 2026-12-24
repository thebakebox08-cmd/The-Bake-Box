import { useEffect, useMemo, useState } from 'react';
import { PhotoCropModal } from './PhotoCropModal';
import { LocationPicker } from './LocationPicker';
import { calculateDeliveryFee, DEFAULT_MAP_CENTER, fetchRoadDistanceKm } from '../lib/delivery';
import {
  AlertCircle,
  Check,
  ImagePlus,
  Loader2,
  MessageCircle,
  Store,
  Truck,
  X,
} from 'lucide-react';
import type {
  CartItem,
  CustomStudioSettings,
  PricedOption,
  StoreSettings,
} from '../types/bakery';
import {
  buildCartOrderMessage,
  buildOrderPayload,
  formatCurrency,
  formatPreferredTime12h,
  minimumOrderDate,
  nextValidPreferredSlot,
  parseRequiredDateTime,
  todayIso,
  validateCheckout,
  validateRequiredDateTime,
  type SharedCustomerDetails,
} from '../bakeBoxLogic';
import { BakeryEmblem, VegIndicator, formatINR } from './Brand';
import { primePrinterAudio } from '../lib/printerSound';
import type { ReceiptOrder } from '../lib/orders';

interface CustomCakePageProps {
  customizations: CustomStudioSettings;
  settings: StoreSettings;
  customerDetails?: SharedCustomerDetails;
  onCustomerDetailsChange?: (next: SharedCustomerDetails) => void;
  onAddToCart: (item: CartItem) => void;
  onReferencePhotoChange?: (file: File | null) => void;
  onSendOrder: (order: ReturnType<typeof buildOrderPayload>) => Promise<ReceiptOrder>;
  onOrderSuccess?: (receipt: ReceiptOrder) => void;
}

const CUSTOM_CAKE_IMAGE = '/src/assets/images/cake_cherry_vanilla_1796994987226.webp';

const STEP_CARD = 'bg-[#F9F6F1] border border-[#E2D7C8] p-5 sm:p-6 space-y-4';
const EYEBROW =
  'text-[10px] font-bold uppercase tracking-[0.2em] text-[#8C6D58] sm:text-[11px]';
const STEP_HEADING = 'font-heading text-lg font-bold tracking-tight text-[#3D1F16] sm:text-xl';
const STEP_COPY = 'text-xs leading-relaxed text-[#6B5E55] sm:text-sm';
const LABEL = 'block text-xs font-bold uppercase tracking-[0.12em] text-[#5C4A3E]';
const FIELD =
  'w-full min-w-0 rounded-xl border border-[#DFD3C3] bg-white px-4 py-3 text-sm text-[#3D1F16] placeholder:text-[#9A8575] transition-colors focus:border-[#6E4A3A] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#6E4A3A]/25 disabled:cursor-not-allowed disabled:opacity-60';

const FULFILLMENT_OPTIONS = [
  { value: 'Store Pickup', label: 'Store Pickup', hint: 'Pick up from our studio', Icon: Store },
  { value: 'Home Delivery', label: 'Home Delivery', hint: 'Delivered to your door', Icon: Truck },
] as const;

function optionTileClass(active: boolean) {
  return `flex w-full min-w-0 flex-col items-start gap-1 rounded-xl border p-4 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#6E4A3A] focus-visible:ring-offset-2 focus-visible:ring-offset-[#F9F6F1] disabled:cursor-not-allowed disabled:opacity-60 ${
    active
      ? 'bg-[#EFE8DE] border-[#6E4A3A] ring-1 ring-[#6E4A3A]'
      : 'bg-white border-[#DFD3C3] hover:border-[#6E4A3A]/60 hover:bg-[#EFE8DE]/40'
  }`;
}

function optionLabel(option: PricedOption | undefined, currencySymbol: string, includedLabel: string) {
  if (!option) return includedLabel;
  return option.price > 0 ? `+${formatCurrency(option.price, currencySymbol)}` : includedLabel;
}

export function CustomCakePage({
  customizations,
  settings,
  customerDetails,
  onCustomerDetailsChange,
  onAddToCart,
  onReferencePhotoChange,
  onSendOrder,
  onOrderSuccess,
}: CustomCakePageProps) {
  const currencySymbol = settings.currencySymbol || '₹';
  const activeFlavours = useMemo(
    () => (customizations.cakeFlavours ?? []).filter((option) => option.active),
    [customizations.cakeFlavours]
  );
  const activeWeights = useMemo(
    () => (customizations.cakeWeights ?? []).filter((option) => option.active),
    [customizations.cakeWeights]
  );
  const activeToppings = useMemo(
    () => (customizations.cakeToppings ?? []).filter((option) => option.active),
    [customizations.cakeToppings]
  );
  const minDate = minimumOrderDate(customizations.minNoticeDays);

  const [selectedFlavourId, setSelectedFlavourId] = useState(activeFlavours[0]?.id || '');
  const [selectedWeightId, setSelectedWeightId] = useState(activeWeights[0]?.id || '');
  const [selectedToppingIds, setSelectedToppingIds] = useState<string[]>([]);
  const [isEggless, setIsEggless] = useState(customizations.egglessEnabled);
  const [customTopping, setCustomTopping] = useState('');
  const [occasion, setOccasion] = useState(customizations.occasions[0] ?? 'Birthday');
  const [initialSchedule] = useState(() => {
    const slot = nextValidPreferredSlot(new Date(), minDate);
    const saved = customerDetails?.requiredDate
      ? parseRequiredDateTime(customerDetails.requiredDate)
      : null;
    if (saved) {
      const time24 = saved.time24 ?? slot.time;
      const candidate = `${saved.dateIso} · ${formatPreferredTime12h(time24)}`;
      if (!validateRequiredDateTime(candidate, { minDate })) {
        return { date: saved.dateIso, time: time24 };
      }
    }
    return { date: slot.date, time: slot.time };
  });
  const [requiredDate, setRequiredDate] = useState(initialSchedule.date);
  const [preferredTime, setPreferredTime] = useState(initialSchedule.time);
  const [cakeMessage, setCakeMessage] = useState('');
  const [customerName, setCustomerName] = useState(customerDetails?.customerName || '');
  const [customerPhone, setCustomerPhone] = useState(customerDetails?.customerPhone || '');
  const [fulfillment, setFulfillment] = useState(customerDetails?.fulfillment || 'Store Pickup');
  const [deliveryLat, setDeliveryLat] = useState<number | null>(customerDetails?.deliveryLat ?? null);
  const [deliveryLng, setDeliveryLng] = useState<number | null>(customerDetails?.deliveryLng ?? null);
  const [deliveryDistanceKm, setDeliveryDistanceKm] = useState<number | null>(customerDetails?.deliveryDistanceKm ?? null);
  const [deliveryEstimated, setDeliveryEstimated] = useState(customerDetails?.deliveryEstimated ?? false);
  const [deliveryFee, setDeliveryFee] = useState(customerDetails?.deliveryFee ?? 0);
  const [calcBusy, setCalcBusy] = useState(false);
  const [locationConfirmed, setLocationConfirmed] = useState(customerDetails?.locationConfirmed ?? false);
  const [confirmedLandmark, setConfirmedLandmark] = useState(customerDetails?.confirmedLandmark || '');

  useEffect(() => {
    if (!onCustomerDetailsChange) return;
    onCustomerDetailsChange({
      customerName,
      customerPhone,
      fulfillment,
      address: confirmedLandmark,
      requiredDate,
      notes: '',
      deliveryLat,
      deliveryLng,
      deliveryDistanceKm,
      deliveryEstimated,
      deliveryFee,
      locationConfirmed,
      confirmedAddress: confirmedLandmark,
      confirmedLandmark,
    });
  }, [
    customerName,
    customerPhone,
    fulfillment,
    requiredDate,
    deliveryLat,
    deliveryLng,
    deliveryDistanceKm,
    deliveryEstimated,
    deliveryFee,
    locationConfirmed,
    confirmedLandmark,
    onCustomerDetailsChange,
  ]);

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
    void fetchRoadDistanceKm(bakerLat, bakerLng, deliveryLat, deliveryLng).then((result) => {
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
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [formError, setFormError] = useState('');

  const [uploadSessionId, setUploadSessionId] = useState(() => crypto.randomUUID());
  const [pictureFile, setPictureFile] = useState<File | null>(null);
  const [picturePreview, setPicturePreview] = useState('');
  const [uploadedPicture, setUploadedPicture] = useState<{ file: File; expiresAt: string } | null>(
    null
  );
  const [pictureError, setPictureError] = useState('');
  const [pictureStatus, setPictureStatus] = useState('');
  const [isSending, setIsSending] = useState(false);

  // ── NEW: local photo state + interactive cropper ──
  const [localPhotoPreview, setLocalPhotoPreview] = useState<string | null>(null);
  const [localHasPhoto, setLocalHasPhoto] = useState(false);
  const [cropSource, setCropSource] = useState<{ url: string; name: string } | null>(null);
  const [cropOpen, setCropOpen] = useState(false);

  useEffect(() => {
    return () => {
      if (localPhotoPreview && localPhotoPreview.startsWith('blob:')) {
        URL.revokeObjectURL(localPhotoPreview);
      }
    };
  }, [localPhotoPreview]);

  useEffect(() => {
    return () => {
      if (cropSource?.url.startsWith('blob:')) {
        URL.revokeObjectURL(cropSource.url);
      }
    };
  }, [cropSource]);

  const handlePictureChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null;
    event.target.value = '';
    setPictureError('');
    setPictureStatus('');
    setUploadedPicture(null);
    setPicturePreview('');

    if (!file) {
      setPictureFile(null);
      setLocalPhotoPreview(null);
      setLocalHasPhoto(false);
      setCropSource(null);
      setCropOpen(false);
      return;
    }
    if (!file.type.startsWith('image/')) {
      setPictureFile(null);
      setPictureError('Please choose an image file.');
      return;
    }
    if (file.size > 5_000_000) {
      setPictureFile(null);
      setPictureError('Image must be 5 MB or smaller.');
      return;
    }
    const rawUrl = URL.createObjectURL(file);
    setCropSource({ url: rawUrl, name: file.name });
    setCropOpen(true);
  };

  const handleCropApply = (croppedFile: File) => {
    const croppedUrl = URL.createObjectURL(croppedFile);
    setPictureFile(croppedFile);
    setLocalPhotoPreview(croppedUrl);
    setPicturePreview(croppedUrl);
    setLocalHasPhoto(true);
    setCropOpen(false);
    onReferencePhotoChange?.(croppedFile);
  };

  const handleRemovePicture = () => {
    setPictureFile(null);
    setLocalPhotoPreview(null);
    setPicturePreview('');
    setLocalHasPhoto(false);
    setCropSource(null);
    setCropOpen(false);
    onReferencePhotoChange?.(null);
  };

  const selectedFlavour = activeFlavours.find((option) => option.id === selectedFlavourId);
  const selectedWeight = activeWeights.find((option) => option.id === selectedWeightId);
  const selectedToppings = activeToppings.filter((option) => selectedToppingIds.includes(option.id));

  const weightPrice = selectedWeight?.price || 0;
  const flavourAddon = selectedFlavour?.price || 0;
  const toppingsTotal = selectedToppings.reduce((sum, option) => sum + (option.price || 0), 0);
  const egglessAddon =
    customizations.egglessEnabled && isEggless ? customizations.egglessPrice || 0 : 0;
  const totalPrice = weightPrice + flavourAddon + toppingsTotal + egglessAddon;
  const activeDeliveryFee = fulfillment === 'Home Delivery' ? deliveryFee : 0;
  const grandTotal = totalPrice + activeDeliveryFee;

  const requiredDateWithTime = () =>
    `${requiredDate} · ${formatPreferredTime12h(preferredTime)}`;

  const handleRequiredDateChange = (value: string) => {
    setFormError('');
    if (!value) {
      setRequiredDate('');
      return;
    }
    const now = new Date();
    const candidate = `${value} · ${formatPreferredTime12h(preferredTime)}`;
    if (validateRequiredDateTime(candidate, { now, minDate })) {
      const slot = nextValidPreferredSlot(now, minDate);
      setRequiredDate(slot.date);
      setPreferredTime(slot.time);
      return;
    }
    setRequiredDate(value);
  };

  const buildCustomItem = (): CartItem => ({
    key: `custom-cake|${selectedFlavourId}|${selectedWeightId}|${selectedToppingIds.join('.')}|${
      isEggless ? 'e' : 'r'
    }|${customTopping.trim().toLowerCase()}`,
    productId: 'custom-cake',
    name: `Custom Cake — ${selectedFlavour?.name || 'Bespoke'}`,
    image: CUSTOM_CAKE_IMAGE,
    unitPrice: totalPrice,
    quantity: 1,
    customDetails: {
      flavour: selectedFlavour?.name || '',
      weight: selectedWeight?.name || '',
      size: selectedWeight?.name || '',
      toppings: selectedToppings.map((option) => option.name),
      customTopping: customTopping.trim() || undefined,
      eggless: customizations.egglessEnabled ? isEggless : false,
      occasion,
      cakeMessage: cakeMessage.trim() || undefined,
    },
  });

  const handleAddToCart = () => {
    setFormError('');
    if (!requiredDate) {
      setFormError('Please select a required date for your custom cake.');
      return;
    }
    const dateTimeError = validateRequiredDateTime(requiredDateWithTime(), { minDate });
    if (dateTimeError) {
      setFormError(dateTimeError);
      return;
    }
    onAddToCart(buildCustomItem());
  };

  const resetForm = () => {
    const slot = nextValidPreferredSlot(new Date(), minDate);
    setSelectedFlavourId(activeFlavours[0]?.id || '');
    setSelectedWeightId(activeWeights[0]?.id || '');
    setSelectedToppingIds([]);
    setIsEggless(customizations.egglessEnabled);
    setCustomTopping('');
    setOccasion(customizations.occasions[0] ?? 'Birthday');
    setRequiredDate(slot.date);
    setPreferredTime(slot.time);
    setCakeMessage('');
    setCustomerName(customerDetails?.customerName || '');
    setCustomerPhone(customerDetails?.customerPhone || '');
    setFulfillment(customerDetails?.fulfillment || 'Store Pickup');
    setDeliveryLat(customerDetails?.deliveryLat ?? null);
    setDeliveryLng(customerDetails?.deliveryLng ?? null);
    setDeliveryDistanceKm(customerDetails?.deliveryDistanceKm ?? null);
    setDeliveryEstimated(customerDetails?.deliveryEstimated ?? false);
    setDeliveryFee(customerDetails?.deliveryFee ?? 0);
    setLocationConfirmed(customerDetails?.locationConfirmed ?? false);
    setConfirmedLandmark(customerDetails?.confirmedLandmark || '');
    setDeliveryAddress('');
    setFormError('');
    setUploadSessionId(crypto.randomUUID());
    setPictureFile(null);
    setPicturePreview('');
    setUploadedPicture(null);
    setPictureError('');
    setPictureStatus('');
    setLocalPhotoPreview(null);
    setLocalHasPhoto(false);
    setCropSource(null);
    setCropOpen(false);
    setActiveTab('base');
    onReferencePhotoChange?.(null);
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setFormError('');

    const details = {
      customerName: customerName.trim(),
      customerPhone: customerPhone.trim(),
      fulfillment,
      address:
        fulfillment === 'Home Delivery'
          ? deliveryAddress.trim()
          : `Store Pickup — ${settings.address}`,
      requiredDate: requiredDateWithTime(),
      notes: cakeMessage.trim() ? `Message on cake: "${cakeMessage.trim()}"` : '',
      delivery_lat: fulfillment === 'Home Delivery' ? deliveryLat : null,
      delivery_lng: fulfillment === 'Home Delivery' ? deliveryLng : null,
      delivery_distance_km: fulfillment === 'Home Delivery' ? deliveryDistanceKm : null,
      delivery_fee: activeDeliveryFee,
    };

    const error = validateCheckout(details, { minDate, hasItems: true });
    if (error) {
      setFormError(error);
      return;
    }
    if (fulfillment === 'Home Delivery' && !locationConfirmed) {
      setFormError('Please tap "Confirm Location" on the map before placing your delivery order.');
      return;
    }
    if (fulfillment === 'Home Delivery' && confirmedLandmark.trim().length < 3) {
      setFormError('Please enter your House No., Flat, or Landmark (at least 3 characters) and confirm your location.');
      return;
    }
    if (fulfillment === 'Home Delivery' && calcBusy) {
      setFormError('Calculating delivery fee — please wait a moment and try again.');
      return;
    }

    // Unlock audio inside the user gesture so the receipt feed can play sound.
    primePrinterAudio();

    setIsSending(true);
    try {
      let uploadedSessionId: string | undefined;
      if (pictureFile) {
        const uploadResp = await fetch('/api/cake-picture', {
          method: 'POST',
          headers: {
            'X-Upload-Session': uploadSessionId,
            'Content-Type': pictureFile.type || 'application/octet-stream',
          },
          body: pictureFile,
        });
        if (!uploadResp.ok) {
          setPictureError('Could not upload reference photo. Please try again.');
          return;
        }
        uploadedSessionId = uploadSessionId;
      }

      const order = buildOrderPayload({
        cart: [buildCustomItem()],
        details,
        type: 'Custom Cake',
        hasReferencePhoto: localHasPhoto,
        uploadSessionId: uploadedSessionId,
      });

      const receipt = await onSendOrder(order);
      resetForm();
      onOrderSuccess?.(receipt);
    } catch (error) {
      setFormError(
        error instanceof Error && error.message
          ? error.message
          : 'We could not save your custom cake order. Please try again.'
      );
    } finally {
      setIsSending(false);
    }
  };

  const [activeTab, setActiveTab] = useState<'base' | 'details' | 'summary'>('base');

  const tabs: Array<{ id: 'base' | 'details' | 'summary'; label: string }> = [
    { id: 'base', label: 'Base Cake' },
    { id: 'details', label: 'Details & Message' },
    { id: 'summary', label: 'Photo & Summary' },
  ];

  return (
    <div
      id="custom"
      className="mx-auto max-w-2xl lg:max-w-6xl px-4 pt-3 pb-28 sm:px-6 sm:pt-5 lg:pb-12 scroll-mt-24"
    >
      <h1 className="mb-4 font-heading text-2xl font-extrabold tracking-tight text-[#120D0B] sm:text-3xl lg:text-center">
        Custom Cake
      </h1>

      {/* Top 3-Tab Segmented Bar */}
      <div
        role="tablist"
        aria-label="Custom cake steps"
        className="mb-4 lg:mb-6 mx-auto max-w-2xl grid grid-cols-3 rounded-full bg-[#EFE8DE] p-1 border border-[#E2D7C8]"
      >
        {tabs.map((t) => {
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(t.id)}
              className={`rounded-full py-2 px-2 text-[11px] sm:text-xs font-bold transition-colors ${
                active
                  ? 'bg-[#3D1F16] text-white shadow-xs'
                  : 'text-[#6B5E55] hover:text-[#3D1F16]'
              }`}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      {/* Single Clean Card Container + Desktop Sticky Summary */}
      <div className="lg:grid lg:grid-cols-12 lg:gap-6 lg:items-start">
        <form
          id="custom-cake-form"
          onSubmit={handleSubmit}
          noValidate
          className="lg:col-span-8 bg-[#F9F6F1] border border-[#E2D7C8] rounded-2xl overflow-hidden"
        >
        {activeTab === 'base' && (
          <div className="divide-y divide-[#E2D7C8]">
            {/* SIZE & WEIGHT: Horizontal connected node/step tracker */}
            <div className="p-5 sm:p-6 space-y-4">
              <p className={EYEBROW}>Size &amp; Weight</p>
              <div className="relative pt-1">
                <div
                  aria-hidden="true"
                  className="absolute left-6 right-6 top-4 h-0.5 bg-[#DFD3C3]"
                />
                <div
                  className="relative grid gap-2"
                  style={{ gridTemplateColumns: `repeat(${Math.max(1, activeWeights.length)}, minmax(0, 1fr))` }}
                >
                  {activeWeights.map((option) => {
                    const selected = option.id === selectedWeight?.id;
                    return (
                      <button
                        key={option.id}
                        type="button"
                        onClick={() => setSelectedWeightId(option.id)}
                        aria-pressed={selected}
                        className="flex flex-col items-center text-center group focus:outline-none"
                      >
                        <span
                          className={`relative z-10 flex h-7 w-7 items-center justify-center rounded-full border-2 transition-colors ${
                            selected
                              ? 'border-[#3D1F16] bg-[#3D1F16] text-white'
                              : 'border-[#C9B8A6] bg-[#F9F6F1] text-transparent group-hover:border-[#6E4A3A]'
                          }`}
                        >
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        </span>
                        <span className="mt-2 text-xs font-bold text-[#3D1F16] leading-tight">
                          {option.name.includes('(') ? (
                            <>
                              <span className="block">{option.name.slice(0, option.name.indexOf('(')).trim()}</span>
                              <span className="block text-[10px] font-normal text-[#6B5E55] whitespace-nowrap">
                                {option.name.slice(option.name.indexOf('('))}
                              </span>
                            </>
                          ) : (
                            option.name
                          )}
                        </span>
                        <span className="text-[10px] font-semibold text-[#6E4A3A] tabular-nums">
                          {formatINR(option.price, currencySymbol)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* SELECT FLAVOUR: Clean vertical radio list */}
            <div className="p-5 sm:p-6 space-y-2">
              <p className={EYEBROW}>Select Flavour</p>
              <div className="divide-y divide-[#E2D7C8]">
                {activeFlavours.map((option) => {
                  const selected = option.id === selectedFlavour?.id;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      onClick={() => setSelectedFlavourId(option.id)}
                      aria-pressed={selected}
                      className="flex w-full items-center justify-between gap-3 py-3 text-left transition-colors hover:bg-[#EFE8DE]/40 focus:outline-none"
                    >
                      <span className="flex items-center gap-3 min-w-0">
                        <span
                          className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                            selected
                              ? 'border-[#3D1F16] bg-[#3D1F16] text-white'
                              : 'border-[#B8A695] bg-white'
                          }`}
                        >
                          {selected && <span className="h-1.5 w-1.5 rounded-full bg-white" />}
                        </span>
                        <span className={`text-sm truncate ${selected ? 'font-bold text-[#3D1F16]' : 'text-[#4A251B]'}`}>
                          {option.name}
                        </span>
                      </span>
                      <span className="shrink-0 text-xs font-semibold tabular-nums text-[#6B5E55]">
                        {optionLabel(option, currencySymbol, 'Included')}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

          </div>
        )}

        {activeTab === 'details' && (
          <div className="divide-y divide-[#E2D7C8]">
            {/* FINISHING TOUCHES (Toppings) */}
            <div className="p-5 sm:p-6 space-y-3">
              <p className={EYEBROW}>Finishing Touches (Toppings)</p>
              <div className="divide-y divide-[#E2D7C8]">
                {activeToppings.map((option) => {
                  const checked = selectedToppingIds.includes(option.id);
                  return (
                    <button
                      key={option.id}
                      type="button"
                      onClick={() =>
                        setSelectedToppingIds((prev) =>
                          prev.includes(option.id) ? prev.filter((id) => id !== option.id) : [...prev, option.id]
                        )
                      }
                      aria-pressed={checked}
                      className="flex w-full items-center justify-between gap-3 py-3 text-left transition-colors hover:bg-[#EFE8DE]/40 focus:outline-none"
                    >
                      <span className="flex items-center gap-3 min-w-0">
                        <span
                          className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                            checked
                              ? 'border-[#3D1F16] bg-[#3D1F16] text-white'
                              : 'border-[#B8A695] bg-white text-transparent'
                          }`}
                        >
                          <Check className="h-3 w-3" aria-hidden="true" />
                        </span>
                        <span className={`text-sm truncate ${checked ? 'font-bold text-[#3D1F16]' : 'text-[#4A251B]'}`}>
                          {option.name}
                        </span>
                      </span>
                      <span className="shrink-0 text-xs font-semibold tabular-nums text-[#6B5E55]">
                        {optionLabel(option, currencySymbol, 'Included')}
                      </span>
                    </button>
                  );
                })}
              </div>
              <input
                type="text"
                value={customTopping}
                onChange={(e) => setCustomTopping(e.target.value)}
                disabled={isSending}
                placeholder="Optional custom topping or colour request..."
                className={FIELD}
              />
            </div>

            {/* CAKE DETAILS */}
            <div className="p-5 sm:p-6 space-y-3.5">
              <p className={EYEBROW}>Cake Details</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label htmlFor="custom-occasion" className={LABEL}>Occasion</label>
                  <input
                    id="custom-occasion"
                    type="text"
                    list="custom-occasion-options"
                    value={occasion}
                    onChange={(e) => setOccasion(e.target.value)}
                    disabled={isSending}
                    className={FIELD}
                    placeholder="Birthday, Anniversary..."
                  />
                  <datalist id="custom-occasion-options">
                    {customizations.occasions.map((opt) => (
                      <option key={opt} value={opt} />
                    ))}
                  </datalist>
                </div>
                <div className="space-y-1">
                  <label htmlFor="custom-required-date" className={LABEL}>Required Date</label>
                  <input
                    id="custom-required-date"
                    type="date"
                    value={requiredDate}
                    onChange={(e) => handleRequiredDateChange(e.target.value)}
                    disabled={isSending}
                    className={FIELD}
                    min={minDate}
                  />
                </div>
              </div>
              <div className="space-y-1">
                <label htmlFor="custom-cake-message" className={LABEL}>Message on Cake</label>
                <input
                  id="custom-cake-message"
                  type="text"
                  value={cakeMessage}
                  onChange={(e) => setCakeMessage(e.target.value)}
                  disabled={isSending}
                  className={FIELD}
                  placeholder="e.g. Happy Birthday!"
                />
              </div>
            </div>
          </div>
        )}

        {activeTab === 'summary' && (
          <div className="divide-y divide-[#E2D7C8]">
            {/* REFERENCE PHOTO (Optional): Slim compact row */}
            <div className="p-5 sm:p-6 space-y-3">
              <p className={EYEBROW}>Reference Photo (Optional)</p>
              <input
                id="custom-reference-photo"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handlePictureChange}
                disabled={isSending}
                className="sr-only"
              />
              {!picturePreview ? (
                <label
                  htmlFor="custom-reference-photo"
                  className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-[#D4C3B1] bg-[#FAF5EE] p-6 text-center transition-colors hover:bg-[#F5EDE2]"
                >
                  <span className="mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-[#EFE6D8] text-[#6E4A3A]">
                    <ImagePlus className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <span className="text-sm font-bold text-[#2B1B15]">Share an inspiration photo</span>
                  <span className="mt-1 text-xs text-[#6B5E55]">
                    Add a photo or sketch of your cake design (Optional)
                  </span>
                  <span className="mt-1.5 text-[11px] font-medium text-[#8C6D58]">
                    Max 5MB • JPG, PNG, WebP
                  </span>
                </label>
              ) : (
                <div className="flex items-center justify-between gap-3 rounded-xl border border-[#DFD3C3] bg-white p-2.5">
                  <div className="flex items-center gap-3 min-w-0">
                    <img
                      src={picturePreview}
                      alt="Reference cake"
                      className="h-12 w-12 rounded-lg object-cover shrink-0 border border-[#E2D7C8]"
                    />
                    <span className="text-xs font-semibold text-[#3D1F16] whitespace-nowrap">Photo attached</span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <label
                      htmlFor="custom-reference-photo"
                      className="cursor-pointer text-xs font-bold text-[#6E4A3A] underline underline-offset-2"
                    >
                      Replace
                    </label>
                    <button
                      type="button"
                      onClick={handleRemovePicture}
                      className="p-1 text-[#8C6D58] hover:text-red-700"
                      aria-label="Remove reference photo"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              )}
              {pictureError && (
                <p role="alert" className="text-xs font-medium text-red-700">{pictureError}</p>
              )}
            </div>

            {/* DIETARY OPTION: Option 2 Modern Editorial */}
            {customizations.egglessEnabled && (
              <div className="p-5 sm:p-6 space-y-2.5">
                <p className={EYEBROW}>Dietary Option</p>
                <button
                  type="button"
                  role="switch"
                  aria-checked={isEggless}
                  aria-label="Toggle eggless cake"
                  onClick={() => setIsEggless((v) => !v)}
                  className={`flex w-full cursor-pointer select-none items-center justify-between gap-4 rounded-xl border bg-[#F4EDE2] p-5 text-left transition-all hover:border-[#D0BDAB] ${
                    isEggless ? 'border-[#3D1F16] ring-1 ring-[#3D1F16]/20' : 'border-[#DFD3C3]'
                  }`}
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <VegIndicator eggless={true} />
                      <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#6B5E55]">
                        Dietary Requirement
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center">
                      <span className="text-lg font-semibold text-[#2B1B15]">Make it Eggless</span>
                      <span className="ml-2 rounded-full bg-[#EBF5EA] px-2 py-0.5 text-xs font-medium text-[#227226]">
                        Pure Veg Available
                      </span>
                    </div>
                    <p className="text-xs text-[#6B5E55]">
                      {customizations.egglessPrice > 0
                        ? `+${formatINR(customizations.egglessPrice, currencySymbol)} added to cake base`
                        : 'Included at no extra cost'}
                    </p>
                  </div>
                  <span
                    aria-hidden="true"
                    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                      isEggless ? 'bg-[#3D1F16]' : 'bg-[#D5C7B8]'
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                        isEggless ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </span>
                </button>
              </div>
            )}

            {/* SUMMARY & REVIEW (mobile only; desktop uses sticky right card) */}
            <div className="lg:hidden p-5 sm:p-6 space-y-3">
              <p className={EYEBROW}>Summary &amp; Review</p>
              <div className="space-y-2 text-xs">
                <div className="flex justify-between gap-4">
                  <span className="text-[#6B5E55]">🎂 {selectedWeight?.name} Base</span>
                  <span className="font-semibold text-[#3D1F16] tabular-nums">
                    {formatINR(weightPrice, currencySymbol)}
                  </span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-[#6B5E55]">🍫 {selectedFlavour?.name}</span>
                  <span className="font-semibold text-[#3D1F16] tabular-nums">
                    {optionLabel(selectedFlavour, currencySymbol, 'Included')}
                  </span>
                </div>
                {selectedToppings.length > 0 && (
                  <div className="flex justify-between gap-4">
                    <span className="text-[#6B5E55]">✨ Toppings</span>
                    <span className="font-semibold text-[#3D1F16] text-right">
                      {selectedToppings.map((t) => t.name).join(', ')}
                    </span>
                  </div>
                )}
                {customTopping.trim() && (
                  <div className="flex justify-between gap-4">
                    <span className="text-[#6B5E55]">📝 Custom Request</span>
                    <span className="font-semibold text-[#3D1F16] text-right">{customTopping.trim()}</span>
                  </div>
                )}
                {customizations.egglessEnabled && (
                  <div className="flex justify-between gap-4">
                    <span className="text-[#6B5E55]">🟢 Eggless Option</span>
                    <span className="font-semibold text-[#3D1F16]">
                      {isEggless ? (egglessAddon > 0 ? `+${formatINR(egglessAddon, currencySymbol)}` : 'Included') : 'No'}
                    </span>
                  </div>
                )}
                <div className="flex justify-between gap-4 border-t border-[#E2D7C8] pt-2.5 text-sm font-bold text-[#3D1F16]">
                  <span>Total (Base Cake)</span>
                  <span className="text-base font-extrabold tabular-nums">{formatINR(totalPrice, currencySymbol)}</span>
                </div>
              </div>

              {formError && (
                <p
                  role="alert"
                  className="flex items-start gap-2 rounded-xl border border-[#E63946]/30 bg-[#E63946]/5 p-3 text-xs font-medium text-[#A63A2B]"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{formError}</span>
                </p>
              )}
            </div>
          </div>
        )}
      </form>

        {/* Desktop Sticky Order Summary */}
        <aside className="hidden lg:block lg:col-span-4 lg:sticky lg:top-24 bg-[#F9F6F1] border border-[#E2D7C8] rounded-2xl p-6 space-y-4">
          <p className={EYEBROW}>Order Summary</p>
          <div className="space-y-2.5 text-xs">
            <div className="flex justify-between gap-4">
              <span className="text-[#6B5E55]">Weight &amp; Size</span>
              <span className="font-semibold text-[#3D1F16] tabular-nums text-right">
                {selectedWeight?.name} ({formatINR(weightPrice, currencySymbol)})
              </span>
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-[#6B5E55]">Flavour</span>
              <span className="font-semibold text-[#3D1F16] tabular-nums text-right">
                {selectedFlavour?.name} ({optionLabel(selectedFlavour, currencySymbol, 'Included')})
              </span>
            </div>
            {selectedToppings.length > 0 && (
              <div className="flex justify-between gap-4">
                <span className="text-[#6B5E55]">Toppings</span>
                <span className="font-semibold text-[#3D1F16] text-right">
                  {selectedToppings.map((t) => t.name).join(', ')}
                </span>
              </div>
            )}
            {customTopping.trim() && (
              <div className="flex justify-between gap-4">
                <span className="text-[#6B5E55]">Custom Request</span>
                <span className="font-semibold text-[#3D1F16] text-right">{customTopping.trim()}</span>
              </div>
            )}
            {customizations.egglessEnabled && (
              <div className="flex justify-between gap-4">
                <span className="text-[#6B5E55]">Eggless</span>
                <span className="font-semibold text-[#3D1F16]">
                  {isEggless ? (egglessAddon > 0 ? `+${formatINR(egglessAddon, currencySymbol)}` : 'Included') : 'No'}
                </span>
              </div>
            )}
          </div>

          <div className="border-t border-[#E2D7C8] pt-4 flex items-baseline justify-between gap-4">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#8C6D58]">
                {activeTab === 'base' ? 'Base Cake' : activeTab === 'details' ? 'Details & Message' : 'Photo & Summary'}
              </p>
              <p className="text-xs text-[#6B5E55]">Estimated Total</p>
            </div>
            <p className="font-heading text-2xl font-extrabold text-[#3D1F16] tabular-nums">
              {formatINR(totalPrice, currencySymbol)}
            </p>
          </div>

          <div className="space-y-2 pt-1">
            {activeTab === 'base' ? (
              <button
                type="button"
                onClick={() => setActiveTab('details')}
                className="w-full rounded-full bg-[#3D1F16] hover:bg-[#5A2D1E] px-5 py-3.5 text-xs font-bold uppercase tracking-[0.1em] text-white transition-colors"
              >
                Next: Details &amp; Message →
              </button>
            ) : activeTab === 'details' ? (
              <button
                type="button"
                onClick={() => setActiveTab('summary')}
                className="w-full rounded-full bg-[#3D1F16] hover:bg-[#5A2D1E] px-5 py-3.5 text-xs font-bold uppercase tracking-[0.1em] text-white transition-colors"
              >
                Next: Photo &amp; Summary →
              </button>
            ) : (
              <button
                type="button"
                onClick={handleAddToCart}
                disabled={isSending}
                className="w-full rounded-full bg-[#3D1F16] hover:bg-[#5A2D1E] px-5 py-3.5 text-xs font-bold uppercase tracking-[0.1em] text-white transition-colors disabled:opacity-60"
              >
                Add to Box &amp; Checkout →
              </button>
            )}
            {activeTab !== 'base' && (
              <button
                type="button"
                onClick={() => setActiveTab(activeTab === 'summary' ? 'details' : 'base')}
                className="w-full rounded-full border border-[#DFD3C3] bg-white px-4 py-2.5 text-xs font-bold text-[#4A251B] hover:bg-[#EFE8DE] transition-colors"
              >
                ← Back
              </button>
            )}
          </div>
        </aside>
      </div>

      {/* Mobile Sticky Bottom Bar */}
      <div className="lg:hidden fixed bottom-0 inset-x-0 z-30 border-t border-[#E2D7C8] bg-[#F9F6F1]/95 backdrop-blur-sm px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-4">
          <div className="shrink-0">
            <p className="text-[10px] font-bold uppercase tracking-wider text-[#8C6D58] whitespace-nowrap">
              {activeTab === 'base' ? 'Step 1 of 3' : activeTab === 'details' ? 'Step 2 of 3' : 'Step 3 of 3'}
            </p>
            <p className="font-heading text-lg font-extrabold text-[#3D1F16] tabular-nums whitespace-nowrap">
              {formatINR(totalPrice, currencySymbol)}
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {activeTab !== 'base' && (
              <button
                type="button"
                onClick={() => setActiveTab(activeTab === 'summary' ? 'details' : 'base')}
                className="rounded-full border border-[#DFD3C3] bg-white px-3 py-2.5 text-xs font-bold text-[#4A251B] hover:bg-[#EFE8DE] transition-colors whitespace-nowrap"
              >
                ← Back
              </button>
            )}
            {activeTab === 'base' ? (
              <button
                type="button"
                onClick={() => setActiveTab('details')}
                className="rounded-full bg-[#3D1F16] hover:bg-[#5A2D1E] px-4 py-2.5 text-[11px] font-bold uppercase tracking-[0.08em] text-white transition-colors whitespace-nowrap"
              >
                Next: Details &amp; Message →
              </button>
            ) : activeTab === 'details' ? (
              <button
                type="button"
                onClick={() => setActiveTab('summary')}
                className="rounded-full bg-[#3D1F16] hover:bg-[#5A2D1E] px-4 py-2.5 text-[11px] font-bold uppercase tracking-[0.08em] text-white transition-colors whitespace-nowrap"
              >
                Next: Photo &amp; Summary →
              </button>
            ) : (
              <button
                type="button"
                onClick={handleAddToCart}
                disabled={isSending}
                className="rounded-full bg-[#3D1F16] hover:bg-[#5A2D1E] px-4 py-2.5 text-[11px] font-bold uppercase tracking-[0.08em] text-white transition-colors disabled:opacity-60 whitespace-nowrap"
              >
                Add to Box →
              </button>
            )}
          </div>
        </div>
      </div>

      {cropOpen && cropSource && (
        <PhotoCropModal
          imageUrl={cropSource.url}
          fileName={cropSource.name}
          onCancel={() => setCropOpen(false)}
          onApply={handleCropApply}
        />
      )}
    </div>
  );
}

