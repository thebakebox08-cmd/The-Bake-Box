import { Instagram, Facebook, Lock } from 'lucide-react';
import type { StoreSettings } from '../types/bakery';

interface CraftAndFooterProps {
  storeSettings: StoreSettings;
  onOpenAdmin: () => void;
}

const CRAFT_PILLARS = [
  {
    index: '01. Ingredients',
    title: 'Real Couverture & Butter',
    body: 'Zero compound chocolate, zero artificial premixes—only pure dairy cream, cultured butter, and single-origin cocoa.',
  },
  {
    index: '02. Freshness',
    title: 'Baked to Order Daily',
    body: 'Every cake is layered and frosted fresh in small morning batches so the sponge arrives cloud-soft.',
  },
  {
    index: '03. Packaging',
    title: 'Signature Keepsake Box',
    body: 'Insulated, gift-ready boxes engineered to keep delicate frostings intact from our kitchen to your table.',
  },
];

const FAQS = [
  {
    q: 'Do you deliver cakes in Dibrugarh?',
    a: 'Yes. THE BAKE BOX offers same-day pickup and local delivery across Dibrugarh, Assam. Message us on WhatsApp to confirm delivery to your area.',
  },
  {
    q: 'How do I order a custom cake from THE BAKE BOX?',
    a: 'Use the Custom Cake Studio on this page to pick an occasion, flavour, size and reference photo. Submit the form and your inquiry opens directly in WhatsApp.',
  },
  {
    q: 'How much notice do you need for a custom cake?',
    a: 'We ask for a minimum of two days notice for custom celebration cakes. Bento cakes and daily menu items are usually available for same-day pickup.',
  },
  {
    q: 'Do you make eggless cakes?',
    a: 'Yes. Eggless versions are available for most signature cakes for a small additional charge. Select the eggless option in the Custom Cake Studio.',
  },
  {
    q: 'Where is THE BAKE BOX located?',
    a: 'THE BAKE BOX is in Borborua, near Dristi Opticals, Dibrugarh, Assam 786007. We are open daily from 10:00 AM to 9:00 PM.',
  },
];

