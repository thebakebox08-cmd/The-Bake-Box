import { useMemo } from 'react';
import { ArrowRight } from 'lucide-react';
import type { CartItem, Category, Product, StoreSettings } from '../types/bakery';
import { BakeryImage } from './Brand';
import { ProductCard } from './ProductCard';

interface HomePageProps {
  settings: StoreSettings;
  categories?: Category[];
  products: Product[];
  cart: CartItem[];
  isPaused?: boolean;
  onSelectProduct: (product: Product) => void;
  onNavigate?: (path: '/' | '/menu' | '/custom' | '/info') => void;
}

export function HomePage({
  settings,
  products,
  cart,
  onSelectProduct,
  onNavigate,
}: HomePageProps) {
  const bestsellers = useMemo(
    () => products.filter((p) => p.isVisibleInMenu !== false && p.isFeatured).slice(0, 4),
    [products]
  );

  const go = (path: '/' | '/menu' | '/custom' | '/info', e: React.MouseEvent) => {
    if (onNavigate) {
      e.preventDefault();
      onNavigate(path);
    }
  };

  return (
    <div id="home">
      {/* Clean Editorial Hero */}
      <section className="relative flex min-h-[340px] w-full items-center justify-center overflow-hidden border-b border-[#E2D7C8] py-8 sm:min-h-[440px]">
        <BakeryImage
          src={settings.heroImage}
          alt="Freshly Baked Spread"
          eager
          className="absolute inset-0 h-full w-full object-cover object-center"
        />
        <div className="absolute inset-0 bg-[#120D0B]/20" />

        <div className="relative z-10 mx-auto w-[92%] max-w-xl border border-[#E2D7C8]/80 bg-[#F9F6F1]/70 px-6 py-8 text-center shadow-xl sm:max-w-2xl sm:px-12 sm:py-10">
          <p className="mb-2 text-xs font-medium leading-5 text-[#6B5E55]">
            Dibrugarh <span aria-hidden="true">·</span> Eggless Available <span aria-hidden="true">·</span> Made to Order
          </p>
          <h1 className="font-heading text-3xl font-extrabold leading-[1.08] tracking-tight text-[#120D0B] sm:text-5xl">
            Freshly Baked Daily
          </h1>
          <p className="mx-auto mt-2.5 max-w-sm text-sm font-medium leading-relaxed text-[#3D2E25] sm:text-base">
            Handcrafted celebration cakes and artisan bakes, made to order.
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
            <a
              href="/menu"
              onClick={(e) => go('/menu', e)}
              className="inline-flex min-h-11 items-center justify-center gap-1.5 bg-[#120D0B] px-6 py-2.5 text-[11px] font-bold uppercase tracking-[0.14em] text-[#F9F6F1] transition-colors hover:bg-[#3D1F16]"
            >
              <span>Explore Menu</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
            <a
              href="/custom"
              onClick={(e) => go('/custom', e)}
              className="inline-flex min-h-11 items-center justify-center border border-[#120D0B] bg-[#F9F6F1] px-5 py-2.5 text-[11px] font-bold uppercase tracking-[0.14em] text-[#120D0B] transition-colors hover:bg-[#EFE8DE]"
            >
              Custom Cake
            </a>
          </div>
        </div>
      </section>

      {/* Trust & Ordering Strip */}
      <section aria-label="Ordering highlights" className="border-b border-[#E2D7C8] bg-[#F9F6F1]">
        <div className="mx-auto grid max-w-6xl grid-cols-1 divide-y divide-[#E2D7C8] px-4 sm:grid-cols-3 sm:divide-x sm:divide-y-0 sm:px-6">
          <div className="py-4 text-center sm:px-4">
            <p className="font-heading text-sm font-bold text-[#120D0B]">Freshly Baked in Dibrugarh</p>
            <p className="mt-0.5 text-xs text-[#6B5E55]">Small-batch, made to order</p>
          </div>
          <div className="py-4 text-center sm:px-4">
            <p className="font-heading text-sm font-bold text-[#120D0B]">100% Eggless Available</p>
            <p className="mt-0.5 text-xs text-[#6B5E55]">Pure veg options across cakes &amp; bakes</p>
          </div>
          <div className="py-4 text-center sm:px-4">
            <p className="font-heading text-sm font-bold text-[#120D0B]">Pickup &amp; Home Delivery</p>
            <p className="mt-0.5 text-xs text-[#6B5E55]">Free self-pickup · Distance-based delivery</p>
          </div>
        </div>
      </section>

      {/* Compact Bestsellers Strip */}
      {bestsellers.length > 0 && (
        <section className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-12">
          <div className="mb-5 flex items-end justify-between gap-4">
            <div>
              <p className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-[#8C6D58]">
                Bestsellers
              </p>
              <h2 className="mt-1 font-heading text-xl font-extrabold tracking-tight text-[#120D0B] sm:text-2xl">
                Most Ordered
              </h2>
            </div>
            <a
              href="/menu"
              onClick={(e) => go('/menu', e)}
              className="inline-flex min-h-10 items-center justify-center gap-1.5 border border-[#120D0B] bg-[#F9F6F1] px-4 py-2 text-xs font-bold uppercase tracking-[0.12em] text-[#120D0B] transition-colors hover:bg-[#EFE8DE]"
            >
              <span>Full Menu</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          </div>

          <div
            className={`grid grid-cols-2 gap-4 sm:gap-6 ${
              bestsellers.length <= 2
                ? 'mx-auto max-w-2xl lg:grid-cols-2'
                : bestsellers.length === 3
                  ? 'lg:grid-cols-3'
                  : 'lg:grid-cols-4'
            }`}
          >
            {bestsellers.map((product) => (
              <ProductCard
                key={product.id}
                product={product}
                currencySymbol={settings.currencySymbol}
                cartItem={cart.find((item) => item.productId === product.id)}
                onAdd={() => onSelectProduct(product)}
                compact
              />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
