import { useEffect, useState } from 'react';
import { Minus, Plus, ShoppingBag, X } from 'lucide-react';
import type { CartItem, Product } from '../types/bakery';
import { buildProductCartItem, formatCurrency } from '../bakeBoxLogic';
import { BakeryImage, VegIndicator } from './Brand';

interface ItemCustomizationSheetProps {
  item: Product | null;
  currencySymbol: string;
  onClose: () => void;
  onAdd: (item: CartItem) => void;
}

export function ItemCustomizationSheet({
  item,
  currencySymbol,
  onClose,
  onAdd,
}: ItemCustomizationSheetProps) {
  const [selectedSizeIdx, setSelectedSizeIdx] = useState(0);
  const [selectedFlavourIdx, setSelectedFlavourIdx] = useState(0);
  const [isEggless, setIsEggless] = useState(false);
  const [selectedAddonIndices, setSelectedAddonIndices] = useState<number[]>([]);
  const [cakeMessage, setCakeMessage] = useState('');
  const [quantity, setQuantity] = useState(1);

  useEffect(() => {
    setSelectedSizeIdx(0);
    setSelectedFlavourIdx(0);
    setIsEggless(false);
    setSelectedAddonIndices([]);
    setCakeMessage('');
    setQuantity(1);
  }, [item?.id]);

  useEffect(() => {
    if (!item) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = '';
    };
  }, [item, onClose]);

  if (!item) return null;

  const toggleAddon = (index: number) => {
    setSelectedAddonIndices((prev) =>
      prev.includes(index) ? prev.filter((value) => value !== index) : [...prev, index]
    );
  };

  const draft = buildProductCartItem(item, {
    sizeIdx: selectedSizeIdx,
    flavourIdx: selectedFlavourIdx,
    isEggless,
    addonIndices: selectedAddonIndices,
    cakeMessage,
  });

  const handleAdd = () => {
    onAdd({ ...draft, quantity });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#2B1D16]/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div
        className="bg-[#F9F6F1] border border-[#E2D7C8] rounded-t-2xl sm:rounded-2xl max-w-lg w-full max-h-[88vh] overflow-y-auto shadow-2xl"
        role="dialog"
        aria-modal="true"
        aria-label={`Customize ${item.name}`}
      >
        <div className="relative">
          <BakeryImage
            src={item.image}
            alt={item.name}
            className="w-full h-32 sm:h-48 object-cover bg-[#E7DDD0]"
          />
          <button
            type="button"
            onClick={onClose}
            className="absolute top-3 right-3 p-2 rounded-full bg-[#F9F6F1]/95 text-[#4A251B] hover:bg-[#EFE8DE]"
            aria-label="Close customization"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 sm:p-6 space-y-5">
          <div>
            <div className="flex items-start justify-between gap-3">
              <h2 className="font-heading text-xl font-extrabold text-[#3D1F16] leading-snug">
                {item.name}
              </h2>
              <VegIndicator eggless={item.egglessEnabled} />
            </div>
            <p className="text-xs text-[#6B5E55] leading-relaxed mt-1.5">{item.description}</p>
          </div>

          {item.sizes.length > 0 && (
            <fieldset className="space-y-2">
              <legend className="text-[11px] font-bold uppercase tracking-wider text-[#5C4A3E]">
                Size / Portion
              </legend>
              <div className="grid grid-cols-2 gap-2">
                {item.sizes.map((size, index) => (
                  <button
                    type="button"
                    key={`${size.label}-${index}`}
                    onClick={() => setSelectedSizeIdx(index)}
                    aria-pressed={selectedSizeIdx === index}
                    className={`px-3 py-2 rounded-xl border text-xs font-semibold flex items-center justify-between gap-2 ${
                      selectedSizeIdx === index
                        ? 'bg-[#EFE8DE] border-[#6E4A3A] ring-1 ring-[#6E4A3A] text-[#3D1F16]'
                        : 'bg-white text-[#4A251B] border-[#DFD3C3]'
                    }`}
                  >
                    <span>{size.label}</span>
                    <span className="tabular-nums text-[#6E4A3A]">
                      {formatCurrency(size.price, currencySymbol)}
                    </span>
                  </button>
                ))}
              </div>
            </fieldset>
          )}

          {item.flavours.length > 0 && (
            <fieldset className="space-y-2">
              <legend className="text-[11px] font-bold uppercase tracking-wider text-[#5C4A3E]">
                Flavour
              </legend>
              <div className="grid grid-cols-2 gap-2">
                {item.flavours.map((flavour, index) => (
                  <button
                    type="button"
                    key={`${flavour.label}-${index}`}
                    onClick={() => setSelectedFlavourIdx(index)}
                    aria-pressed={selectedFlavourIdx === index}
                    className={`px-3 py-2 rounded-xl border text-xs font-semibold text-left flex flex-col gap-0.5 ${
                      selectedFlavourIdx === index
                        ? 'bg-[#EFE8DE] border-[#6E4A3A] ring-1 ring-[#6E4A3A] text-[#3D1F16]'
                        : 'bg-white text-[#4A251B] border-[#DFD3C3]'
                    }`}
                  >
                    <span>{flavour.label}</span>
                    <span className="tabular-nums text-[#6E4A3A]">
                      {flavour.price > 0
                        ? `+${formatCurrency(flavour.price, currencySymbol)}`
                        : 'Included'}
                    </span>
                  </button>
                ))}
              </div>
            </fieldset>
          )}

          {item.addons.length > 0 && (
            <fieldset className="space-y-2">
              <legend className="text-[11px] font-bold uppercase tracking-wider text-[#5C4A3E]">
                Add-ons
              </legend>
              <div className="space-y-2">
                {item.addons.map((addon, index) => {
                  const active = selectedAddonIndices.includes(index);
                  return (
                    <label
                      key={`${addon.label}-${index}`}
                      className={`flex items-center justify-between gap-3 px-3 py-2 rounded-xl border text-xs font-semibold cursor-pointer ${
                        active
                          ? 'bg-[#EFE8DE] border-[#6E4A3A] text-[#3D1F16]'
                          : 'bg-white border-[#DFD3C3] text-[#4A251B]'
                      }`}
                    >
                      <span className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={active}
                          onChange={() => toggleAddon(index)}
                          className="w-4 h-4 accent-[#6E4A3A]"
                        />
                        <span>{addon.label}</span>
                      </span>
                      <span className="tabular-nums text-[#6E4A3A]">
                        +{formatCurrency(addon.price, currencySymbol)}
                      </span>
                    </label>
                  );
                })}
              </div>
            </fieldset>
          )}

          {item.egglessEnabled && (
            <label className="flex items-center justify-between p-3 rounded-xl bg-[#EFE8DE]/70 border border-[#DFD3C3] cursor-pointer">
              <span className="flex items-center gap-2">
                <VegIndicator eggless />
                <span className="text-xs font-bold text-[#3D1F16]">
                  100% Eggless
                  <span className="block text-[11px] font-normal text-[#6B5E55]">
                    {item.egglessPrice > 0
                      ? `+${formatCurrency(item.egglessPrice, currencySymbol)}`
                      : 'Included'}
                  </span>
                </span>
              </span>
              <input
                type="checkbox"
                checked={isEggless}
                onChange={(event) => setIsEggless(event.target.checked)}
                className="w-4 h-4 accent-[#2E7D32]"
              />
            </label>
          )}

          <div>
            <label
              htmlFor="item-cake-message"
              className="block text-[11px] font-bold uppercase tracking-wider text-[#5C4A3E] mb-1"
            >
              Message on Cake (optional)
            </label>
            <input
              id="item-cake-message"
              type="text"
              value={cakeMessage}
              onChange={(event) => setCakeMessage(event.target.value)}
              maxLength={60}
              placeholder='e.g. "Happy Birthday!"'
              className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#DFD3C3] text-sm focus:outline-none focus:border-[#6E4A3A]"
            />
          </div>

          <div className="flex items-center justify-between gap-3 pt-1">
            <div className="flex items-center gap-2 bg-[#EFE8DE] rounded-full px-1.5 py-0.5">
              <button
                type="button"
                onClick={() => setQuantity((prev) => Math.max(1, prev - 1))}
                className="w-7 h-7 rounded-full bg-white flex items-center justify-center text-[#4A251B]"
                aria-label="Reduce quantity"
              >
                <Minus className="w-3 h-3" aria-hidden="true" />
              </button>
              <span className="text-sm font-bold tabular-nums w-5 text-center">{quantity}</span>
              <button
                type="button"
                onClick={() => setQuantity((prev) => Math.min(20, prev + 1))}
                className="w-7 h-7 rounded-full bg-[#6E4A3A] text-white flex items-center justify-center"
                aria-label="Increase quantity"
              >
                <Plus className="w-3 h-3" aria-hidden="true" />
              </button>
            </div>

            <button
              type="button"
              onClick={handleAdd}
              className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-3 rounded-full bg-[#6E4A3A] hover:bg-[#4A251B] text-[#F9F6F1] text-xs font-bold uppercase tracking-[0.1em] transition-colors"
            >
              <ShoppingBag className="w-4 h-4" aria-hidden="true" />
              <span>
                Add {quantity} — {formatCurrency(draft.unitPrice * quantity, currencySymbol)}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
