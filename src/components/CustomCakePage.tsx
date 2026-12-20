import { useEffect, useMemo, useState } from 'react';
import { PhotoCropModal } from './PhotoCropModal';
import { LocationPicker } from './LocationPicker';
import { calculateDeliveryFee, DEFAULT_MAP_CENTER, fetchRoadDistanceKm } from '../lib/delivery';
import {
  AlertCircle,
  Check,
  ExternalLink,
  ImagePlus,
  Loader2,
  MessageCircle,
  RotateCcw,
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
  minimumOrderDate,
  todayIso,
  validateCheckout,
} from '../bakeBoxLogic';
import { BakeryEmblem, VegIndicator, formatINR } from './Brand';
import { primePrinterAudio } from '../lib/printerSound';

interface CustomCakePageProps {
  customizations: CustomStudioSettings;
  settings: StoreSettings;
  onAddToCart: (item: CartItem) => void;
  onSendOrder: (order: ReturnType<typeof buildOrderPayload>) => void | Promise<void>;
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
  onAddToCart,
  onSendOrder,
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

  const [selectedFlavourId, setSelectedFlavourId] = useState(activeFlavours[0]?.id || '');
  const [selectedWeightId, setSelectedWeightId] = useState(activeWeights[0]?.id || '');
  const [selectedToppingIds, setSelectedToppingIds] = useState<string[]>([]);
  const [isEggless, setIsEggless] = useState(customizations.egglessEnabled);
  const [customTopping, setCustomTopping] = useState('');
  const [occasion, setOccasion] = useState(customizations.occasions[0] ?? 'Birthday');
  const [requiredDate, setRequiredDate] = useState(() => minimumOrderDate(1));
  const [cakeMessage, setCakeMessage] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [fulfillment, setFulfillment] = useState('Store Pickup');
  const [deliveryLat, setDeliveryLat] = useState<number | null>(null);
  const [deliveryLng, setDeliveryLng] = useState<number | null>(null);
  const [deliveryDistanceKm, setDeliveryDistanceKm] = useState<number | null>(null);
  const [deliveryEstimated, setDeliveryEstimated] = useState(false);
  const [deliveryFee, setDeliveryFee] = useState(0);
  const [calcBusy, setCalcBusy] = useState(false);
  const [locationConfirmed, setLocationConfirmed] = useState(false);
  const [confirmedLandmark, setConfirmedLandmark] = useState('');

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
  const [handoff, setHandoff] = useState<{
    whatsappUrl?: string;
    orderRef: string | null;
  } | null>(null);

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
    setLocalHasPhoto(true);
    setCropOpen(false);
  };

  const handleRemovePicture = () => {
    setPictureFile(null);
    setLocalPhotoPreview(null);
    setLocalHasPhoto(false);
    setCropSource(null);
    setCropOpen(false);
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

  const minDate = minimumOrderDate(customizations.minNoticeDays);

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
    onAddToCart(buildCustomItem());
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
      requiredDate,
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

      await onSendOrder(order);
    } finally {
      setIsSending(false);
    }
  };

  const handleStartNewOrder = () => {
    setHandoff(null);
    setFormError('');
    setPictureError('');
    setPictureStatus('');
    setDeliveryLat(null);
    setDeliveryLng(null);
    setDeliveryDistanceKm(null);
    setDeliveryFee(0);
    setLocationConfirmed(false);
    setConfirmedLandmark('');
    
    setPicturePreview('');
    setPictureFile(null);
    setLocalPhotoPreview(null);
    setLocalHasPhoto(false);
    setUploadedPicture(null);
    setUploadSessionId(crypto.randomUUID());
    setSelectedFlavourId(activeFlavours[0]?.id || '');
    setSelectedWeightId(activeWeights[0]?.id || '');
    setSelectedToppingIds([]);
    setIsEggless(customizations.egglessEnabled);
    setCustomTopping('');
    setOccasion(customizations.occasions[0] ?? 'Birthday');
    setRequiredDate(minimumOrderDate(1));
    setCakeMessage('');
    setCustomerName('');
    setCustomerPhone('');
  };

  return (
    <div
      id="custom"
      className="mx-auto max-w-6xl px-4 pt-3 pb-8 sm:px-6 sm:pt-5 sm:pb-10 scroll-mt-24"
    >
      <h1 className="mb-4 font-heading text-2xl font-extrabold tracking-tight text-[#120D0B] sm:text-3xl">
        Custom Cake
      </h1>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <form
          id="custom-cake-form"
          onSubmit={handleSubmit}
          className="lg:col-span-8 min-w-0 space-y-6"
          noValidate
        >
          {/* Step 1: Weight & Size */}
          <section className={STEP_CARD} aria-labelledby="custom-step-weight">
            <div className="space-y-1">
              <p className={EYEBROW}>Step 01 · Size</p>
              <h3 id="custom-step-weight" className={STEP_HEADING}>Weight &amp; Size</h3>
              <p className={STEP_COPY}>Pick the portion that fits your celebration.</p>
            </div>

            <div
              className="grid grid-cols-2 gap-3"
              role="group"
              aria-labelledby="custom-step-weight"
            >
              {activeWeights.map((option) => {
                const active = selectedWeightId === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setSelectedWeightId(option.id)}
                    disabled={isSending}
                    className={optionTileClass(active)}
                  >
                    <span className="break-words text-sm font-bold leading-snug text-[#3D1F16]">
                      {option.name}
                    </span>
                    <span className="text-xs font-semibold tabular-nums text-[#6E4A3A]">
                      {formatINR(option.price, currencySymbol)}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Step 2: Flavour */}
          <section className={STEP_CARD} aria-labelledby="custom-step-flavour">
            <div className="space-y-1">
              <p className={EYEBROW}>Step 02 · Flavour</p>
              <h3 id="custom-step-flavour" className={STEP_HEADING}>Choose Your Flavour</h3>
              <p className={STEP_COPY}>Select the sponge and filling for your cake.</p>
            </div>

            <div
              className="grid grid-cols-2 gap-3"
              role="group"
              aria-labelledby="custom-step-flavour"
            >
              {activeFlavours.map((option) => {
                const active = selectedFlavourId === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setSelectedFlavourId(option.id)}
                    disabled={isSending}
                    className={optionTileClass(active)}
                  >
                    <span className="break-words text-sm font-bold leading-snug text-[#3D1F16]">
                      {option.name}
                    </span>
                    <span className="text-xs font-semibold tabular-nums text-[#6E4A3A]">
                      {optionLabel(option, currencySymbol, 'Included')}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Step 3: Toppings */}
          <section className={STEP_CARD} aria-labelledby="custom-step-toppings">
            <div className="space-y-1">
              <p className={EYEBROW}>Step 03 · Toppings</p>
              <h3 id="custom-step-toppings" className={STEP_HEADING}>Add Finishing Touches</h3>
              <p className={STEP_COPY}>Choose as many extras as you like, or leave it classic.</p>
            </div>

            <div
              className="grid grid-cols-2 gap-3"
              role="group"
              aria-labelledby="custom-step-toppings"
            >
              {activeToppings.map((option) => {
                const active = selectedToppingIds.includes(option.id);
                return (
                  <button
                    key={option.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      const newIds = active
                        ? selectedToppingIds.filter((id) => id !== option.id)
                        : [...selectedToppingIds, option.id];
                      setSelectedToppingIds(newIds);
                    }}
                    disabled={isSending}
                    className={`flex w-full min-w-0 items-start gap-2.5 rounded-xl border p-3.5 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#6E4A3A] focus-visible:ring-offset-2 focus-visible:ring-offset-[#F9F6F1] disabled:cursor-not-allowed disabled:opacity-60 sm:p-4 ${
                      active
                        ? 'bg-[#EFE8DE] border-[#6E4A3A] ring-1 ring-[#6E4A3A]'
                        : 'bg-white border-[#DFD3C3] hover:border-[#6E4A3A]/60 hover:bg-[#EFE8DE]/40'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors ${
                        active
                          ? 'border-[#6E4A3A] bg-[#6E4A3A] text-[#F9F6F1]'
                          : 'border-[#CDBBA8] bg-white text-transparent'
                      }`}
                    >
                      <Check className="h-3.5 w-3.5" strokeWidth={3} />
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col gap-1 sm:flex-row sm:items-start sm:justify-between sm:gap-3">
                      <span className="break-words text-sm font-semibold leading-snug text-[#3D1F16]">
                        {option.name}
                      </span>
                      <span className="shrink-0 self-end whitespace-nowrap text-xs font-semibold tabular-nums text-[#6E4A3A] sm:self-auto">
                        {optionLabel(option, currencySymbol, 'Included')}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="space-y-1.5">
              <label htmlFor="custom-topping" className={LABEL}>
                Custom topping request{' '}
                <span className="font-medium normal-case tracking-normal text-[#8C6D58]">(optional)</span>
              </label>
              <input
                id="custom-topping"
                type="text"
                value={customTopping}
                onChange={(e) => setCustomTopping(e.target.value)}
                disabled={isSending}
                className={FIELD}
                placeholder="e.g. Fresh strawberries, sugar flowers"
              />
            </div>
          </section>

          {/* Step 4: Eggless, Occasion, Date & Message */}
          <section className={STEP_CARD} aria-labelledby="custom-step-details">
            <div className="space-y-1">
              <p className={EYEBROW}>Step 04 · Details</p>
              <h3 id="custom-step-details" className={STEP_HEADING}>Eggless &amp; Occasion</h3>
              <p className={STEP_COPY}>Tell us how to make the cake uniquely yours.</p>
            </div>

            <div className="flex items-center justify-between gap-4 rounded-xl border border-[#DFD3C3] bg-[#EFE8DE]/70 p-4">
              <div className="flex min-w-0 items-start gap-2.5">
                <span className="mt-0.5">
                  <VegIndicator eggless={isEggless} />
                </span>
                <div className="min-w-0">
                  <p className="font-heading text-sm font-bold text-[#3D1F16]">
                    {isEggless ? 'Eggless cake' : 'Contains egg'}
                  </p>
                  <p className="mt-0.5 text-xs leading-relaxed text-[#6B5E55]">
                    {!customizations.egglessEnabled
                      ? 'Eggless option is unavailable right now.'
                      : isEggless
                        ? customizations.egglessPrice
                          ? `+${formatINR(customizations.egglessPrice, currencySymbol)} for an eggless bake.`
                          : '100% eggless, at no extra charge.'
                        : 'Switch on to make this cake 100% eggless.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={isEggless}
                aria-label="Eggless cake"
                onClick={() => setIsEggless((value) => !value)}
                disabled={!customizations.egglessEnabled || isSending}
                className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#6E4A3A] focus-visible:ring-offset-2 focus-visible:ring-offset-[#EFE8DE] disabled:cursor-not-allowed disabled:opacity-60 ${
                  isEggless ? 'bg-[#2E7D32]' : 'bg-[#D8CBB9]'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`inline-block h-5 w-5 rounded-full bg-[#F9F6F1] shadow-sm transition-transform ${
                    isEggless ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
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

              <div className="space-y-1.5">
                <label htmlFor="custom-required-date" className={LABEL}>Required Date</label>
                <input
                  id="custom-required-date"
                  type="date"
                  value={requiredDate}
                  onChange={(e) => setRequiredDate(e.target.value)}
                  disabled={isSending}
                  className={FIELD}
                  min={minDate}
                />
              </div>
            </div>

            <div className="space-y-1.5">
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
          </section>

          {/* Step 5: Contact & Fulfillment */}
          <section className={STEP_CARD} aria-labelledby="custom-step-fulfillment">
            <div className="space-y-1">
              <p className={EYEBROW}>Step 05 · Fulfillment</p>
              <h3 id="custom-step-fulfillment" className={STEP_HEADING}>Contact &amp; Fulfillment</h3>
              <p className={STEP_COPY}>Tell us who the cake is for and how you would like to receive it.</p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label htmlFor="custom-customer-name" className={LABEL}>Full Name</label>
                <input
                  id="custom-customer-name"
                  type="text"
                  autoComplete="name"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  disabled={isSending}
                  className={FIELD}
                  placeholder="e.g. Rajesh Patel"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="custom-customer-phone" className={LABEL}>Phone / WhatsApp</label>
                <input
                  id="custom-customer-phone"
                  type="tel"
                  autoComplete="tel"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  disabled={isSending}
                  className={FIELD}
                  placeholder="10-digit mobile number (e.g. 9876543210)"
                />
              </div>
            </div>

            <div className="space-y-2">
              <p className={LABEL}>Fulfillment Method</p>
              <div
                className="grid grid-cols-2 gap-3"
                role="group"
                aria-label="Fulfillment method"
              >
                {FULFILLMENT_OPTIONS.map(({ value, label, hint, Icon }) => {
                  const active = fulfillment === value;
                  return (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setFulfillment(value)}
                      disabled={isSending}
                      className={`flex w-full min-w-0 items-start gap-2.5 rounded-xl border p-3.5 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#6E4A3A] focus-visible:ring-offset-2 focus-visible:ring-offset-[#F9F6F1] disabled:cursor-not-allowed disabled:opacity-60 sm:gap-3 sm:p-4 ${
                        active
                          ? 'bg-[#EFE8DE] border-[#6E4A3A] ring-1 ring-[#6E4A3A]'
                          : 'bg-white border-[#DFD3C3] hover:border-[#6E4A3A]/60 hover:bg-[#EFE8DE]/40'
                      }`}
                    >
                      <Icon
                        className={`mt-0.5 h-5 w-5 shrink-0 ${
                          active ? 'text-[#6E4A3A]' : 'text-[#8C6D58]'
                        }`}
                        aria-hidden="true"
                      />
                      <span className="min-w-0">
                        <span className="block text-sm font-bold leading-snug text-[#3D1F16]">
                          {label}
                        </span>
                        <span className="mt-0.5 block text-[11px] leading-relaxed text-[#6B5E55]">
                          {hint}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {fulfillment === 'Home Delivery' && (
              <div className="space-y-3">
                {!locationConfirmed ? (
                  <LocationPicker
                    showSearch={true}
                    initialLat={deliveryLat}
                    initialLng={deliveryLng}
                    fallbackLat={bakerLat}
                    fallbackLng={bakerLng}
                    distanceKm={deliveryDistanceKm}
                    deliveryFee={activeDeliveryFee}
                    calculating={calcBusy}
                    estimated={deliveryEstimated}
                    showConfirmButton={true}
                    heightClass="h-80 sm:h-96"
                    onChange={(loc) => {
                      setDeliveryLat(loc.lat);
                      setDeliveryLng(loc.lng);
                      if (loc.address && !deliveryAddress.trim()) {
                        setDeliveryAddress(loc.address);
                      }
                    }}
                    onConfirm={(loc) => {
                      setDeliveryLat(loc.lat);
                      setDeliveryLng(loc.lng);
                      setConfirmedLandmark(loc.landmark ?? '');
                      if (loc.address) setDeliveryAddress(loc.address);
                      setLocationConfirmed(true);
                      setFormError('');
                    }}
                  />
                ) : (
                  <div className="rounded-xl border border-[#DFD3C3] bg-white p-3 space-y-2">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-bold text-[#442116]">
                          Pinned Delivery Location
                        </p>
                        {deliveryAddress && (
                          <p className="mt-0.5 line-clamp-2 text-[11px] text-[#6B5E55]">
                            {deliveryAddress}
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => setLocationConfirmed(false)}
                        className="shrink-0 rounded-lg border border-[#442116] px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-[#442116] hover:bg-[#EFE8DE]"
                      >
                        Change
                      </button>
                    </div>
                  </div>
                )}
                <div className="space-y-1.5">
                  <label htmlFor="custom-delivery-address" className={LABEL}>Delivery Address</label>
                  <textarea
                    id="custom-delivery-address"
                    rows={2}
                    value={deliveryAddress}
                    onChange={(e) => setDeliveryAddress(e.target.value)}
                    disabled={isSending}
                    className={`${FIELD} resize-y`}
                    placeholder="House / Flat, Street, Landmark, City, Pin Code"
                  />
                </div>
              </div>
            )}
          </section>

          {/* Step 6: Reference Cake Picture (Local Only) */}
          <section className={STEP_CARD} aria-labelledby="custom-step-photo">
            <div className="space-y-1">
              <p className={EYEBROW}>Step 06 · Reference</p>
              <h3 id="custom-step-photo" className={STEP_HEADING}>Reference Photo</h3>
              <p className={STEP_COPY}>Optional — share a cake photo so we can match the design.</p>
            </div>

            <div className="rounded-xl border border-[#DFD3C3] bg-white p-4">
              <div className="flex flex-col sm:flex-row gap-4">
                <div className="flex h-40 w-full shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[#DFD3C3] bg-[#F9F6F1] sm:h-36 sm:w-36">
                  {localPhotoPreview ? (
                    <img
                      src={localPhotoPreview}
                      alt="Selected cake reference preview"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <ImagePlus className="h-8 w-8 text-[#B9A58F]" aria-hidden="true" />
                  )}
                </div>

                <div className="min-w-0 flex-1 space-y-3">
                  <div className="space-y-1.5">
                    <label htmlFor="custom-cake-picture" className={LABEL}>
                      Choose Picture
                    </label>
                    <input
                      id="custom-cake-picture"
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/*"
                      onChange={handlePictureChange}
                      disabled={isSending}
                      className="block w-full min-w-0 max-w-full cursor-pointer text-xs text-[#6B5E55] file:mr-3 file:cursor-pointer file:rounded-full file:border-0 file:bg-[#6E4A3A] file:px-4 file:py-2.5 file:text-xs file:font-bold file:uppercase file:tracking-wider file:text-[#F9F6F1] hover:file:bg-[#4A251B] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#6E4A3A] disabled:cursor-not-allowed disabled:opacity-60"
                    />
                    <p className="text-[11px] leading-relaxed text-[#8C6D58]">
                      One picture at a time, up to 5 MB. Choosing a new picture replaces this one.
                    </p>
                  </div>

                  {pictureError && (
                    <p
                      role="alert"
                      className="flex items-start gap-2 rounded-xl border border-[#E63946]/30 bg-[#E63946]/5 p-3 text-xs font-medium leading-relaxed text-[#A63A2B]"
                    >
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>{pictureError}</span>
                    </p>
                  )}

                  {localPhotoPreview && localHasPhoto && (
                    <div className="space-y-2.5 rounded-xl border border-[#DFD3C3] bg-[#F9F6F1] p-3">
                      <p className="text-xs leading-relaxed text-[#6B5E55]">
                        Preview ready — attach this photo once WhatsApp opens (kept locally on your device, not uploaded)
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {cropSource && (
                          <button
                            type="button"
                            onClick={() => setCropOpen(true)}
                            disabled={isSending}
                            className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-[#DFD3C3] bg-white px-3.5 py-1.5 text-xs font-bold text-[#4A251B] transition-colors hover:border-[#6E4A3A] disabled:cursor-not-allowed disabled:opacity-60"
                          >
                            <span>Re-crop</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={handleRemovePicture}
                          disabled={isSending}
                          className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-[#6E4A3A] px-3.5 py-1.5 text-xs font-bold text-[#4A251B] transition-colors hover:bg-[#EFE8DE] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#6E4A3A] focus-visible:ring-offset-2 focus-visible:ring-offset-[#F9F6F1] disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          <X className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Remove picture</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </section>
        </form>

        {/* Sticky Live Summary & Handoff */}
        <aside className="lg:col-span-4 min-w-0 lg:sticky lg:top-24 lg:self-start">
          {handoff ? (
            <div
              role="status"
              aria-live="polite"
              className="border-2 border-[#6E4A3A] bg-[#F9F6F1] p-6 space-y-4"
            >
              <p className="font-heading text-base font-bold text-[#3D1F16]">
                Order saved. One last step in WhatsApp.
              </p>
              <p className="text-sm leading-relaxed text-[#5C4A3E]">
                Open WhatsApp, tap the attach button, and choose your reference cake photo
                before sending the order message.
              </p>
              {handoff.orderRef && (
                <p className="text-[11px] text-[#8C6D58]">
                  Order reference: <strong>{handoff.orderRef}</strong>
                </p>
              )}
              <a
                href={handoff.whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-[#25D366] px-5 py-3.5 text-xs font-bold uppercase tracking-[0.1em] text-[#3D1F16] shadow-sm transition-colors hover:bg-[#1FB858] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#6E4A3A] focus-visible:ring-offset-2 focus-visible:ring-offset-[#F9F6F1]"
              >
                <ExternalLink className="h-4 w-4" aria-hidden="true" />
                <span>Open WhatsApp &amp; attach photo</span>
              </a>
              <button
                type="button"
                onClick={handleStartNewOrder}
                className="flex min-h-11 w-full items-center justify-center gap-2 rounded-full border border-[#6E4A3A] px-5 py-3 text-xs font-bold uppercase tracking-[0.1em] text-[#4A251B] transition-colors hover:bg-[#EFE8DE] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#6E4A3A] focus-visible:ring-offset-2 focus-visible:ring-offset-[#F9F6F1]"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                <span>Start a new order</span>
              </button>
            </div>
          ) : (
            <div className="space-y-4 rounded-none border border-[#E2D7C8] bg-[#F9F6F1] p-6">
              <div className="space-y-1">
                <p className={EYEBROW}>Almost there</p>
                <h3 className="font-heading text-xl font-bold text-[#3D1F16]">Live Order Summary</h3>
              </div>

              <div className="space-y-3 text-sm">
                <div className="flex items-start justify-between gap-4">
                  <span className="shrink-0 text-[#6B5E55]">Weight &amp; Size</span>
                  <span className="min-w-0 text-right font-semibold tabular-nums text-[#3D1F16]">
                    {selectedWeight
                      ? `${selectedWeight.name} · ${formatINR(weightPrice, currencySymbol)}`
                      : 'Not selected'}
                  </span>
                </div>

                <div className="flex items-start justify-between gap-4">
                  <span className="shrink-0 text-[#6B5E55]">Flavour</span>
                  <span className="min-w-0 text-right">
                    <span className="block break-words font-semibold text-[#3D1F16]">
                      {selectedFlavour?.name || 'Not selected'}
                    </span>
                    <span className="mt-0.5 block text-[11px] font-medium tabular-nums text-[#8C6D58]">
                      {flavourAddon > 0 ? `+${formatINR(flavourAddon, currencySymbol)}` : 'Included'}
                    </span>
                  </span>
                </div>

                <div>
                  <div className="flex items-start justify-between gap-4">
                    <span className="shrink-0 text-[#6B5E55]">Toppings</span>
                    <span className="min-w-0 text-right font-semibold tabular-nums text-[#3D1F16]">
                      {selectedToppings.length > 0
                        ? toppingsTotal > 0
                          ? formatINR(toppingsTotal, currencySymbol)
                          : 'Included'
                        : 'None'}
                    </span>
                  </div>
                  {selectedToppings.length > 0 && (
                    <ul className="mt-2 space-y-1.5 border-l border-[#E2D7C8] pl-3">
                      {selectedToppings.map((option) => (
                        <li key={option.id} className="flex items-start justify-between gap-3 text-xs">
                          <span className="min-w-0 break-words text-[#6B5E55]">{option.name}</span>
                          <span className="shrink-0 whitespace-nowrap font-medium tabular-nums text-[#6E4A3A]">
                            {optionLabel(option, currencySymbol, 'Included')}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                {customTopping.trim() && (
                  <div className="flex items-start justify-between gap-4">
                    <span className="shrink-0 text-[#6B5E55]">Custom request</span>
                    <span className="min-w-0 break-words text-right font-medium text-[#3D1F16]">
                      {customTopping.trim()}
                    </span>
                  </div>
                )}

                <div className="flex items-start justify-between gap-4">
                  <span className="shrink-0 text-[#6B5E55]">Eggless</span>
                  <span className="min-w-0 text-right font-semibold tabular-nums text-[#3D1F16]">
                    {!customizations.egglessEnabled
                      ? 'Unavailable'
                      : isEggless
                        ? egglessAddon > 0
                          ? `+${formatINR(egglessAddon, currencySymbol)}`
                          : 'Included'
                        : 'Not selected'}
                  </span>
                </div>
              </div>

              {fulfillment === 'Home Delivery' && activeDeliveryFee > 0 && (
                <div className="space-y-1 border-t border-[#E2D7C8] pt-3 text-xs text-[#6B5E55]">
                  <div className="flex items-baseline justify-between gap-4">
                    <span>Subtotal</span>
                    <span className="tabular-nums font-medium text-[#3D1F16]">
                      {formatINR(totalPrice, currencySymbol)}
                    </span>
                  </div>
                  <div className="flex items-baseline justify-between gap-4">
                    <span>
                      Delivery Fee
                      {typeof deliveryDistanceKm === 'number' ? ` (${deliveryDistanceKm.toFixed(1)} km)` : ''}
                    </span>
                    <span className="tabular-nums font-medium text-[#3D1F16]">
                      {calcBusy ? '…' : formatINR(activeDeliveryFee, currencySymbol)}
                    </span>
                  </div>
                </div>
              )}

              <div className="flex items-baseline justify-between gap-4 border-t border-[#E2D7C8] pt-4">
                <span className="font-heading text-sm font-bold uppercase tracking-[0.08em] text-[#3D1F16]">
                  Estimated Total
                </span>
                <span className="font-heading text-2xl font-extrabold tabular-nums text-[#3D1F16]">
                  {formatINR(grandTotal, currencySymbol)}
                </span>
              </div>

              {formError && (
                <p
                  role="alert"
                  className="flex items-start gap-2 rounded-xl border border-[#E63946]/30 bg-[#E63946]/5 p-3 text-xs font-medium leading-relaxed text-[#A63A2B]"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{formError}</span>
                </p>
              )}

              <button
                type="button"
                onClick={handleAddToCart}
                disabled={isSending}
                className="flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-[#6E4A3A] px-5 py-3.5 text-xs font-bold uppercase tracking-[0.1em] text-[#F9F6F1] shadow-sm transition-colors hover:bg-[#4A251B] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#6E4A3A] focus-visible:ring-offset-2 focus-visible:ring-offset-[#F9F6F1] disabled:cursor-not-allowed disabled:opacity-60"
              >
                <span>Add Custom Cake to Box &amp; Checkout</span>
              </button>

              <p className="text-center text-[11px] leading-relaxed text-[#8C6D58]">
                Delivery, landmark pin &amp; final bill are confirmed in your box · Earliest date:{' '}
                <span className="font-semibold tabular-nums">{minDate || todayIso()}</span>
              </p>
            </div>
          )}
        </aside>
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
