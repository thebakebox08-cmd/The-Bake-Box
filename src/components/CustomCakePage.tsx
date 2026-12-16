import { useEffect, useMemo, useState } from 'react';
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
import {
  removeCakeReferencePicture,
  sendCakePictureOrder,
  uploadCakeReferencePicture,
  validateCakePictureFile,
} from '../lib/cakePicture';
import { BakeryEmblem, VegIndicator, formatINR } from './Brand';

interface CustomCakePageProps {
  customizations: CustomStudioSettings;
  settings: StoreSettings;
  onAddToCart: (item: CartItem) => void;
  onSendOrder: (order: ReturnType<typeof buildOrderPayload>) => void;
}

const CUSTOM_CAKE_IMAGE = '/src/assets/images/cake_cherry_vanilla_1796994987226.webp';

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
    whatsappUrl: string;
    orderRef: string | null;
  } | null>(null);

  useEffect(() => {
    return () => {
      if (picturePreview) URL.revokeObjectURL(picturePreview);
    };
  }, [picturePreview]);

  const handlePictureChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    if (handoff) return;
    const file = event.target.files?.[0] ?? null;
    event.target.value = '';
    setPictureError('');
    setPictureStatus('');
    setUploadedPicture(null);
    setPictureFile(null);
    setPicturePreview('');

    if (!file) return;
    const validation = validateCakePictureFile(file);
    if (!validation.ok) {
      setPictureError(validation.error || 'Please choose a valid image.');
      return;
    }
    setPictureFile(file);
    setPicturePreview(URL.createObjectURL(file));
  };

  const handleRemovePicture = () => {
    if (handoff) return;
    if (pictureFile || uploadedPicture) {
      void removeCakeReferencePicture(uploadSessionId).catch(() => {});
    }
    setPictureFile(null);
    setPicturePreview('');
    setUploadedPicture(null);
    setPictureError('');
    setPictureStatus('');
  };

  useEffect(() => {
    if (!activeFlavours.some((option) => option.id === selectedFlavourId) && activeFlavours[0]) {
      setSelectedFlavourId(activeFlavours[0].id);
    }
    if (!activeWeights.some((option) => option.id === selectedWeightId) && activeWeights[0]) {
      setSelectedWeightId(activeWeights[0].id);
    }
  }, [activeFlavours, activeWeights, selectedFlavourId, selectedWeightId]);

  const toggleTopping = (id: string) => {
    setSelectedToppingIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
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
    if (isSending || handoff) return;
    setFormError('');
    setPictureStatus('');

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
    };

    const error = validateCheckout(details, { minDate, hasItems: true });
    if (error) {
      setFormError(error);
      return;
    }

    const order = buildOrderPayload({
      cart: [buildCustomItem()],
      details,
      type: 'Custom Cake',
    });

    if (!pictureFile) {
      onSendOrder(order);
      return;
    }

    setIsSending(true);
    try {
      let uploaded =
        uploadedPicture && uploadedPicture.file === pictureFile ? uploadedPicture : null;
      if (!uploaded) {
        const result = await uploadCakeReferencePicture(pictureFile, uploadSessionId);
        uploaded = { file: pictureFile, expiresAt: result.expiresAt };
        setUploadedPicture(uploaded);
      }

      const caption = buildCartOrderMessage(order, {
        bakeryName: settings.bakeryName,
        currencySymbol: settings.currencySymbol,
      });
      const result = await sendCakePictureOrder({
        sessionId: uploadSessionId,
        caption,
        order,
      });

      setPictureStatus('');
      setHandoff(result);
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : 'Could not prepare WhatsApp. Please try again.'
      );
    } finally {
      setIsSending(false);
    }
  };

  const handleStartNewOrder = () => {
    setHandoff(null);
    setFormError('');
    setPictureError('');
    setPictureStatus('');
    setPictureFile(null);
    setPicturePreview('');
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
    setFulfillment('Store Pickup');
    setDeliveryAddress('');
  };

  return (
    <section id="custom" className="max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-12 scroll-mt-20">
      <div className="text-center max-w-2xl mx-auto mb-10">
        <BakeryEmblem />
        <h2 className="font-heading text-3xl sm:text-4xl font-extrabold text-[#3D1F16] tracking-tight mb-2">
          Custom Cake Ordering
        </h2>
        <p className="text-sm text-[#6B5E55]">
          Personalize your celebration cake with our baker-crafted flavours, sizes, and toppings.
          Prices update automatically as you customize.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* LEFT COLUMN: CONFIGURATION STEPS */}
        <form onSubmit={handleSubmit} className="lg:col-span-8 space-y-6">
          {/* Step 1: Weight / Size */}
          <div className="bg-[#F9F6F1] border border-[#E2D7C8] p-6">
            <h3 className="font-heading text-base font-bold text-[#3D1F16] mb-1">
              1. Choose Cake Weight &amp; Size
            </h3>
            <p className="text-xs text-[#6B5E55] mb-4">Base price depends on the selected size.</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {activeWeights.map((option) => {
                const active = selectedWeightId === option.id;
                return (
                  <button
                    type="button"
                    key={option.id}
                    onClick={() => setSelectedWeightId(option.id)}
                    aria-pressed={active}
                    className={`p-3 rounded-xl border text-left flex items-center justify-between gap-2 transition-all ${
                      active
                        ? 'bg-[#EFE8DE] border-[#6E4A3A] ring-1 ring-[#6E4A3A]'
                        : 'bg-white/60 border-[#E2D7C8] hover:border-[#9E806D]'
                    }`}
                  >
                    <span className="text-sm font-semibold text-[#3D1F16]">{option.name}</span>
                    <span className="text-sm font-bold text-[#6E4A3A] tabular-nums shrink-0">
                      {formatINR(option.price, currencySymbol)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Step 2: Flavour */}
          <div className="bg-[#F9F6F1] border border-[#E2D7C8] p-6">
            <h3 className="font-heading text-base font-bold text-[#3D1F16] mb-1">
              2. Select Cake Flavour
            </h3>
            <p className="text-xs text-[#6B5E55] mb-4">
              Choose from our signature sponge and filling combinations.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {activeFlavours.map((option) => {
                const active = selectedFlavourId === option.id;
                return (
                  <button
                    type="button"
                    key={option.id}
                    onClick={() => setSelectedFlavourId(option.id)}
                    aria-pressed={active}
                    className={`p-3.5 rounded-xl border text-left flex items-center justify-between gap-2 transition-all ${
                      active
                        ? 'bg-[#EFE8DE] border-[#6E4A3A] ring-1 ring-[#6E4A3A]'
                        : 'bg-white/60 border-[#E2D7C8] hover:border-[#9E806D]'
                    }`}
                  >
                    <span className="text-sm font-semibold text-[#3D1F16]">{option.name}</span>
                    <span className="text-xs font-bold text-[#6E4A3A] tabular-nums shrink-0">
                      {optionLabel(option, currencySymbol, 'Included')}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Step 3: Toppings */}
          <div className="bg-[#F9F6F1] border border-[#E2D7C8] p-6">
            <h3 className="font-heading text-base font-bold text-[#3D1F16] mb-1">
              3. Toppings, Cream &amp; Finish (Optional)
            </h3>
            <p className="text-xs text-[#6B5E55] mb-4">
              Select as many artisanal garnishes as you like.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {activeToppings.map((option) => {
                const active = selectedToppingIds.includes(option.id);
                return (
                  <button
                    type="button"
                    key={option.id}
                    onClick={() => toggleTopping(option.id)}
                    aria-pressed={active}
                    className={`p-3.5 rounded-xl border text-left flex items-center justify-between gap-2 transition-all ${
                      active
                        ? 'bg-[#EFE8DE] border-[#6E4A3A] ring-1 ring-[#6E4A3A]'
                        : 'bg-white/60 border-[#E2D7C8] hover:border-[#9E806D]'
                    }`}
                  >
                    <span className="flex items-center gap-2 text-sm font-medium text-[#3D1F16]">
                      <span
                        className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 ${
                          active
                            ? 'bg-[#6E4A3A] border-[#6E4A3A] text-white'
                            : 'border-[#C9B9A6] bg-white'
                        }`}
                      >
                        {active && <Check className="w-3 h-3" aria-hidden="true" />}
                      </span>
                      <span>{option.name}</span>
                    </span>
                    <span className="text-xs font-bold text-[#6E4A3A] tabular-nums shrink-0">
                      +{formatINR(option.price, currencySymbol)}
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="mt-4">
              <label
                htmlFor="custom-topping"
                className="block text-xs font-bold uppercase tracking-wider text-[#5C4A3E] mb-1.5"
              >
                Custom Topping (Optional)
              </label>
              <input
                id="custom-topping"
                type="text"
                value={customTopping}
                onChange={(event) => setCustomTopping(event.target.value)}
                maxLength={120}
                placeholder="Describe any custom topping, cream or finish"
                className="w-full px-4 py-2.5 rounded-xl bg-white border border-[#DFD3C3] text-sm text-[#3D1F16] focus:outline-none focus:border-[#6E4A3A]"
              />
            </div>
          </div>

          {/* Step 4: Eggless, Occasion & Date */}
          <div className="bg-[#F9F6F1] border border-[#E2D7C8] p-6 space-y-5">
            <h3 className="font-heading text-base font-bold text-[#3D1F16]">
              4. Dietary Preference, Occasion &amp; Date
            </h3>

            {customizations.egglessEnabled && (
              <div className="flex items-center justify-between p-4 rounded-xl bg-[#EFE8DE]/70 border border-[#DFD3C3] gap-3">
                <div className="flex items-center gap-3">
                  <VegIndicator eggless />
                  <div>
                    <p className="text-sm font-bold text-[#3D1F16]">100% Eggless Preparation</p>
                    <p className="text-xs text-[#6B5E55]">
                      {customizations.egglessPrice > 0
                        ? `Additional ${formatINR(customizations.egglessPrice, currencySymbol)}`
                        : 'Complimentary preparation'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsEggless((prev) => !prev)}
                  className={`w-12 h-6 rounded-full p-0.5 transition-colors shrink-0 ${
                    isEggless ? 'bg-[#2E7D32]' : 'bg-[#C9B9A6]'
                  }`}
                  role="switch"
                  aria-checked={isEggless}
                  aria-label="Toggle eggless preparation"
                >
                  <span
                    className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${
                      isEggless ? 'translate-x-6' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="custom-occasion"
                  className="block text-xs font-bold uppercase tracking-wider text-[#5C4A3E] mb-1.5"
                >
                  Occasion
                </label>
                <select
                  id="custom-occasion"
                  value={occasion}
                  onChange={(event) => setOccasion(event.target.value)}
                  className="w-full px-4 py-2.5 rounded-xl bg-white border border-[#DFD3C3] text-sm text-[#3D1F16] focus:outline-none focus:border-[#6E4A3A]"
                >
                  {(customizations.occasions.length > 0
                    ? customizations.occasions
                    : ['Birthday']
                  ).map((value) => (
                    <option key={value} value={value}>
                      {value}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="custom-date"
                  className="block text-xs font-bold uppercase tracking-wider text-[#5C4A3E] mb-1.5"
                >
                  Required Date *
                </label>
                <input
                  id="custom-date"
                  type="date"
                  value={requiredDate}
                  min={minDate}
                  onChange={(event) => setRequiredDate(event.target.value)}
                  className="w-full px-4 py-2.5 rounded-xl bg-white border border-[#DFD3C3] text-sm text-[#3D1F16] focus:outline-none focus:border-[#6E4A3A]"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="custom-message"
                className="block text-xs font-bold uppercase tracking-wider text-[#5C4A3E] mb-1.5"
              >
                Message on Cake (Optional)
              </label>
              <input
                id="custom-message"
                type="text"
                value={cakeMessage}
                onChange={(event) => setCakeMessage(event.target.value)}
                maxLength={60}
                placeholder='e.g. "Happy Birthday Aarav!"'
                className="w-full px-4 py-2.5 rounded-xl bg-white border border-[#DFD3C3] text-sm text-[#3D1F16] focus:outline-none focus:border-[#6E4A3A]"
              />
            </div>
          </div>

          {/* Step 5: Reference Cake Picture */}
          <div className="bg-[#F9F6F1] border border-[#E2D7C8] p-6">
            <h3 className="font-heading text-base font-bold text-[#3D1F16] mb-1">
              5. Reference Cake Picture (Optional)
            </h3>
            <p className="text-xs text-[#6B5E55] mb-4 leading-relaxed">
              Upload one picture of the cake design you want. It stays private, is not saved with
              your order, and is removed automatically within 24 hours. You will attach it in
              WhatsApp before sending your order.
            </p>

            <div className="flex flex-col sm:flex-row gap-4">
              <div className="w-full sm:w-36 h-36 rounded-xl border border-[#DFD3C3] bg-white overflow-hidden flex items-center justify-center shrink-0">
                {picturePreview ? (
                  <img
                    src={picturePreview}
                    alt="Selected cake reference preview"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <ImagePlus className="w-8 h-8 text-[#B9A58F]" aria-hidden="true" />
                )}
              </div>

              <div className="flex-1 min-w-0 space-y-3">
                <div>
                  <label
                    htmlFor="custom-cake-picture"
                    className="block text-xs font-bold uppercase tracking-wider text-[#5C4A3E] mb-1.5"
                  >
                    Choose Picture
                  </label>
                  <input
                    id="custom-cake-picture"
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/*"
                    onChange={handlePictureChange}
                    disabled={isSending || Boolean(handoff)}
                    className="block w-full text-xs text-[#6B5E55] file:mr-3 file:py-2.5 file:px-4 file:rounded-full file:border-0 file:bg-[#6E4A3A] file:text-[#F9F6F1] file:text-xs file:font-bold file:uppercase file:tracking-wider hover:file:bg-[#4A251B] file:cursor-pointer cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#6E4A3A]"
                  />
                  <p className="text-[11px] text-[#8C6D58] mt-1.5">
                    One picture at a time, up to 5 MB. Choosing a new picture replaces this one.
                  </p>
                </div>

                {pictureFile && !handoff && (
                  <button
                    type="button"
                    onClick={handleRemovePicture}
                    disabled={isSending}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#6E4A3A] hover:text-[#3D1F16] disabled:opacity-60"
                  >
                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Remove picture</span>
                  </button>
                )}

                {pictureError && (
                  <div
                    role="alert"
                    className="flex items-center gap-2 text-xs font-medium text-red-800 bg-red-50 border border-red-200 rounded-xl px-4 py-3"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>{pictureError}</span>
                  </div>
                )}

                {pictureStatus && (
                  <div
                    role="status"
                    className="text-xs font-medium text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-3 leading-relaxed"
                  >
                    {pictureStatus}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Step 6: Customer Details */}
          <div className="bg-[#F9F6F1] border border-[#E2D7C8] p-6 space-y-4">
            <h3 className="font-heading text-base font-bold text-[#3D1F16]">
              6. Your Contact &amp; Fulfillment Details
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="custom-name"
                  className="block text-xs font-bold uppercase tracking-wider text-[#5C4A3E] mb-1.5"
                >
                  Your Name *
                </label>
                <input
                  id="custom-name"
                  type="text"
                  value={customerName}
                  onChange={(event) => setCustomerName(event.target.value)}
                  maxLength={120}
                  placeholder="Full Name"
                  className="w-full px-4 py-2.5 rounded-xl bg-white border border-[#DFD3C3] text-sm text-[#3D1F16] focus:outline-none focus:border-[#6E4A3A]"
                />
              </div>
              <div>
                <label
                  htmlFor="custom-phone"
                  className="block text-xs font-bold uppercase tracking-wider text-[#5C4A3E] mb-1.5"
                >
                  Phone / WhatsApp Number *
                </label>
                <input
                  id="custom-phone"
                  type="tel"
                  value={customerPhone}
                  onChange={(event) => setCustomerPhone(event.target.value)}
                  maxLength={30}
                  placeholder="+91 98765 43210"
                  className="w-full px-4 py-2.5 rounded-xl bg-white border border-[#DFD3C3] text-sm text-[#3D1F16] focus:outline-none focus:border-[#6E4A3A]"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-1">
              {['Store Pickup', 'Home Delivery'].map((mode) => (
                <button
                  type="button"
                  key={mode}
                  onClick={() => setFulfillment(mode)}
                  aria-pressed={fulfillment === mode}
                  className={`py-2.5 px-4 rounded-xl border text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 transition-colors ${
                    fulfillment === mode
                      ? 'bg-[#6E4A3A] text-[#F9F6F1] border-[#6E4A3A]'
                      : 'bg-white text-[#4A251B] border-[#DFD3C3]'
                  }`}
                >
                  {mode === 'Store Pickup' ? (
                    <Store className="w-4 h-4" aria-hidden="true" />
                  ) : (
                    <Truck className="w-4 h-4" aria-hidden="true" />
                  )}
                  <span>{mode}</span>
                </button>
              ))}
            </div>

            {fulfillment === 'Home Delivery' && (
              <div>
                <label
                  htmlFor="custom-address"
                  className="block text-xs font-bold uppercase tracking-wider text-[#5C4A3E] mb-1.5"
                >
                  Home Delivery Address *
                </label>
                <textarea
                  id="custom-address"
                  rows={2}
                  value={deliveryAddress}
                  onChange={(event) => setDeliveryAddress(event.target.value)}
                  maxLength={500}
                  placeholder="House/Flat No., Street, Landmark..."
                  className="w-full px-4 py-2.5 rounded-xl bg-white border border-[#DFD3C3] text-sm text-[#3D1F16] focus:outline-none focus:border-[#6E4A3A]"
                />
              </div>
            )}

            {formError && (
              <div
                role="alert"
                className="flex items-center gap-2 text-xs font-medium text-red-800 bg-red-50 border border-red-200 rounded-xl px-4 py-3"
              >
                <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{formError}</span>
              </div>
            )}
          </div>
        </form>

        {/* RIGHT COLUMN: STICKY LIVE PRICE SUMMARY */}
        <div className="lg:col-span-4 lg:sticky lg:top-24">
          <div className="bg-[#F9F6F1] border border-[#E2D7C8] p-6 space-y-5 shadow-sm">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#8C6D58]">
                Live Order Summary
              </p>
              <h3 className="font-heading text-xl font-extrabold text-[#3D1F16]">
                Your Custom Cake
              </h3>
            </div>

            <div className="space-y-2.5 text-sm border-y border-[#E5DACB] py-4">
              <div className="flex justify-between gap-2">
                <span className="text-[#6B5E55]">Size: {selectedWeight?.name || '—'}</span>
                <span className="font-semibold tabular-nums">
                  {formatINR(weightPrice, currencySymbol)}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#6B5E55]">Flavour: {selectedFlavour?.name || '—'}</span>
                <span className="font-semibold tabular-nums">
                  {flavourAddon > 0
                    ? `+${formatINR(flavourAddon, currencySymbol)}`
                    : 'Included'}
                </span>
              </div>
              {selectedToppings.map((option) => (
                <div key={option.id} className="flex justify-between gap-2">
                  <span className="text-[#6B5E55]">+ {option.name}</span>
                  <span className="font-semibold tabular-nums">
                    +{formatINR(option.price, currencySymbol)}
                  </span>
                </div>
              ))}
              {customizations.egglessEnabled && isEggless && (
                <div className="flex justify-between gap-2">
                  <span className="text-[#2E7D32] font-medium">100% Eggless</span>
                  <span className="font-semibold tabular-nums">
                    {egglessAddon > 0
                      ? `+${formatINR(egglessAddon, currencySymbol)}`
                      : 'Included'}
                  </span>
                </div>
              )}
              <div className="pt-2 text-xs text-[#6B5E55] space-y-1">
                <p>
                  <strong>Occasion:</strong> {occasion}
                </p>
                <p>
                  <strong>Required Date:</strong> {requiredDate || 'Not set'}
                </p>
                {cakeMessage && (
                  <p>
                    <strong>Message:</strong> &quot;{cakeMessage}&quot;
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-baseline justify-between">
              <span className="text-sm font-bold uppercase tracking-wider text-[#5C4A3E]">
                Estimated Total
              </span>
              <span className="font-heading text-2xl font-extrabold text-[#3D1F16] tabular-nums">
                {formatINR(totalPrice, currencySymbol)}
              </span>
            </div>

            {handoff ? (
              <div
                role="status"
                aria-live="polite"
                className="rounded-2xl border-2 border-[#6E4A3A] bg-white p-4 sm:p-5 shadow-sm space-y-3"
              >
                <p className="text-sm font-bold text-[#3D1F16]">
                  Order saved. One last step in WhatsApp.
                </p>
                <p className="text-sm text-[#5C4A3E] leading-relaxed">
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
                  className="w-full min-h-12 py-3.5 px-5 rounded-full bg-[#1FA855] hover:bg-[#178A45] text-white text-xs font-bold uppercase tracking-[0.1em] flex items-center justify-center gap-2 transition-colors shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-[#6E4A3A] focus-visible:ring-offset-2"
                >
                  <ExternalLink className="w-4 h-4" aria-hidden="true" />
                  <span>Open WhatsApp &amp; attach photo</span>
                </a>
                <button
                  type="button"
                  onClick={handleStartNewOrder}
                  className="w-full min-h-11 py-3 px-5 rounded-full border border-[#6E4A3A] text-[#4A251B] hover:bg-[#EFE8DE] text-xs font-bold uppercase tracking-[0.1em] flex items-center justify-center gap-2 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#6E4A3A] focus-visible:ring-offset-2"
                >
                  <RotateCcw className="w-4 h-4" aria-hidden="true" />
                  <span>Start a new order</span>
                </button>
              </div>
            ) : (
              <div className="space-y-2.5">
                <button
                  type="button"
                  onClick={handleSubmit}
                  disabled={isSending}
                  className="w-full py-3.5 px-5 rounded-full bg-[#6E4A3A] hover:bg-[#4A251B] disabled:opacity-70 disabled:cursor-not-allowed text-[#F9F6F1] text-xs font-bold uppercase tracking-[0.1em] flex items-center justify-center gap-2 transition-colors shadow-sm"
                >
                  {isSending ? (
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <MessageCircle className="w-4 h-4" aria-hidden="true" />
                  )}
                  <span>{isSending ? 'Preparing…' : 'Send Order via WhatsApp'}</span>
                </button>

                <button
                  type="button"
                  onClick={handleAddToCart}
                  className="w-full py-3 px-5 rounded-full border border-[#6E4A3A] text-[#4A251B] hover:bg-[#EFE8DE] text-xs font-bold uppercase tracking-[0.1em] transition-colors"
                >
                  Add Custom Cake to Box
                </button>

                <p className="text-[11px] text-[#8C6D58] text-center leading-relaxed">
                  Earliest date: {minDate || todayIso()} · Orders are confirmed on WhatsApp.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
