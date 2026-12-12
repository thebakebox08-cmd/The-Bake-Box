import { ArrowRight } from 'lucide-react';
import { formatCurrency, getStartingPrice } from '../bakeBoxLogic';
import { HERO_CAKE_IMAGE } from '../data/defaults';
import type { Product, StoreSettings } from '../types/bakery';
import { ProductImage } from './ProductImage';

interface HeroBentoProps {
  featuredProduct: Product | null;
  storeSettings: StoreSettings;
  onSelectProduct: (product: Product) => void;
}

export function HeroBento({ featuredProduct, storeSettings, onSelectProduct }: HeroBentoProps) {
  const startPrice = featuredProduct ? getStartingPrice(featuredProduct) : 0;
  const isOos = featuredProduct ? featuredProduct.isAvailable === false : false;

  return (
    <section id="home" className="pt-6 sm:pt-10 pb-10 sm:pb-14">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Dominant Hero Bento (Span 8) */}
        <div className="bento-tile lg:col-span-8 rounded-[24px] bg-biscuit/75 p-6 sm:p-10 flex flex-col justify-between relative overflow-hidden shadow-apple min-h-[380px] sm:min-h-[430px]">
          <div className="relative z-10 max-w-lg">
            <p className="text-xs font-bold tracking-[0.12em] uppercase text-espresso/80 mb-4">
              Artisanal Bakery · Dibrugarh, Assam · Baked Daily
            </p>
            <h1 className="font-display-tight text-espresso leading-[0.98] text-[clamp(2.25rem,4.5vw,3.5rem)] [text-wrap:balance]">
              ARTISANAL CAKES &amp; PASTRIES WORTH THE BOX.
            </h1>
            <p className="mt-4 text-sm sm:text-base text-espresso/85 leading-relaxed max-w-md font-medium">
              Handcrafted layer cakes, bento boxes, and freshly baked pastries made with Belgian
              couverture chocolate and real Madagascar vanilla. Baked fresh daily and delivered
              across Dibrugarh, Assam.
            </p>
          </div>

          <div className="relative z-10 mt-8 flex flex-wrap items-center gap-3">
            <a
              href="#menu"
              className="inline-flex items-center justify-center gap-2 bg-cherry hover:bg-cherry-dark text-vanilla text-sm sm:text-base font-semibold px-6 py-3 rounded-lg shadow-sm transition-colors whitespace-nowrap shrink-0"
            >
              <span>Explore the Menu</span>
            </a>
            <a
              href="#custom"
              className="inline-flex items-center justify-center gap-2 bg-cream/90 hover:bg-cream text-espresso text-sm sm:text-base font-semibold px-6 py-3 rounded-lg border border-espresso/12 transition-colors whitespace-nowrap shrink-0"
            >
              <span>Custom Cake Studio</span>
            </a>
          </div>

          {/* Studio Hero Cake Cutout */}
          <div className="hidden sm:block absolute -right-10 -bottom-10 w-64 lg:w-72 h-64 lg:h-72 rounded-full overflow-hidden border-[8px] border-cream/85 shadow-2xl pointer-events-none">
            <ProductImage
              src={HERO_CAKE_IMAGE}
              alt="Signature Belgian Dark Chocolate Truffle Layer Cake"
              className="w-full h-full object-cover"
              loading="eager"
              fetchPriority="high"
            />
          </div>
        </div>

        {/* Right Column Stack (Span 4) */}
        <div className="lg:col-span-4 flex flex-col gap-5">
          {/* Dynamic Featured Bake Quick-Tap Tile */}
          <div className="bento-tile rounded-[24px] bg-cream p-5 flex-1 shadow-apple flex flex-col justify-between">
            {featuredProduct ? (
              <button
                type="button"
                onClick={() => onSelectProduct(featuredProduct)}
                className="text-left w-full h-full flex flex-col justify-between group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cherry/40 rounded-xl"
              >
                <div className="flex items-start justify-between gap-3 w-full">
                  <div className="min-w-0">
                    <span className="block text-xs font-semibold text-cherry">
                      {featuredProduct.isFeatured ? 'Featured Bake' : 'House Favorite'}
                    </span>
                    <h2 className="font-display-tight text-xl text-espresso mt-1 leading-tight group-hover:text-cherry transition-colors">
                      {featuredProduct.name}
                    </h2>
                    <p className="text-xs text-cocoa mt-1.5 line-clamp-2 leading-relaxed">
                      {featuredProduct.flavorNote || featuredProduct.description}
                    </p>
                  </div>
                  <div className="w-16 h-16 rounded-2xl overflow-hidden shrink-0 border border-espresso/10 bg-biscuit/40">
                    <ProductImage
                      src={featuredProduct.image}
                      alt={featuredProduct.name}
                      className="w-full h-full object-cover"
                    />
                  </div>
                </div>
                <div className="mt-4 pt-3 border-t border-espresso/[0.08] flex items-center justify-between w-full">
                  <span className="font-display-tight text-lg text-espresso tabular-nums">
                    {formatCurrency(startPrice, storeSettings.currencySymbol)}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 text-xs font-bold ${
                      isOos ? 'text-cocoa' : 'text-cherry'
                    }`}
                  >
                    <span>{isOos ? 'Out of Stock' : 'Quick Order'}</span>
                    {!isOos && <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />}
                  </span>
                </div>
              </button>
            ) : (
              <div>
                <span className="text-xs font-semibold text-cherry">Featured Bake</span>
                <h2 className="font-display-tight text-xl text-espresso mt-1">
                  Fresh Bakes Coming Soon
                </h2>
                <p className="text-xs text-cocoa mt-1">Check back shortly for today’s menu.</p>
              </div>
            )}
          </div>

          {/* Store Hours & Pickup Tile */}
          <div className="bento-tile rounded-[24px] bg-cream p-5 shadow-apple">
            <div className="flex items-center justify-between gap-2 text-xs font-semibold">
              <span className="text-espresso">Baking Now · Fresh Batches</span>
              <span className="text-cocoa">Open Daily</span>
            </div>
            <p id="heroStoreHours" className="mt-3 font-display-tight text-lg text-espresso tabular-nums">
              {storeSettings.storeHours || '10:00 AM – 9:00 PM'}
            </p>
            <p id="heroStoreLocation" className="text-xs text-cocoa mt-1">
              {storeSettings.storeLocation || 'Same-Day Pickup & Local Delivery'}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
