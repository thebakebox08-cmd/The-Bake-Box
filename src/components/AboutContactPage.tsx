import { useState } from 'react';
import { ChevronDown, Clock, ExternalLink, MapPin, Phone, Store, Truck } from 'lucide-react';
import type { StoreSettings } from '../types/bakery';
import { RequestWhatsAppButton } from './RequestWhatsAppButton';

interface AboutContactPageProps {
  settings: StoreSettings;
}

const FAQS = [
  {
    q: 'How far in advance should I order a custom cake?',
    a: 'At least 24 hours ahead for standard custom cakes; 2–3 days for multi-tier or intricate designs.',
  },
  {
    q: 'Are all cakes available eggless?',
    a: 'Yes — every signature and custom cake can be prepared 100% eggless on request.',
  },
  {
    q: 'How do I confirm my order?',
    a: 'Submit your box or custom cake to generate your bill, then tap Send to WhatsApp to confirm with our kitchen.',
  },
];

export function AboutContactPage({ settings }: AboutContactPageProps) {
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  return (
    <section className="mx-auto max-w-4xl space-y-6 px-4 py-6 sm:px-6 sm:py-10">
      <div>
        <p className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-[#8C6D58]">
          Studio Info
        </p>
        <h1 className="mt-1 font-heading text-2xl font-extrabold tracking-tight text-[#120D0B] sm:text-3xl">
          Pickup, Delivery &amp; Hours
        </h1>
      </div>

      {/* Pickup & Delivery */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="border border-[#E2D7C8] bg-[#F9F6F1] p-5 space-y-2">
          <div className="flex items-center gap-2 text-[#120D0B]">
            <Store className="h-4 w-4 text-[#6E4A3A]" aria-hidden="true" />
            <h2 className="font-heading text-base font-bold">Store Pickup</h2>
          </div>
          <p className="text-xs leading-relaxed text-[#5C4A3E]">{settings.pickupInfo}</p>
        </div>

        <div className="border border-[#E2D7C8] bg-[#F9F6F1] p-5 space-y-2">
          <div className="flex items-center gap-2 text-[#120D0B]">
            <Truck className="h-4 w-4 text-[#6E4A3A]" aria-hidden="true" />
            <h2 className="font-heading text-base font-bold">Local Delivery</h2>
          </div>
          <p className="text-xs leading-relaxed text-[#5C4A3E]">{settings.deliveryInfo}</p>
        </div>
      </div>

      {/* Hours, Location & WhatsApp */}
      <div className="border border-[#E2D7C8] bg-[#F9F6F1] p-5 space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 text-xs text-[#5C4A3E]">
          <div className="flex items-start gap-2.5">
            <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#6E4A3A]" aria-hidden="true" />
            <div>
              <p className="font-bold text-[#120D0B]">Location</p>
              <address className="not-italic">{settings.address}</address>
            </div>
          </div>
          <div className="flex items-start gap-2.5">
            <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[#6E4A3A]" aria-hidden="true" />
            <div>
              <p className="font-bold text-[#120D0B]">Hours</p>
              <p>{settings.storeHours}</p>
            </div>
          </div>
          <div className="flex items-start gap-2.5">
            <Phone className="mt-0.5 h-4 w-4 shrink-0 text-[#6E4A3A]" aria-hidden="true" />
            <div>
              <p className="font-bold text-[#120D0B]">Phone</p>
              <p>{settings.phoneDisplay}</p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 border-t border-[#E5DACB] pt-4">
          <RequestWhatsAppButton
            message="Hi THE BAKE BOX, I have a quick question."
            className="inline-flex min-h-10 items-center justify-center gap-2 bg-[#25D366] px-4 py-2 text-[11px] font-bold uppercase tracking-[0.08em] text-[#111111] hover:bg-[#1FB858]"
          >
            Message on WhatsApp
          </RequestWhatsAppButton>
          {settings.mapUrl && (
            <a
              href={settings.mapUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-10 items-center gap-1.5 border border-[#E2D7C8] bg-white px-4 py-2 text-[11px] font-bold uppercase tracking-[0.08em] text-[#120D0B] hover:bg-[#EFE8DE]"
            >
              <span>Open Maps</span>
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          )}
        </div>
      </div>

      {/* Compact Tap-to-Open FAQ */}
      <div className="border border-[#E2D7C8] bg-[#F9F6F1]">
        <div className="border-b border-[#E5DACB] px-5 py-3">
          <h2 className="font-mono text-[11px] font-bold uppercase tracking-[0.16em] text-[#8C6D58]">
            Quick FAQ
          </h2>
        </div>
        <div className="divide-y divide-[#E5DACB]">
          {FAQS.map((item, idx) => {
            const isOpen = openFaq === idx;
            return (
              <div key={item.q}>
                <button
                  type="button"
                  onClick={() => setOpenFaq(isOpen ? null : idx)}
                  aria-expanded={isOpen}
                  className="flex w-full items-center justify-between gap-3 px-5 py-3.5 text-left text-xs font-bold text-[#120D0B] hover:bg-[#EFE8DE]/50"
                >
                  <span>{item.q}</span>
                  <ChevronDown
                    className={`h-4 w-4 shrink-0 text-[#6E4A3A] transition-transform ${
                      isOpen ? 'rotate-180' : ''
                    }`}
                    aria-hidden="true"
                  />
                </button>
                {isOpen && (
                  <p className="px-5 pb-4 text-xs leading-relaxed text-[#5C4A3E]">{item.a}</p>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
