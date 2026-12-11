import { Lock } from 'lucide-react';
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

      <footer className="mt-8 border-t border-espresso/10 bg-biscuit/45 pb-20 md:pb-8">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div>
            <span className="font-display-tight text-xl text-espresso">THE BAKE BOX</span>
            <p className="text-xs text-espresso/80 mt-2.5 max-w-sm leading-relaxed">
              Handcrafted artisanal cakes &amp; dessert boxes. {storeSettings.storeHours} ·{' '}
              {storeSettings.storeLocation}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-6 text-sm font-semibold text-espresso">
            <a href="#home" className="hover:text-cherry transition-colors">
              Home
            </a>
            <a href="#menu" className="hover:text-cherry transition-colors">
              Menu
            </a>
            <a href="#custom" className="hover:text-cherry transition-colors">
              Custom Cakes
            </a>
            <a href="#craft" className="hover:text-cherry transition-colors">
              Our Craft
            </a>
            <button
              type="button"
              onClick={onOpenAdmin}
              className="hover:text-cherry transition-colors inline-flex items-center gap-1.5"
            >
              <Lock className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Admin</span>
            </button>
          </div>
        </div>
      </footer>
    </>
  );
}
