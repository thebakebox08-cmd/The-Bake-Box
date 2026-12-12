import React, { useEffect, useMemo, useState } from 'react';
import { openWhatsAppCustomCakeInquiry } from '../bakeBoxLogic';
import type { CustomStudioSettings } from '../types/bakery';

interface CustomCakeStudioProps {
  config: CustomStudioSettings;
  onInquirySent: (waUrl: string) => void;
  onValidationError: (message: string) => void;
}

export function CustomCakeStudio({
  config,
  onInquirySent,
  onValidationError,
}: CustomCakeStudioProps) {
  const occasions = config.occasions.length > 0 ? config.occasions : ['Birthday'];
  const flavors = config.flavors.length > 0 ? config.flavors : ['Signature Flavor'];
  const sizes = config.sizes.length > 0 ? config.sizes : ['500g'];

  const minDateIso = useMemo(() => {
    const days = Math.max(0, Number(config.minNoticeDays) || 0);
    const d = new Date();
    d.setDate(d.getDate() + days);
    return d.toISOString().split('T')[0];
  }, [config.minNoticeDays]);

  const [selectedOccasion, setSelectedOccasion] = useState(occasions[0]);
  const [flavor, setFlavor] = useState(flavors[0]);
  const [size, setSize] = useState(sizes[0]);
  const [date, setDate] = useState(minDateIso);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (!occasions.includes(selectedOccasion)) setSelectedOccasion(occasions[0]);
  }, [occasions, selectedOccasion]);

  useEffect(() => {
    if (!flavors.includes(flavor)) setFlavor(flavors[0]);
  }, [flavors, flavor]);

  useEffect(() => {
    if (!sizes.includes(size)) setSize(sizes[0]);
  }, [sizes, size]);

  useEffect(() => {
    if (!date || date < minDateIso) setDate(minDateIso);
  }, [minDateIso, date]);

  if (config.enabled === false) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();

    // Validate before submitting
    const nameVal = name.trim();
    const phoneVal = phone.trim();
    if (!nameVal || nameVal.length < 2) {
      onValidationError('Please enter your name (at least 2 characters).');
      return;
    }
    if (!phoneVal || !/^[0-9+\s]+$/.test(phoneVal) || phoneVal.replace(/[+\s]/g, '').length < 7) {
      onValidationError('Please enter a valid phone number (at least 7 digits including country code).');
      return;
    }
    if (!date || date < minDateIso) {
      onValidationError('Please select a valid pickup/delivery date.');
      return;
    }

    const result = await openWhatsAppCustomCakeInquiry({
      occasion: selectedOccasion,
      flavor,
      size,
      date,
      name: nameVal,
      phone: phoneVal,
      notes: notes.trim(),
    });

    onInquirySent(result.url);
    setName('');
    setPhone('');
    setNotes('');
    setDate(minDateIso);
  }

  return (
    <section id="custom" className="py-10 sm:py-14 scroll-mt-20">
      <div className="rounded-[24px] bg-cream border border-espresso/[0.08] shadow-apple p-6 sm:p-9 lg:p-11 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-5 space-y-4">
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-cherry">
            {config.badge || 'Bespoke Celebrations'}
          </p>
          <h2 className="font-display-tight text-3xl sm:text-4xl text-espresso leading-tight">
            {config.heading || 'CUSTOM CAKE STUDIO'}
          </h2>
          <p className="text-sm text-cocoa leading-relaxed">{config.description}</p>

          <div className="pt-2 space-y-3">
            <div className="flex items-center gap-3.5 p-4 rounded-2xl bg-vanilla border border-espresso/[0.08]">
              <span className="w-11 h-11 rounded-xl bg-biscuit/85 text-espresso flex items-center justify-center font-bold text-sm shrink-0 tabular-nums">
                {config.highlight1Badge || '24h'}
              </span>
              <div>
                <p className="text-sm font-bold text-espresso">
                  {config.highlight1Title || 'Minimum Notice'}
                </p>
                <p className="text-xs text-cocoa">{config.highlight1Sub}</p>
              </div>
            </div>
            <div className="flex items-center gap-3.5 p-4 rounded-2xl bg-vanilla border border-espresso/[0.08]">
              <span className="w-11 h-11 rounded-xl bg-biscuit/85 text-espresso flex items-center justify-center font-bold text-sm shrink-0 tabular-nums">
                {config.highlight2Badge || '100%'}
              </span>
              <div>
                <p className="text-sm font-bold text-espresso">
                  {config.highlight2Title || 'Eggless Available'}
                </p>
                <p className="text-xs text-cocoa">{config.highlight2Sub}</p>
              </div>
            </div>
          </div>
        </div>

        <form id="customCakeForm" onSubmit={handleSubmit} className="lg:col-span-7 space-y-4">
          <div>
            <span className="block text-xs font-bold uppercase tracking-[0.12em] text-cocoa mb-2">
              Occasion
            </span>
            <div className="flex flex-wrap gap-2">
              {occasions.map((occ) => {
                const active = occ === selectedOccasion;
                return (
                  <button
                    key={occ}
                    type="button"
                    onClick={() => setSelectedOccasion(occ)}
                    className={`px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold border transition-colors ${
                      active
                        ? 'border-cherry bg-cherry text-vanilla'
                        : 'border-espresso/12 bg-vanilla/70 text-espresso hover:bg-vanilla'
                    }`}
                  >
                    {occ}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="customFlavor"
                className="block text-xs font-bold uppercase tracking-[0.12em] text-cocoa mb-2"
              >
                Preferred Flavor
              </label>
              <select
                id="customFlavor"
                value={flavor}
                onChange={(e) => setFlavor(e.target.value)}
                className="w-full rounded-xl bg-vanilla/85 border border-espresso/12 px-4 py-3 text-sm font-medium text-espresso focus:outline-none focus:ring-2 focus:ring-cherry/40"
              >
                {flavors.map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label
                htmlFor="customSize"
                className="block text-xs font-bold uppercase tracking-[0.12em] text-cocoa mb-2"
              >
                Cake Size
              </label>
              <select
                id="customSize"
                value={size}
                onChange={(e) => setSize(e.target.value)}
                className="w-full rounded-xl bg-vanilla/85 border border-espresso/12 px-4 py-3 text-sm font-medium text-espresso focus:outline-none focus:ring-2 focus:ring-cherry/40"
              >
                {sizes.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="customDate"
                className="block text-xs font-bold uppercase tracking-[0.12em] text-cocoa mb-2"
              >
                Pickup / Delivery Date
              </label>
              <input
                id="customDate"
                type="date"
                required
                min={minDateIso}
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full rounded-xl bg-vanilla/85 border border-espresso/12 px-4 py-3 text-sm font-medium text-espresso focus:outline-none focus:ring-2 focus:ring-cherry/40"
              />
            </div>
            <div>
              <label
                htmlFor="customName"
                className="block text-xs font-bold uppercase tracking-[0.12em] text-cocoa mb-2"
              >
                Your Name
              </label>
              <input
                id="customName"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Ananya"
                className="w-full rounded-xl bg-vanilla/85 border border-espresso/12 px-4 py-3 text-sm font-medium text-espresso placeholder:text-cocoa/60 focus:outline-none focus:ring-2 focus:ring-cherry/40"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="customPhone"
              className="block text-xs font-bold uppercase tracking-[0.12em] text-cocoa mb-2"
            >
              Phone / WhatsApp Number
            </label>
            <input
              id="customPhone"
              type="tel"
              required
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="e.g., +91 xxxxx xxxxx"
              className="w-full rounded-xl bg-vanilla/85 border border-espresso/12 px-4 py-3 text-sm font-medium text-espresso placeholder:text-cocoa/60 focus:outline-none focus:ring-2 focus:ring-cherry/40"
            />
          </div>

          <div>
            <label
              htmlFor="customNotes"
              className="block text-xs font-bold uppercase tracking-[0.12em] text-cocoa mb-2"
            >
              Custom Design Notes &amp; Message
            </label>
            <textarea
              id="customNotes"
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={config.notesPlaceholder}
              className="w-full rounded-xl bg-vanilla/85 border border-espresso/12 px-4 py-3 text-sm font-medium text-espresso placeholder:text-cocoa/60 focus:outline-none focus:ring-2 focus:ring-cherry/40 resize-none"
            />
          </div>

          <button
            id="customSubmitBtn"
            type="submit"
            className="w-full py-3.5 px-6 rounded-lg bg-cherry hover:bg-cherry-dark text-vanilla text-sm sm:text-base font-semibold shadow-sm transition-colors"
          >
            {config.submitButtonText || 'Send Custom Cake Inquiry on WhatsApp'}
          </button>
        </form>
      </div>
    </section>
  );
}
