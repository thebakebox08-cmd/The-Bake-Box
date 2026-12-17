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
    whatsappUrl?: string;
    orderRef: string | null;
  } | null>(null);

  // ── NEW: local photo state (no Meta upload) ──
  const [localPhotoPreview, setLocalPhotoPreview] = useState<string | null>(null);
  const [localHasPhoto, setLocalHasPhoto] = useState(false);

  useEffect(() => {
    return () => {
      if (localPhotoPreview && localPhotoPreview.startsWith('blob:')) {
        URL.revokeObjectURL(localPhotoPreview);
      }
    };
  }, [localPhotoPreview]);

  const handlePictureChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null;
    event.target.value = '';
    setPictureError('');
    setPictureStatus('');
    setUploadedPicture(null);
    
    setPicturePreview('');

    if (!file) {
      setLocalPhotoPreview(null);
      setLocalHasPhoto(false);
      return;
    }
    // Local validation only — no Meta upload
    if (!file.type.startsWith('image/')) {
      setPictureError('Please choose an image file.');
      return;
    }
    if (file.size > 5_000_000) {
      setPictureError('Image must be 5 MB or smaller.');
      return;
    }
    const url = URL.createObjectURL(file);
    setLocalPhotoPreview(url);
    setLocalHasPhoto(true);
  };

  const handleRemovePicture = () => {
    setLocalPhotoPreview(null);
    setLocalHasPhoto(false);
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

    // Route submission through parent onSendOrder handler
    onSendOrder(order);
  };

  const handleStartNewOrder = () => {
    setHandoff(null);
    setFormError('');
    setPictureError('');
    setPictureStatus('');
    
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
  };

  return (
    <div id="custom" className="space-y-6 scroll-mt-24">
      {/* Custom Cake Builder Form */}
      <form
        onSubmit={handleSubmit}
        className="lg:col-span-8 space-y-6"
        noValidate
      >
                {/* Flavour, Weight, Toppings etc. */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-[#5C4A3E] mb-1.5">
              Flavour
            </label>
            <select
              id="custom-flavour"
              value={selectedFlavourId}
              onChange={(e) => setSelectedFlavourId(e.target.value)}
              disabled={isSending}
              className="w-full rounded-xl border border-[#E2D7C8] p-2 bg-[#F9F6F1] text-[#3D1F16] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#6E4A3A]"
            >
              <option value="" disabled>{selectedFlavour?.name || 'Select a flavour'}</option>
              {activeFlavours.map((option) => (
                <option key={option.id} value={option.id} className="font-medium">
                  {option.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-[#5C4A3E] mb-1.5">
              Weight / Size
            </label>
            <select
              id="custom-weight"
              value={selectedWeightId}
              onChange={(e) => setSelectedWeightId(e.target.value)}
              disabled={isSending}
              className="w-full rounded-xl border border-[#E2D7C8] p-2 bg-[#F9F6F1] text-[#3D1F16] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#6E4A3A]"
            >
              <option value="" disabled>{selectedWeight?.name || 'Select a size'}</option>
              {activeWeights.map((option) => (
                <option key={option.id} value={option.id} className="font-medium">
                  {option.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-[#5C4A3E] mb-1.5">
              Toppings
            </label>
            <div className="space-y-2">
              {activeToppings.map((option) => (
                <label key={option.id} className="flex items-start gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={selectedToppingIds.includes(option.id)}
                    onChange={(e) => {
                      const newIds = selectedToppingIds.includes(option.id)
                        ? selectedToppingIds.filter((id) => id !== option.id)
                        : [...selectedToppingIds, option.id];
                      setSelectedToppingIds(newIds);
                    }}
                    className="rounded border-[#6E4A3A] bg-[#F9F6F1] focus-visible:ring-2"
                  />
                  <span className="flex-1 text-[#3D1F16]">
                    {option.name}{option.price > 0 && (
                      <span className="text-[10px] text-[#6B5E55]">+{formatCurrency(option.price, currencySymbol)}</span>
                    )}
                  </span>
                </label>
              ))}
            </div>
          </div>
        </div>

        <div className="mt-4">
          <label className="block text-xs font-bold uppercase tracking-wider text-[#5C4A3E] mb-1.5">
            Eggless
          </label>
          <div className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={isEggless}
              onChange={(e) => setIsEggless(e.target.checked)}
              disabled={isSending}
              className="rounded border-[#6E4A3A] bg-[#F9F6F1] w-4 h-4 focus-visible:ring-2"
            />
            <span className="text-[#3D1F16] font-medium">Eggless available</span>
          </div>
        </div>

        <div className="mt-4">
          <label className="block text-xs font-bold uppercase tracking-wider text-[#5C4A3E] mb-1.5">
            Occasion
          </label>
          <select
            id="custom-occasion"
            value={occasion}
            onChange={(e) => setOccasion(e.target.value)}
            disabled={isSending}
            className="w-full rounded-xl border border-[#E2D7C8] p-2 bg-[#F9F6F1] text-[#3D1F16] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#6E4A3A]"
          >
            <option value="" disabled>{occasion || 'Select occasion'}</option>
            {customizations.occasions.map((opt) => (
              <option key={opt} value={opt} className="font-medium">
                {opt}
              </option>
            ))}
          </select>
        </div>

        <div className="mt-4">
          <label className="block text-xs font-bold uppercase tracking-wider text-[#5C4A3E] mb-1.5">
            Required Date
          </label>
          <input
            type="date"
            value={requiredDate}
            onChange={(e) => setRequiredDate(e.target.value)}
            disabled={isSending}
            className="w-full rounded-xl border border-[#E2D7C8] p-2 bg-[#F9F6F1] text-[#3D1F16] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#6E4A3A]"
            min={minimumOrderDate(customizations.minNoticeDays)}
          />
        </div>

        <div className="mt-4">
          <label className="block text-xs font-bold uppercase tracking-wider text-[#5C4A3E] mb-1.5">
            Message on Cake
          </label>
          <textarea
            rows={2}
            value={cakeMessage}
            onChange={(e) => setCakeMessage(e.target.value)}
            disabled={isSending}
            className="w-full rounded-xl border border-[#E2D7C8] p-2 bg-[#F9F6F1] text-[#3D1F16] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#6E4A3A] placeholder-text-[#6B5E55]"
            placeholder="e.g. Happy Birthday!"
          ></textarea>
        </div>

        <div className="mt-4">
          <label className="block text-xs font-bold uppercase tracking-wider text-[#5C4A3E] mb-1.5">
            Full Name
          </label>
          <input
            value={customerName}
            onChange={(e) => setCustomerName(e.target.value)}
            disabled={isSending}
            className="w-full rounded-xl border border-[#E2D7C8] p-2 bg-[#F9F6F1] text-[#3D1F16] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#6E4A3A]"
            placeholder="e.g. Rajesh Patel"
          />
        </div>

        <div className="mt-4">
          <label className="block text-xs font-bold uppercase tracking-wider text-[#5C4A3E] mb-1.5">
            Phone / WhatsApp
          </label>
          <input
            type="tel"
            value={customerPhone}
            onChange={(e) => setCustomerPhone(e.target.value)}
            disabled={isSending}
            className="w-full rounded-xl border border-[#E2D7C8] p-2 bg-[#F9F6F1] text-[#3D1F16] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#6E4A3A]"
            placeholder="+91 98765 43210"
          />
        </div>

        <div className="mt-4">
          <label className="block text-xs font-bold uppercase tracking-wider text-[#5C4A3E] mb-1.5">
            Fulfillment
          </label>
          <select
            id="custom-fulfillment"
            value={fulfillment}
            onChange={(e) => setFulfillment(e.target.value)}
            disabled={isSending}
            className="w-full rounded-xl border border-[#E2D7C8] p-2 bg-[#F9F6F1] text-[#3D1F16] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#6E4A3A]"
          >
            <option value="Store Pickup" selected>Store Pickup</option>
            <option value="Home Delivery">Home Delivery</option>
          </select>
        </div>

        <div className="mt-4">
          <label className="block text-xs font-bold uppercase tracking-wider text-[#5C4A3E] mb-1.5">
            Delivery Address (Home Delivery only)
          </label>
          <textarea
            rows={2}
            value={deliveryAddress}
            onChange={(e) => setDeliveryAddress(e.target.value)}
            disabled={fulfillment !== 'Home Delivery'}
            className="w-full rounded-xl border border-[#E2D7C8] p-2 bg-[#F9F6F1] text-[#3D1F16] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#6E4A3A]"
            placeholder="Street, Landmark, City, Pin Code"
          ></textarea>
        </div>

        {/* Step 5: Reference Cake Picture (Local Only) */}
        <div className="bg-[#F9F6F1] border border-[#E2D7C8] p-6">
          <h3 className="font-heading text-base font-bold text-[#3D1F16] mb-1">
            5. Reference Cake Picture (Optional)
          </h3>
          <p className="text-xs text-[#6B5E55] mb-4 leading-relaxed">
            Preview ready — attach this photo once WhatsApp opens (kept locally on your device, not uploaded).
          </p>

          <div className="flex flex-col sm:flex-row gap-4">
            <div className="w-full sm:w-36 h-36 rounded-xl border border-[#DFD3C3] bg-white overflow-hidden flex items-center justify-center shrink-0">
              {localPhotoPreview ? (
                <img
                  src={localPhotoPreview}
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
                  disabled={isSending}
                  className="block w-full text-xs text-[#6B5E55] file:mr-3 file:py-2.5 file:px-4 file:rounded-full file:border-0 file:bg-[#6E4A3A] file:text-[#F9F6F1] file:text-xs file:font-bold file:uppercase file:tracking-wider hover:file:bg-[#4A251B] file:cursor-pointer cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#6E4A3A]"
                />
                <p className="text-[11px] text-[#8C6D58] mt-1.5">
                  One picture at a time, up to 5 MB. Choosing a new picture replaces this one.
                </p>
              </div>

              {localHasPhoto && (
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

              {/* Local preview card - always shows when a photo is selected */}
              {localPhotoPreview && (
                <div className="mt-3 p-3 bg-white rounded-lg border border-[#E2D7C8]">
                  <p className="text-[11px] text-[#6B5E55]">
                    Preview ready — attach this photo once WhatsApp opens.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Step 6: Confirm Order -->
          formError rendered visibly above, single Confirm Order button */}
        {formError && <p className="text-[11px] text-[#E63946] mb-2">{formError}</p>}

        <button
          type="button"
          onClick={handleSubmit}
          disabled={isSending}
          className="w-full py-3.5 px-5 rounded-full bg-[#6E4A3A] hover:bg-[#4A251B] text-[#F9F6F1] text-xs font-bold uppercase tracking-[0.1em] flex items-center justify-center gap-2 transition-colors shadow-sm"
        >
          {isSending ? (
            <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
          ) : (
            <MessageCircle className="w-4 h-4" aria-hidden="true" />
          )}
          <span>{isSending ? 'Saving…' : 'Confirm Order'}</span>
        </button>
      </form>

      {/* Step 7: Order Summary & Handoff */}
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
            <span>{isSending ? 'Preparing…' : 'Confirm Order'}</span>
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
  );
}