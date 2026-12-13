import { useMemo, useRef } from 'react';
import { ArrowRight, Clock, MapPin, MessageCircle, Sparkles } from 'lucide-react';
import type { CartItem, Category, Product, StoreSettings } from '../types/bakery';
import { useAutoRotateRail } from '../hooks/useAutoRotateRail';
import { BakeryEmblem, BakeryImage } from './Brand';
import { ProductCard } from './ProductCard';
import { RequestWhatsAppButton } from './RequestWhatsAppButton';

interface HomePageProps {
  settings: StoreSettings;
  categories: Category[];
  products: Product[];
  cart: CartItem[];
  isPaused?: boolean;
  onSelectProduct: (product: Product) => void;
}

export function HomePage({
  settings,
  categories,
  products,
  cart,
  isPaused = false,
  onSelectProduct,
}: HomePageProps) {
  const featuredProducts = useMemo(
    () => products.filter((p) => p.isVisibleInMenu !== false && p.isFeatured).slice(0, 6),
    [products]
  );

  const heroTitleLines = (settings.heroTitle || 'Freshly Baked,\nJust for You!').split('\n');
  const whyUsRailRef = useRef<HTMLDivElement>(null);
  const popularRailRef = useRef<HTMLDivElement>(null);

  const whyUsAuto = useAutoRotateRail(whyUsRailRef, {
    staggerIndex: 0,
    paused: isPaused,
  });
  const popularAuto = useAutoRotateRail(popularRailRef, {
    staggerIndex: 1,
    paused: isPaused,
  });

  return (
    <div id="home" className="scroll-mt-20">
      {/* 1. FLAT-LAY HERO BANNER WITH CENTERED CREAM EDITORIAL BOX */}
      <section className="relative w-full min-h-[260px] sm:min-h-[420px] flex items-center justify-center overflow-hidden border-b border-[#E2D7C8] py-3 sm:py-8">
        <BakeryImage
          src={settings.heroImage}
          alt="Freshly Baked Spread"
          eager
          className="absolute inset-0 w-full h-full object-cover object-center"
        />
        <div className="absolute inset-0 bg-[#3D1F16]/25" />

        <div className="relative z-10 max-w-xl w-[92%] sm:w-full mx-auto bg-[#F9F6F1]/95 backdrop-blur-sm px-4 sm:px-12 py-3 sm:py-8 text-center shadow-xl border border-[#E2D7C8]/80">
          <p className="text-[10px] sm:text-[11px] font-bold tracking-[0.22em] uppercase text-[#8C6D58] mb-2 sm:mb-3">
            {settings.heroEyebrow}
          </p>
          <h1 className="font-heading text-2xl sm:text-5xl font-extrabold text-[#3D1F16] tracking-tight leading-[1.12] mb-3 sm:mb-4">
            {heroTitleLines.map((line, i) => (
              <span key={i} className="block">
                {line}
              </span>
            ))}
          </h1>
          <p className="text-xs sm:text-base text-[#6B5E55] leading-relaxed max-w-md mx-auto mb-5 sm:mb-7">
            {settings.heroSubtitle}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2.5 sm:gap-3">
            <a
              href="#menu"
              className="px-6 sm:px-8 py-2.5 sm:py-3 rounded-full bg-[#6E4A3A] hover:bg-[#4A251B] text-[#F9F6F1] text-[11px] sm:text-xs font-bold tracking-[0.12em] uppercase transition-colors shadow-sm"
            >
              Explore Menu
            </a>
            <a
              href="#custom"
              className="px-5 sm:px-7 py-2.5 sm:py-3 rounded-full border border-[#6E4A3A] text-[#4A251B] hover:bg-[#EFE8DE] text-[11px] sm:text-xs font-bold tracking-[0.12em] uppercase transition-colors"
            >
              Custom Cake
            </a>
          </div>
        </div>
      </section>

      {/* 2. WHY CHOOSE US / FEATURED CATEGORIES */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 py-10 sm:py-16">
        <div className="text-center max-w-xl mx-auto mb-7 sm:mb-10">
          <BakeryEmblem />
          <h2 className="font-heading text-2xl sm:text-3xl font-extrabold text-[#3D1F16] tracking-tight mb-2">
            Why Choose Us?
          </h2>
          <p className="text-xs sm:text-sm text-[#6B5E55] leading-relaxed">
            Every creation at {settings.bakeryName} is baked fresh to order with real butter, rich
            chocolate, and authentic Indian flavours.
          </p>
        </div>

        <div
          ref={whyUsRailRef}
          {...whyUsAuto.railEvents}
          className="overflow-x-auto no-scrollbar pb-2 md:pb-0"
        >
          <div className="flex md:grid md:grid-cols-3 gap-4 sm:gap-6 w-max md:w-auto">
            {categories.slice(0, 3).map((cat) => (
              <div
                key={cat.id}
                className="w-[220px] sm:w-[250px] md:w-auto shrink-0 bg-[#F9F6F1] border border-[#E5DACB] flex flex-col overflow-hidden group transition-shadow hover:shadow-md"
              >
                <div className="aspect-[4/3] w-full overflow-hidden bg-[#E7DDD0]">
                  <BakeryImage
                    src={cat.image}
                    alt={cat.name}
                    className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                  />
                </div>
                <div className="p-4 sm:p-6 text-center flex-1 flex flex-col items-center justify-between">
                  <div>
                    <h3 className="font-heading text-base sm:text-lg font-bold text-[#3D1F16] mb-1.5">
                      {cat.name}
                    </h3>
                    <p className="text-xs sm:text-sm text-[#6B5E55] leading-relaxed mb-4 sm:mb-6 line-clamp-2">
                      {cat.description}
                    </p>
                  </div>
                  <a
                    href="#menu"
                    className="px-6 py-2 rounded-full bg-[#6E4A3A] hover:bg-[#4A251B] text-[#F9F6F1] text-[11px] font-bold tracking-[0.12em] uppercase transition-colors"
                  >
                    View Menu
                  </a>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 3. SPECIAL OFFER STRIP & POPULAR BAKES */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 pb-10 sm:pb-16 space-y-8">
        {settings.offerEnabled && (
          <div className="bg-[#F9F6F1] border border-[#DFD2C0] px-5 sm:px-8 py-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-full bg-[#EFE8DE] text-[#6E4A3A] flex items-center justify-center shrink-0 mt-0.5">
                <Sparkles className="w-4 h-4" aria-hidden="true" />
              </div>
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#8C6D58]">
                  {settings.offerTitle}
                </p>
                <p className="text-xs sm:text-sm font-medium text-[#3D1F16] mt-0.5">
                  {settings.offerText}
                </p>
              </div>
            </div>
            <a
              href="#custom"
              className="shrink-0 px-5 py-2 rounded-full bg-[#6E4A3A] hover:bg-[#4A251B] text-[#F9F6F1] text-[11px] font-bold uppercase tracking-wider transition-colors"
            >
              Claim Offer
            </a>
          </div>
        )}

        {featuredProducts.length > 0 && (
          <div className="space-y-4">
            <div className="flex items-end justify-between gap-4">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#8C6D58]">
                  Customer Favourites
                </p>
                <h2 className="font-heading text-xl sm:text-2xl font-extrabold text-[#3D1F16]">
                  Popular Bakes
                </h2>
              </div>
              <a
                href="#menu"
                className="inline-flex items-center gap-1 text-xs font-bold uppercase tracking-wider text-[#6E4A3A] hover:text-[#3D1F16]"
              >
                <span>Full Menu</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </a>
            </div>

            <div
              ref={popularRailRef}
              {...popularAuto.railEvents}
              className="overflow-x-auto no-scrollbar pb-2 md:pb-0"
            >
              <div className="flex md:grid md:grid-cols-3 gap-3.5 sm:gap-6 w-max md:w-auto">
                {featuredProducts.slice(0, 3).map((product) => (
                  <div key={product.id} className="w-[168px] sm:w-[200px] md:w-auto shrink-0">
                    <ProductCard
                      product={product}
                      compact
                      currencySymbol={settings.currencySymbol}
                      cartItem={cart.find((entry) => entry.productId === product.id)}
                      onAdd={() => {
                        popularAuto.pauseForCooldown();
                        onSelectProduct(product);
                      }}
                    />
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </section>

      {/* 4. VISIT US TODAY SPLIT BAND */}
      <section className="bg-[#F9F6F1] border-y border-[#E2D7C8] py-8 sm:py-14">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-5 space-y-4">
            <h2 className="font-heading text-2xl sm:text-3xl font-extrabold text-[#3D1F16] tracking-tight">
              Visit Us Today
            </h2>
            <p className="text-xs sm:text-sm text-[#6B5E55] leading-relaxed">
              {settings.pickupInfo}
            </p>
            <div className="space-y-2 text-xs sm:text-sm text-[#5C4A3E] pt-1">
              <p className="flex items-start gap-2">
                <MapPin className="w-4 h-4 text-[#6E4A3A] shrink-0 mt-0.5" aria-hidden="true" />
                <span>{settings.address}</span>
              </p>
              <p className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-[#6E4A3A] shrink-0" aria-hidden="true" />
                <span>{settings.storeHours}</span>
              </p>
            </div>
            <div className="pt-2 flex flex-wrap gap-3">
              <a
                href="#contact"
                className="px-7 py-2.5 rounded-full bg-[#6E4A3A] hover:bg-[#4A251B] text-[#F9F6F1] text-xs font-bold uppercase tracking-[0.12em] transition-colors"
              >
                Visit Us Today
              </a>
              <RequestWhatsAppButton
                message={`Hi ${settings.bakeryName}, I'd like to ask about today's fresh bakes.`}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full border border-[#6E4A3A] text-[#4A251B] hover:bg-[#EFE8DE] text-xs font-bold uppercase tracking-wider transition-colors"
              >
                <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
                <span>WhatsApp</span>
              </RequestWhatsAppButton>
            </div>
          </div>

          <div className="lg:col-span-7 grid grid-cols-2 gap-3 sm:gap-4">
            <div className="aspect-[4/3] overflow-hidden bg-[#E7DDD0]">
              <BakeryImage
                src="/src/assets/images/pastry_pistachio_tart_1796994986663.webp"
                alt="Freshly Glazed Pastries"
                className="w-full h-full object-cover"
              />
            </div>
            <div className="aspect-[4/3] overflow-hidden bg-[#E7DDD0]">
              <BakeryImage
                src="/src/assets/images/cake_cherry_vanilla_1796994987226.webp"
                alt="Handcrafted Chocolate Cake"
                className="w-full h-full object-cover"
              />
            </div>
          </div>
        </div>
      </section>

      {/* 5. BOTTOM GALLERY & EDITORIAL INFO */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 pt-8 sm:pt-12 pb-3">
        <div className="grid grid-cols-2 md:grid-cols-12 gap-3 sm:gap-4 mb-5">
          <div className="md:col-span-3 aspect-[4/3] md:aspect-auto md:h-60 overflow-hidden bg-[#E7DDD0]">
            <BakeryImage
              src="/src/assets/images/cake_biscoff_bento_1796994986995.webp"
              alt="Biscoff Bento Cake"
              className="w-full h-full object-cover"
            />
          </div>
          <div className="md:col-span-3 aspect-[4/3] md:aspect-auto md:h-60 overflow-hidden bg-[#E7DDD0]">
            <BakeryImage
              src="/src/assets/images/box_assorted_pastries_1796994987233.webp"
              alt="Golden Morning Bakes"
              className="w-full h-full object-cover"
            />
          </div>
          <div className="col-span-2 md:col-span-6 aspect-[16/9] md:aspect-auto md:h-60 overflow-hidden bg-[#E7DDD0]">
            <BakeryImage
              src={settings.heroImage}
              alt="Signature Celebration Cake"
              className="w-full h-full object-cover"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 bg-[#F9F6F1] border border-[#E5DACB] p-6 sm:p-8">
          <div>
            <h3 className="font-heading text-base font-bold text-[#3D1F16] mb-1.5">
              Custom Celebration Baking
            </h3>
            <p className="text-xs sm:text-sm text-[#6B5E55] leading-relaxed">
              Design your own birthday, anniversary, or festive cake online with transparent live
              pricing—choose flavours, weight, eggless options, and artisanal toppings in minutes.
            </p>
          </div>
          <div>
            <h3 className="font-heading text-base font-bold text-[#3D1F16] mb-1.5">
              Store Pickup &amp; Local Delivery
            </h3>
            <p className="text-xs sm:text-sm text-[#6B5E55] leading-relaxed">
              {settings.deliveryInfo}
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