export function CraftAndFooter({ storeSettings, onOpenAdmin }: CraftAndFooterProps) {
  return (
    <>
      <section id="craft" className="py-10 sm:py-14 scroll-mt-20">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {CRAFT_PILLARS.map((pillar) => (
            <div
              key={pillar.index}
              className="bento-tile rounded-[24px] bg-cream p-6 shadow-apple"
            >
              <span className="text-xs font-bold text-cherry">{pillar.index}</span>
              <h3 className="font-display-tight text-xl text-espresso mt-2">{pillar.title}</h3>
              <p className="text-xs sm:text-sm text-cocoa mt-2 leading-relaxed">{pillar.body}</p>
            </div>
          ))}
        </div>
      </section>

      <section id="faq" className="py-10 sm:py-14 scroll-mt-20">
        <h2 className="text-center font-display-tight text-2xl sm:text-3xl text-espresso">
          Cake delivery &amp; custom orders in Dibrugarh
        </h2>
        <p className="text-center text-sm text-cocoa mt-2 max-w-2xl leading-relaxed">
          Answers to the questions we get most often from customers across Dibrugarh, Assam.
        </p>
        <div className="mt-6 space-y-3">
          {FAQS.map((faq) => (
            <details
              key={faq.q}
              className="bento-tile rounded-[18px] bg-cream p-5 shadow-apple"
            >
              <summary className="cursor-pointer flex min-h-[44px] items-center text-sm sm:text-base font-bold text-espresso">
                {faq.q}
              </summary>
              <p className="text-xs sm:text-sm text-cocoa mt-3 leading-relaxed">{faq.a}</p>
            </details>
          ))}
        </div>
      </section>

      <section id="contact" className="text-center py-8 sm:py-10 scroll-mt-20">
        <h2 className="text-center font-display-tight text-2xl sm:text-3xl text-espresso">Visit or contact us</h2>
        <address className="text-center text-sm text-cocoa mt-3 leading-relaxed">
          <strong className="text-espresso">THE BAKE BOX</strong>
          <br />
          Borborua, near Dristi Opticals
          <br />
          Dibrugarh, Assam 786007, India
          <br />
          Open daily {storeSettings.storeHours}
          <br />
          <a
            href={`https://wa.me/${(storeSettings.whatsappNumber || '918822102434').replace(/\D/g, '')}`}
            className="text-cherry font-semibold hover:underline"
            target="_blank"
            rel="noopener noreferrer"
          >
            Chat with us on WhatsApp
          </a>
        </address>
      </section>

      <footer className="mt-8 border-t border-espresso/10 bg-biscuit/45 pb-20 md:pb-8">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10">
          <div className="flex flex-col md:flex-row items-start justify-between gap-6">
            <div>
              <span className="font-display-tight text-xl text-espresso">THE BAKE BOX</span>
              <p className="text-xs text-espresso/80 mt-2.5 max-w-sm leading-relaxed">
                Handcrafted artisanal cakes &amp; dessert boxes. {storeSettings.storeHours} ·{' '}
                {storeSettings.storeLocation}
              </p>
              <p className="text-xs text-espresso/70 mt-1.5 max-w-sm leading-relaxed">
                Borborua, near Dristi Opticals, Dibrugarh, Assam 786007
              </p>
            </div>

            <nav className="flex flex-wrap items-center gap-6 text-sm font-semibold text-espresso">
              <a href="#home" className="hover:text-cherry transition-colors inline-flex min-h-[44px] items-center">
                Home
              </a>
              <a href="#menu" className="hover:text-cherry transition-colors inline-flex min-h-[44px] items-center">
                Menu
              </a>
              <a href="#custom" className="hover:text-cherry transition-colors inline-flex min-h-[44px] items-center">
                Custom Cakes
              </a>
              <a href="#faq" className="hover:text-cherry transition-colors inline-flex min-h-[44px] items-center">
                FAQ
              </a>
              <a href="#contact" className="hover:text-cherry transition-colors inline-flex min-h-[44px] items-center">
                Contact
              </a>
              {storeSettings.instagramUrl && (
                <a
                  href={storeSettings.instagramUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-cherry transition-colors inline-flex min-h-[44px] items-center gap-1.5"
                >
                  <Instagram className="w-3.5 h-3.5" aria-hidden="true" /> Instagram
                </a>
              )}
              {storeSettings.facebookUrl && (
                <a
                  href={storeSettings.facebookUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-cherry transition-colors inline-flex min-h-[44px] items-center gap-1.5"
                >
                  <Facebook className="w-3.5 h-3.5" aria-hidden="true" /> Facebook
                </a>
              )}
              <button
                type="button"
                onClick={onOpenAdmin}
                className="hover:text-cherry transition-colors inline-flex min-h-[44px] items-center gap-1.5"
              >
                <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Admin</span>
              </button>
            </nav>
          </div>

          <div className="mt-8 grid grid-cols-1 md:grid-cols-2 gap-4">
            <details className="rounded-[16px] bg-cream/70 p-4">
              <summary className="cursor-pointer flex min-h-[44px] items-center text-xs font-bold text-espresso">Privacy</summary>
              <p className="text-xs text-cocoa mt-2 leading-relaxed">
                We collect only the name, phone number and delivery details you submit with an
                order, and use them solely to prepare and deliver that order. We never sell or
                share your data. Photos you upload are used only to match your cake design. To have
                your details removed, message us on WhatsApp.
              </p>
            </details>
            <details className="rounded-[16px] bg-cream/70 p-4">
              <summary className="cursor-pointer flex min-h-[44px] items-center text-xs font-bold text-espresso">
                Terms &amp; conditions
              </summary>
              <p className="text-xs text-cocoa mt-2 leading-relaxed">
                Custom cake orders require at least two days notice. Prices shown are per cake and
                may vary with size, flavour and design. Eggless versions carry a small additional
                charge. Orders are confirmed only when we reply on WhatsApp. Delivery is available
                within Dibrugarh, Assam 786007.
              </p>
            </details>
          </div>
        </div>
      </footer>
    </>
  );
}
