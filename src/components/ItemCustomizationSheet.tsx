import { useEffect, useMemo, useState } from 'react';
import { MessageCircle, X } from 'lucide-react';
import {
  openWhatsAppProductOrder,
  calculateItemTotal,
  formatCurrency,
} from '../bakeBoxLogic';
import type { Product } from '../types/bakery';
import { ProductImage } from './ProductImage';

interface ItemCustomizationSheetProps {
  item: Product | null;
  currencySymbol: string;
  onClose: () => void;
  onOrderReady: (waUrl: string) => void;
  onValidationError: (message: string) => void;
}

export function ItemCustomizationSheet({
  item,
  currencySymbol,
  onClose,
  onOrderReady,
  onValidationError,
}: ItemCustomizationSheetProps) {
  const [selectedSizeIdx, setSelectedSizeIdx] = useState(0);
  const [selectedFlavourIdx, setSelectedFlavourIdx] = useState(0);
  const [isEggless, setIsEggless] = useState(false);
  const [selectedAddonIndices, setSelectedAddonIndices] = useState<Set<number>>(new Set());
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [messageNote, setMessageNote] = useState('');

  useEffect(() => {
    setSelectedSizeIdx(0);
    setSelectedFlavourIdx(0);
    setIsEggless(false);
    setSelectedAddonIndices(new Set());
  }, [item?.id]);

  useEffect(() => {
    if (!item) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [item, onClose]);

  const totalPrice = useMemo(() => {
    if (!item) return 0;
    return calculateItemTotal(
      item,
      selectedSizeIdx,
      selectedFlavourIdx,
      isEggless,
      selectedAddonIndices
    );
  }, [item, selectedSizeIdx, selectedFlavourIdx, isEggless, selectedAddonIndices]);

  if (!item) return null;

  const isOos = item.isAvailable === false;
  const egglessPrice = Number(item.egglessPrice) || 0;

  function toggleAddon(idx: number) {
    setSelectedAddonIndices((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      return next;
    });
  }

  async function handleWhatsAppSubmit() {
    if (!item || isOos) return;
    const name = customerName.trim();
    const phone = customerPhone.trim();
    if (!name || !phone) {
      onValidationError('Please enter your name and phone number to order.');
      return;
    }
    if (!/^[0-9+\s]+$/.test(phone) || phone.replace(/[+\s]/g, '').length < 7) {
      onValidationError('Please enter a valid phone number (at least 7 digits including country code).');
      return;
    }

    const sizeLabel = item.sizes?.[selectedSizeIdx]?.label || 'Standard';
    const flavourLabel = item.flavours?.[selectedFlavourIdx]?.label || 'Standard';
    const addons = Array.isArray(item.addons)
      ? Array.from(selectedAddonIndices)
          .map((i) => item.addons[i]?.label)
          .filter((lbl): lbl is string => Boolean(lbl))
      : [];

    const result = await openWhatsAppProductOrder({
      currencySymbol,
      item,
      sizeLabel,
      flavourLabel,
      isEggless,
      addons,
      messageNote: messageNote.trim(),
      totalPrice,
      customerName: name,
      customerPhone: phone,
    });

    onOrderReady(result.url);
    onClose();
  }

  return (
    <div
      id="itemSheet"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sheetTitle"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 bg-espresso/45 backdrop-blur-xs flex items-end md:items-center justify-center md:p-6"
    >
      <div className="w-full md:max-w-lg max-h-[92vh] overflow-y-auto bg-cream rounded-t-[28px] md:rounded-[28px] shadow-sheet border border-espresso/12">
        <div className="relative h-56 sm:h-64 bg-biscuit/40 overflow-hidden md:rounded-t-[28px]">
          <ProductImage src={item.image} alt={item.name} className="w-full h-full object-cover" />
          {isOos && (
            <div className="absolute inset-0 bg-espresso/55 flex items-center justify-center">
              <span className="px-4 py-1.5 rounded-lg bg-cream text-espresso text-xs font-bold uppercase tracking-wider shadow">
                Currently Out of Stock
              </span>
            </div>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close details"
            className="absolute top-3.5 right-3.5 w-9 h-9 rounded-full bg-cream/90 text-espresso flex items-center justify-center shadow-sm hover:bg-cream transition-colors"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 sm:p-6 space-y-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-xs font-semibold text-cherry">
                {item.isFeatured ? 'Featured Bake' : item.category}
              </p>
              <h3 id="sheetTitle" className="font-display-tight text-2xl text-espresso mt-1 leading-tight">
                {item.name}
              </h3>
            </div>
            <div className="text-right shrink-0">
              <span className="text-[11px] font-bold uppercase tracking-wider text-cocoa block">
                Total
              </span>
              <p id="sheetPrice" className="font-display-tight text-2xl text-cherry tabular-nums">
                {formatCurrency(totalPrice, currencySymbol)}
              </p>
            </div>
          </div>

          <p className="text-sm text-cocoa leading-relaxed">{item.description || item.flavorNote}</p>

          {/* Portion / Size Selector */}
          {Array.isArray(item.sizes) && item.sizes.length > 0 && (
            <div>
              <span className="block text-xs font-bold uppercase tracking-[0.12em] text-cocoa mb-2">
                Select Portion / Size
              </span>
              <div className="grid grid-cols-2 gap-2.5">
                {item.sizes.map((s, idx) => {
                  const active = idx === selectedSizeIdx;
                  return (
                    <button
                      key={`${s.label}-${idx}`}
                      type="button"
                      onClick={() => setSelectedSizeIdx(idx)}
                      className={`p-3 rounded-xl border text-left transition-colors ${
                        active
                          ? 'border-cherry bg-cherry/10 text-espresso'
                          : 'border-espresso/12 bg-vanilla/70 text-espresso hover:bg-vanilla'
                      }`}
                    >
                      <span className="block text-xs font-bold">{s.label}</span>
                      <span className="block text-sm font-display-tight text-cherry mt-0.5 tabular-nums">
                        {formatCurrency(s.price, currencySymbol)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Flavour Selector */}
          {Array.isArray(item.flavours) && item.flavours.length > 0 && (
            <div>
              <span className="block text-xs font-bold uppercase tracking-[0.12em] text-cocoa mb-2">
                Select Flavour
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {item.flavours.map((f, idx) => {
                  const active = idx === selectedFlavourIdx;
                  const extra = Number(f.price) || 0;
                  return (
                    <button
                      key={`${f.label}-${idx}`}
                      type="button"
                      onClick={() => setSelectedFlavourIdx(idx)}
                      className={`p-3 rounded-xl border text-left transition-colors flex items-center justify-between gap-2 ${
                        active
                          ? 'border-cherry bg-cherry/10 text-espresso'
                          : 'border-espresso/12 bg-vanilla/70 text-espresso hover:bg-vanilla'
                      }`}
                    >
                      <span className="text-xs font-bold">{f.label}</span>
                      <span className="text-xs font-semibold text-cocoa shrink-0 tabular-nums">
                        {extra > 0 ? `+${formatCurrency(extra, currencySymbol)}` : 'Included'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Eggless Toggle */}
          {item.egglessEnabled && (
            <div className="flex items-center justify-between p-3.5 rounded-2xl bg-vanilla/85 border border-espresso/10">
              <div>
                <p className="text-sm font-semibold text-espresso">
                  100% Eggless Preparation{' '}
                  <span className="text-xs font-bold text-cherry ml-1 tabular-nums">
                    {egglessPrice > 0
                      ? `(+${formatCurrency(egglessPrice, currencySymbol)})`
                      : '(Free)'}
                  </span>
                </p>
                <p className="text-xs text-cocoa">Toggle on for eggless sponge</p>
              </div>
              <button
                type="button"
                id="egglessToggle"
                role="switch"
                aria-checked={isEggless}
                aria-label="Toggle 100% Eggless Preparation"
                onClick={() => setIsEggless((prev) => !prev)}
                className={`w-12 h-7 rounded-full relative transition-colors shrink-0 ${
                  isEggless ? 'bg-cherry' : 'bg-espresso/20'
                }`}
              >
                <span
                  className={`w-6 h-6 rounded-full bg-cream absolute top-0.5 left-0.5 shadow transition-transform ${
                    isEggless ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
          )}

          {/* Add-ons */}
          {Array.isArray(item.addons) && item.addons.length > 0 && (
            <div>
              <span className="block text-xs font-bold uppercase tracking-[0.12em] text-cocoa mb-2">
                Optional Add-Ons
              </span>
              <div className="flex flex-wrap gap-2">
                {item.addons.map((a, idx) => {
                  const active = selectedAddonIndices.has(idx);
                  const extra = Number(a.price) || 0;
                  return (
                    <button
                      key={`${a.label}-${idx}`}
                      type="button"
                      onClick={() => toggleAddon(idx)}
                      className={`px-3.5 py-2 rounded-lg border text-xs font-semibold transition-colors ${
                        active
                          ? 'border-cherry bg-cherry text-vanilla'
                          : 'border-espresso/12 bg-vanilla/70 text-espresso hover:bg-vanilla'
                      }`}
                    >
                      {a.label} {extra > 0 ? `(+${formatCurrency(extra, currencySymbol)})` : ''}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Customer Details */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <div>
              <label
                htmlFor="sheetCustomerName"
                className="block text-xs font-bold uppercase tracking-[0.12em] text-cocoa mb-1.5"
              >
                Your Name *
              </label>
              <input
                id="sheetCustomerName"
                type="text"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="e.g., Rhea"
                className="w-full rounded-xl bg-vanilla/85 border border-espresso/12 px-3.5 py-2.5 text-sm font-medium text-espresso placeholder:text-cocoa/60 focus:outline-none focus:ring-2 focus:ring-cherry/40"
              />
            </div>
            <div>
              <label
                htmlFor="sheetCustomerPhone"
                className="block text-xs font-bold uppercase tracking-[0.12em] text-cocoa mb-1.5"
              >
                Phone Number *
              </label>
              <input
                id="sheetCustomerPhone"
                type="tel"
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder="e.g., 9876543210"
                className="w-full rounded-xl bg-vanilla/85 border border-espresso/12 px-3.5 py-2.5 text-sm font-medium text-espresso placeholder:text-cocoa/60 focus:outline-none focus:ring-2 focus:ring-cherry/40"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="sheetMessage"
              className="block text-xs font-bold uppercase tracking-[0.12em] text-cocoa mb-1.5"
            >
              Message on Cake / Box (Optional)
            </label>
            <input
              id="sheetMessage"
              type="text"
              value={messageNote}
              onChange={(e) => setMessageNote(e.target.value)}
              placeholder="e.g., Happy Birthday Rhea!"
              className="w-full rounded-xl bg-vanilla/85 border border-espresso/12 px-3.5 py-2.5 text-sm font-medium text-espresso placeholder:text-cocoa/60 focus:outline-none focus:ring-2 focus:ring-cherry/40"
            />
          </div>

          <button
            id="sheetOrderBtn"
            type="button"
            disabled={isOos}
            onClick={handleWhatsAppSubmit}
            className="w-full py-3.5 px-6 rounded-lg bg-cherry hover:bg-cherry-dark disabled:bg-cocoa/40 disabled:cursor-not-allowed text-vanilla text-sm sm:text-base font-semibold shadow-sm transition-colors flex items-center justify-center gap-2.5"
          >
            <MessageCircle className="w-5 h-5" aria-hidden="true" />
            <span>{isOos ? 'Currently Out of Stock' : 'Order on WhatsApp'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
