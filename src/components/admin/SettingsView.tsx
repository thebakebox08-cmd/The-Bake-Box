import { useEffect, useState } from 'react';
import type { StoreSettings } from '../../types/bakery';
import { BLUEPRINT_LIMITS } from '../../types/bakery';
import { normalizeWhatsAppNumber } from '../../lib/orders';
import { getAdminStoreSettings, saveStoreSettings } from '../../lib/adminApi';
import { normalizeInstagram, normalizeFacebook } from '../../lib/socialLinks';
import { BakeryImage } from '../Brand';
import { LocationPicker } from '../LocationPicker';
import type { ToastTone } from '../ToastBanner';
import { getErrorMessage } from './adminUtils';

const HERO_CHOICES = [
  { label: 'Hero chocolate truffle', value: '/src/assets/images/hero_chocolate_truffle_1796994986907.webp' },
  { label: 'Cherry vanilla cake', value: '/src/assets/images/cake_cherry_vanilla_1796994987226.webp' },
  { label: 'Biscoff bento cake', value: '/src/assets/images/cake_biscoff_bento_1796994986995.webp' },
  { label: 'Assorted pastry box', value: '/src/assets/images/box_assorted_pastries_1796994987233.webp' },
  { label: 'Pistachio tart', value: '/src/assets/images/pastry_pistachio_tart_1796994986663.webp' },
];

interface SettingsViewProps {
  settings: StoreSettings;
  onRefresh: () => Promise<void>;
  showToast: (message: string, tone?: ToastTone) => void;
}

