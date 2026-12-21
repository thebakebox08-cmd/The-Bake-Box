import { useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { CustomStudioSettings, PricedOption } from '../../types/bakery';
import { saveStudioSettings } from '../../lib/adminApi';
import type { ToastTone } from '../ToastBanner';
import { getErrorMessage } from './adminUtils';

type OptionGroup = 'cakeFlavours' | 'cakeWeights' | 'cakeToppings';

const GROUP_TABS: { id: OptionGroup | 'eggless'; label: string }[] = [
  { id: 'cakeFlavours', label: 'Cake Flavours' },
  { id: 'cakeWeights', label: 'Sizes & Weights' },
  { id: 'cakeToppings', label: 'Toppings & Cream' },
  { id: 'eggless', label: 'Eggless Option' },
];

interface PricingViewProps {
  customizations: CustomStudioSettings;
  currencySymbol: string;
  onRefresh: () => Promise<void>;
  showToast: (message: string, tone?: ToastTone) => void;
}

export function PricingView({
  customizations,
  currencySymbol,
  onRefresh,
  showToast,
}: PricingViewProps) {
  const [draft, setDraft] = useState<CustomStudioSettings>(customizations);
  const [dirty, setDirty] = useState(false);
  const [activeGroup, setActiveGroup] = useState<OptionGroup | 'eggless'>('cakeFlavours');
  const [newName, setNewName] = useState('');
  const [newPrice, setNewPrice] = useState('0');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!dirty) setDraft(customizations);
  }, [customizations, dirty]);

  const updateOptions = (group: OptionGroup, options: PricedOption[]) => {
    setDirty(true);
    setDraft((prev) => ({ ...prev, [group]: options }));
  };

  const handleAddOption = (event: React.FormEvent) => {
    event.preventDefault();
    if (activeGroup === 'eggless' || !newName.trim()) return;
    updateOptions(activeGroup, [
      ...draft[activeGroup],
      {
        id: `${activeGroup}-${Date.now()}`,
        name: newName.trim(),
        price: Math.max(0, Number(newPrice) || 0),
        active: true,
      },
    ]);
    setNewName('');
    setNewPrice('0');
  };

  const handleSave = async () => {
    setBusy(true);
    try {
      await saveStudioSettings({
        cakeFlavours: draft.cakeFlavours,
        cakeWeights: draft.cakeWeights,
        cakeToppings: draft.cakeToppings,
        egglessEnabled: draft.egglessEnabled,
        egglessPrice: Math.max(0, Number(draft.egglessPrice) || 0),
      });
      await onRefresh();
      setDirty(false);
      showToast('All changes saved', 'success');
    } catch (error) {
      showToast(getErrorMessage(error, 'Could not save the pricing.'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const options = activeGroup === 'eggless' ? [] : draft[activeGroup];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-heading text-2xl font-extrabold text-[#3D1F16]">
            Custom Cake Pricing &amp; Options
          </h1>
          <p className="text-sm text-[#6B5E55]">
            Changes here appear in the customer Custom Cake Builder after saving.
          </p>
        </div>
        <button
          type="button"
          onClick={handleSave}
          disabled={busy}
          className="px-6 py-2.5 rounded-full bg-[#6E4A3A] hover:bg-[#4A251B] text-[#F9F6F1] text-xs font-bold uppercase tracking-wider shadow-sm disabled:opacity-60"
        >
          {busy ? 'Saving...' : 'Save Changes'}
        </button>
      </div>

      <div className="flex flex-wrap gap-2">
        {GROUP_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveGroup(tab.id)}
            aria-pressed={activeGroup === tab.id}
            className={`px-4 py-2 rounded-full text-xs font-bold uppercase tracking-wider transition-colors ${
              activeGroup === tab.id
                ? 'bg-[#6E4A3A] text-[#F9F6F1]'
                : 'bg-[#F9F6F1] text-[#5C4A3E] border border-[#E2D7C8]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {activeGroup === 'eggless' ? (
        <div className="bg-[#F9F6F1] border border-[#E2D7C8] rounded-xl p-6 max-w-lg space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="font-heading font-bold text-[#3D1F16]">Offer Eggless Preparation</h2>
              <p className="text-xs text-[#6B5E55]">
                Allow customers to toggle 100% eggless on custom cakes.
              </p>
            </div>
            <input
              type="checkbox"
              checked={draft.egglessEnabled}
              onChange={(event) => {
                setDirty(true);
                setDraft((prev) => ({ ...prev, egglessEnabled: event.target.checked }));
              }}
              aria-label="Offer eggless preparation"
              className="w-5 h-5 accent-[#6E4A3A]"
            />
          </div>

          <div>
            <label
              htmlFor="eggless-price"
              className="block text-xs font-bold text-[#5C4A3E] mb-1"
            >
              Additional Charge ({currencySymbol}) — set 0 for complimentary
            </label>
            <input
              id="eggless-price"
              type="number"
              min="0"
              value={draft.egglessPrice}
              onChange={(event) => {
                setDirty(true);
                setDraft((prev) => ({ ...prev, egglessPrice: Number(event.target.value) || 0 }));
              }}
              className="w-full px-4 py-2 rounded-xl bg-white border border-[#DFD3C3] text-sm tabular-nums"
            />
          </div>
        </div>
      ) : (
        <div className="bg-[#F9F6F1] border border-[#E2D7C8] rounded-xl p-5 space-y-5">
          <form onSubmit={handleAddOption} className="flex flex-col sm:flex-row gap-3">
            <label className="sr-only" htmlFor="option-name">
              New option name
            </label>
            <input
              id="option-name"
              type="text"
              value={newName}
              onChange={(event) => setNewName(event.target.value)}
              maxLength={80}
              placeholder="Add a new option…"
              className="flex-1 px-4 py-2 rounded-xl bg-white border border-[#DFD3C3] text-sm"
            />
            <label className="sr-only" htmlFor="option-price">
              Option price
            </label>
            <input
              id="option-price"
              type="number"
              min="0"
              value={newPrice}
              onChange={(event) => setNewPrice(event.target.value)}
              className="sm:w-32 px-4 py-2 rounded-xl bg-white border border-[#DFD3C3] text-sm tabular-nums"
            />
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 px-5 py-2 rounded-full bg-[#6E4A3A] text-[#F9F6F1] text-xs font-bold uppercase tracking-wider"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Add Option</span>
            </button>
          </form>

          <div className="divide-y divide-[#E5DACB]">
            {options.length === 0 && (
              <p className="py-3 text-xs text-[#6B5E55]">No options yet. Add one above.</p>
            )}
            {options.map((option) => (
              <div
                key={option.id}
                className="py-3 flex flex-wrap items-center justify-between gap-3"
              >
                <span className="text-sm font-semibold text-[#3D1F16]">{option.name}</span>
                <div className="flex items-center gap-2.5">
                  <div className="flex items-center gap-1 bg-white border border-[#DFD3C3] rounded-lg px-2 py-1">
                    <span className="text-xs text-[#6B5E55]">{currencySymbol}</span>
                    <label className="sr-only" htmlFor={`price-${option.id}`}>
                      Price for {option.name}
                    </label>
                    <input
                      id={`price-${option.id}`}
                      type="number"
                      min="0"
                      value={option.price}
                      onChange={(event) =>
                        updateOptions(
                          activeGroup,
                          options.map((entry) =>
                            entry.id === option.id
                              ? { ...entry, price: Math.max(0, Number(event.target.value) || 0) }
                              : entry
                          )
                        )
                      }
                      className="w-16 text-xs font-bold text-[#3D1F16] focus:outline-none tabular-nums"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      updateOptions(
                        activeGroup,
                        options.map((entry) =>
                          entry.id === option.id ? { ...entry, active: !entry.active } : entry
                        )
                      )
                    }
                    className={`px-3 py-1 rounded-full text-xs font-bold border ${
                      option.active
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                        : 'bg-stone-200 text-stone-600 border-stone-300'
                    }`}
                  >
                    {option.active ? 'Active' : 'Disabled'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updateOptions(
                        activeGroup,
                        options.filter((entry) => entry.id !== option.id)
                      )
                    }
                    className="p-1.5 rounded-full hover:bg-red-100 text-[#6B5E55] hover:text-red-700"
                    aria-label={`Remove ${option.name}`}
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