export function SettingsView({ settings, onRefresh, showToast }: SettingsViewProps) {
  const [draft, setDraft] = useState<StoreSettings>(settings);
  const [adminWhatsapp, setAdminWhatsapp] = useState(settings.whatsappNumber ?? '');
  const [error, setError] = useState('');
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!dirty) setDraft(settings);
  }, [settings, dirty]);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const full = await getAdminStoreSettings();
        if (active && full?.whatsappNumber) setAdminWhatsapp(full.whatsappNumber);
      } catch {
        // The stored number stays hidden until the admin row loads.
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const update = <K extends keyof StoreSettings>(key: K, value: StoreSettings[K]) => {
    setDirty(true);
    setDraft((prev) => ({ ...prev, [key]: value }));
  };

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');

    // Normalise social media URLs: usernames/IDs → absolute URLs; full URLs kept as-is; empty → cleared
    let instagram = draft.instagramUrl ?? '';
    let facebook = draft.facebookUrl ?? '';

    const normIg = normalizeInstagram(instagram);
    const normFb = normalizeFacebook(facebook);

    // If a username/ID was entered (raw input not a full URL), replace with normalised URL.
    // If a full URL was entered, keep it. If the field was emptied, clear it.
    if (!/^https?:\/\//i.test(instagram) && normIg) {
      instagram = normIg;
    } else if (instagram === '') {
      instagram = '';
    }
    if (!/^https?:\/\//i.test(facebook) && normFb) {
      facebook = normFb;
    } else if (facebook === '') {
      facebook = '';
    }

    const whatsapp = normalizeWhatsAppNumber(adminWhatsapp);
    if (!whatsapp) {
      const message = 'Enter a valid 10-digit mobile number (e.g. 9876543210).';
      setError(message);
      showToast(message, 'error');
      return;
    }
    if (!draft.storeHours.trim()) {
      const message = 'Please enter your opening hours.';
      setError(message);
      showToast(message, 'error');
      return;
    }
    if (!draft.currencySymbol.trim()) {
      const message = 'Please enter a currency symbol.';
      setError(message);
      showToast(message, 'error');
      return;
    }

    setBusy(true);
    try {
      await saveStoreSettings({
        ...draft,
        whatsappNumber: whatsapp,
        storeHours: draft.storeHours.trim().slice(0, BLUEPRINT_LIMITS.storeHoursMax),
        storeLocation: draft.storeLocation.trim().slice(0, BLUEPRINT_LIMITS.storeLocationMax),
        currencySymbol: draft.currencySymbol.trim().slice(0, BLUEPRINT_LIMITS.currencySymbolMax),
        phoneDisplay: draft.phoneDisplay.trim(),
        bakeryName: draft.bakeryName.trim(),
        tagline: draft.tagline.trim(),
        email: draft.email.trim(),
        address: draft.address.trim(),
        heroTitle: draft.heroTitle.trim(),
        heroSubtitle: draft.heroSubtitle.trim(),
        instagramUrl: instagram,
        facebookUrl: facebook,
        orderCompletedMessage: (draft.orderCompletedMessage ?? '').trim(),
        orderCompletedDeliveryMessage: (draft.orderCompletedDeliveryMessage ?? '').trim(),
        baker_lat: typeof draft.baker_lat === 'number' ? draft.baker_lat : null,
        baker_lng: typeof draft.baker_lng === 'number' ? draft.baker_lng : null,
        baker_address: (draft.baker_address ?? '').trim(),
        delivery_base_fare: Math.max(0, Number(draft.delivery_base_fare) || 0),
        delivery_per_km_rate: Math.max(0, Number(draft.delivery_per_km_rate) || 0),
        delivery_free_km: Math.max(0, Number(draft.delivery_free_km) || 0),
        delivery_buffer_fee: Math.max(0, Number(draft.delivery_buffer_fee) || 0),
      });
      setAdminWhatsapp(whatsapp);
      await onRefresh();
      setDirty(false);
      showToast('All changes saved', 'success');
    } catch (saveError) {
      const message = getErrorMessage(saveError, 'Could not save the settings.');
      setError(message);
      showToast(message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const fieldClass =
    'w-full px-3.5 py-2 rounded-xl bg-white border border-[#DFD3C3] text-sm focus:outline-none focus:border-[#6E4A3A]';
  const labelClass = 'block text-xs font-bold text-[#5C4A3E] mb-1';

  return (
    <form onSubmit={handleSave} className="space-y-6 max-w-3xl">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-heading text-2xl font-extrabold text-[#3D1F16]">
            Website &amp; WhatsApp Settings
          </h1>
          <p className="text-sm text-[#6B5E55]">
            Update your WhatsApp business number, hours, homepage copy and contact details.
          </p>
        </div>
        <button
          type="submit"
          disabled={busy}
          className="px-6 py-2.5 rounded-full bg-[#6E4A3A] hover:bg-[#4A251B] text-[#F9F6F1] text-xs font-bold uppercase tracking-wider shadow-sm disabled:opacity-60"
        >
          {busy ? 'Saving...' : 'Save All Changes'}
        </button>
      </div>

      {error && (
        <p
          role="alert"
          className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5"
        >
          {error}
        </p>
      )}

      <div className="bg-[#F9F6F1] border border-[#E2D7C8] rounded-xl p-6 space-y-4">
        <h2 className="font-heading text-base font-bold text-[#3D1F16]">
          WhatsApp Business &amp; Contact Details
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="settings-whatsapp" className={labelClass}>
              WhatsApp Number (10-digit mobile number)
            </label>
            <input
              id="settings-whatsapp"
              type="tel"
              value={adminWhatsapp}
              onChange={(event) => {
                setDirty(true);
                setAdminWhatsapp(event.target.value);
              }}
              maxLength={BLUEPRINT_LIMITS.whatsappNumberMax}
              placeholder="10-digit mobile number (e.g. 9876543210)"
              className={fieldClass}
            />
            <p className="text-[11px] text-[#8C6D58] mt-1">
              Stored privately. Customers never see this number in the page source.
            </p>
          </div>
          <div>
            <label htmlFor="settings-phone-display" className={labelClass}>
              Display Phone Number
            </label>
            <input
              id="settings-phone-display"
              type="text"
              value={draft.phoneDisplay}
              onChange={(event) => update('phoneDisplay', event.target.value)}
              className={fieldClass}
            />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="settings-order-completed-msg" className={labelClass}>
              Pickup Ready Message
            </label>
            <textarea
              id="settings-order-completed-msg"
              rows={3}
              value={draft.orderCompletedMessage ?? ''}
              onChange={(event) => update('orderCompletedMessage', event.target.value)}
              placeholder="Hi {name}, {items} from {bakery} is ready for pickup!"
              className={fieldClass}
            />
            <p className="text-[11px] text-[#8C6D58] mt-1">
              Placeholders: <code>{'{name}'}</code>, <code>{'{bakery}'}</code>, <code>{'{items}'}</code>. Leave blank to use the default pickup message.
            </p>
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="settings-order-completed-delivery-msg" className={labelClass}>
              Home Delivery Ready Message
            </label>
            <textarea
              id="settings-order-completed-delivery-msg"
              rows={3}
              value={draft.orderCompletedDeliveryMessage ?? ''}
              onChange={(event) => update('orderCompletedDeliveryMessage', event.target.value)}
              placeholder="Hi {name}, {items} from {bakery} is ready for home delivery!"
              className={fieldClass}
            />
            <p className="text-[11px] text-[#8C6D58] mt-1">
              Placeholders: <code>{'{name}'}</code>, <code>{'{bakery}'}</code>, <code>{'{items}'}</code>. Leave blank to use the default delivery message.
            </p>
          </div>
          <div className="sm:col-span-2 border-t border-[#E5DACB] pt-4 space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#6E4A3A]">
              Baker Location & Delivery Rates
            </h3>
            <LocationPicker
              showSearch={true}
              searchPlaceholder="Paste Plus Code, coordinates (lat, lng), or Google Maps link"
              initialLat={draft.baker_lat}
              initialLng={draft.baker_lng}
              onChange={(loc) => {
                update('baker_lat', loc.lat);
                update('baker_lng', loc.lng);
                if (loc.address) update('baker_address', loc.address);
              }}
              heightClass="h-[400px]"
              showConfirmButton={false}
              pinLabel="Your kitchen is here"
              pinSublabel=""
            />
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label htmlFor="settings-deliv-base" className={labelClass}>Base Fare (₹)</label>
                <input
                  id="settings-deliv-base"
                  type="number"
                  min={0}
                  value={draft.delivery_base_fare ?? 20}
                  onChange={(e) => update('delivery_base_fare', Number(e.target.value))}
                  className={fieldClass}
                />
              </div>
              <div>
                <label htmlFor="settings-deliv-km" className={labelClass}>Per KM Rate (₹)</label>
                <input
                  id="settings-deliv-km"
                  type="number"
                  min={0}
                  value={draft.delivery_per_km_rate ?? 10}
                  onChange={(e) => update('delivery_per_km_rate', Number(e.target.value))}
                  className={fieldClass}
                />
              </div>
              <div>
                <label htmlFor="settings-deliv-free" className={labelClass}>Free KM</label>
                <input
                  id="settings-deliv-free"
                  type="number"
                  min={0}
                  step="0.5"
                  value={draft.delivery_free_km ?? 0}
                  onChange={(e) => update('delivery_free_km', Number(e.target.value))}
                  className={fieldClass}
                />
              </div>
              <div>
                <label htmlFor="settings-deliv-buffer" className={labelClass}>Buffer Fee (₹)</label>
                <input
                  id="settings-deliv-buffer"
                  type="number"
                  min={0}
                  value={draft.delivery_buffer_fee ?? 10}
                  onChange={(e) => update('delivery_buffer_fee', Number(e.target.value))}
                  className={fieldClass}
                />
              </div>
            </div>
          </div>
          <div>
            <label htmlFor="settings-name" className={labelClass}>
              Bakery Name
            </label>
            <input
              id="settings-name"
              type="text"
              value={draft.bakeryName}
              onChange={(event) => update('bakeryName', event.target.value)}
              className={fieldClass}
            />
          </div>
          <div>
            <label htmlFor="settings-email" className={labelClass}>
              Contact Email
            </label>
            <input
              id="settings-email"
              type="email"
              value={draft.email}
              onChange={(event) => update('email', event.target.value)}
              className={fieldClass}
            />
          </div>
          <div>
            <label htmlFor="settings-hours" className={labelClass}>
              Opening Hours
            </label>
            <input
              id="settings-hours"
              type="text"
              value={draft.storeHours}
              onChange={(event) => update('storeHours', event.target.value)}
              maxLength={BLUEPRINT_LIMITS.storeHoursMax}
              className={fieldClass}
            />
          </div>
          <div>
            <label htmlFor="settings-currency" className={labelClass}>
              Currency Symbol
            </label>
            <input
              id="settings-currency"
              type="text"
              value={draft.currencySymbol}
              onChange={(event) => update('currencySymbol', event.target.value)}
              maxLength={BLUEPRINT_LIMITS.currencySymbolMax}
              className={fieldClass}
            />
          </div>
        </div>
        <div>
          <label htmlFor="settings-address" className={labelClass}>
            Bakery Address
          </label>
          <input
            id="settings-address"
            type="text"
            value={draft.address}
            onChange={(event) => update('address', event.target.value)}
            maxLength={BLUEPRINT_LIMITS.storeLocationMax}
            className={fieldClass}
          />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="settings-map" className={labelClass}>
              Map Link
            </label>
            <input
              id="settings-map"
              type="url"
              value={draft.mapUrl}
              onChange={(event) => update('mapUrl', event.target.value)}
              className={fieldClass}
            />
          </div>
          <div>
            <label htmlFor="settings-tagline" className={labelClass}>
              Tagline
            </label>
            <input
              id="settings-tagline"
              type="text"
              value={draft.tagline}
              onChange={(event) => update('tagline', event.target.value)}
              className={fieldClass}
            />
          </div>
        </div>
      </div>

      <div className="bg-[#F9F6F1] border border-[#E2D7C8] rounded-xl p-6 space-y-4">
        <h2 className="font-heading text-base font-bold text-[#3D1F16]">
          Homepage Hero &amp; Special Offer
        </h2>
        <div>
          <label htmlFor="settings-eyebrow" className={labelClass}>
            Hero Eyebrow
          </label>
          <input
            id="settings-eyebrow"
            type="text"
            value={draft.heroEyebrow}
            onChange={(event) => update('heroEyebrow', event.target.value)}
            className={fieldClass}
          />
        </div>
        <div>
          <label htmlFor="settings-hero-title" className={labelClass}>
            Hero Headline (use a line break for two lines)
          </label>
          <textarea
            id="settings-hero-title"
            rows={2}
            value={draft.heroTitle}
            onChange={(event) => update('heroTitle', event.target.value)}
            className={fieldClass}
          />
        </div>
        <div>
          <label htmlFor="settings-hero-subtitle" className={labelClass}>
            Hero Subtitle
          </label>
          <textarea
            id="settings-hero-subtitle"
            rows={2}
            value={draft.heroSubtitle}
            onChange={(event) => update('heroSubtitle', event.target.value)}
            className={fieldClass}
          />
        </div>
        <div className="flex items-center gap-4">
          <BakeryImage
            src={draft.heroImage}
            alt="Hero preview"
            className="w-20 h-14 rounded-xl object-cover border border-[#DFD3C3]"
          />
          <div className="flex-1">
            <label htmlFor="settings-hero-image" className={labelClass}>
              Hero Image
            </label>
            <select
              id="settings-hero-image"
              value={
                HERO_CHOICES.some((choice) => choice.value === draft.heroImage)
                  ? draft.heroImage
                  : ''
              }
              onChange={(event) => update('heroImage', event.target.value)}
              className={fieldClass}
            >
              <option value="">Custom image path</option>
              {HERO_CHOICES.map((choice) => (
                <option key={choice.value} value={choice.value}>
                  {choice.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="pt-2 border-t border-[#E5DACB] space-y-3">
          <label className="flex items-center gap-2 text-xs font-bold text-[#3D1F16] cursor-pointer">
            <input
              type="checkbox"
              checked={draft.offerEnabled}
              onChange={(event) => update('offerEnabled', event.target.checked)}
              className="w-4 h-4 accent-[#6E4A3A]"
            />
            <span>Show the special offer banner on the homepage</span>
          </label>
          <div>
            <label htmlFor="settings-offer-title" className={labelClass}>
              Offer Title
            </label>
            <input
              id="settings-offer-title"
              type="text"
              value={draft.offerTitle}
              onChange={(event) => update('offerTitle', event.target.value)}
              className={fieldClass}
            />
          </div>
          <div>
            <label htmlFor="settings-offer-text" className={labelClass}>
              Offer Description
            </label>
            <textarea
              id="settings-offer-text"
              rows={2}
              value={draft.offerText}
              onChange={(event) => update('offerText', event.target.value)}
              className={fieldClass}
            />
          </div>
        </div>
      </div>

      <div className="bg-[#F9F6F1] border border-[#E2D7C8] rounded-xl p-6 space-y-4">
        <h2 className="font-heading text-base font-bold text-[#3D1F16]">
          About, Pickup, Delivery &amp; Social
        </h2>
        <div>
          <label htmlFor="settings-about" className={labelClass}>
            About Text
          </label>
          <textarea
            id="settings-about"
            rows={4}
            value={draft.aboutText}
            onChange={(event) => update('aboutText', event.target.value)}
            className={fieldClass}
          />
        </div>
        <div>
          <label htmlFor="settings-pickup" className={labelClass}>
            Pickup Information
          </label>
          <textarea
            id="settings-pickup"
            rows={2}
            value={draft.pickupInfo}
            onChange={(event) => update('pickupInfo', event.target.value)}
            className={fieldClass}
          />
        </div>
        <div>
          <label htmlFor="settings-delivery" className={labelClass}>
            Delivery Information
          </label>
          <textarea
            id="settings-delivery"
            rows={2}
            value={draft.deliveryInfo}
            onChange={(event) => update('deliveryInfo', event.target.value)}
            className={fieldClass}
          />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="settings-instagram" className={labelClass}>
              Instagram URL or username
            </label>
            <input
              id="settings-instagram"
              type="text"
              value={draft.instagramUrl}
              onChange={(event) => update('instagramUrl', event.target.value)}
              className={fieldClass}
            />
            <p className="text-[10px] text-[#8C6D58] mt-1">
              Accepts a full URL (https://instagram.com/...) or a username/ID.
            </p>
          </div>
          <div>
            <label htmlFor="settings-facebook" className={labelClass}>
              Facebook URL or page name
            </label>
            <input
              id="settings-facebook"
              type="text"
              value={draft.facebookUrl}
              onChange={(event) => update('facebookUrl', event.target.value)}
              className={fieldClass}
            />
            <p className="text-[10px] text-[#8C6D58] mt-1">
              Accepts a full URL (https://facebook.com/...) or a page name/ID.
            </p>
          </div>
        </div>
      </div>

      <p className="text-xs text-[#6B5E55]">
        The WhatsApp number is saved privately. The storefront only exposes display details, and
        every order button posts through the server-side handoff.
      </p>
    </form>
  );
}
