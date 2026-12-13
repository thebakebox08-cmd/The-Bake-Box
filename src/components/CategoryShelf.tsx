import { useRef, useState } from 'react';
import { ArrowRight, ChevronLeft, ChevronRight } from 'lucide-react';
import type { CartItem, Product } from '../types/bakery';
import { useAutoRotateRail } from '../hooks/useAutoRotateRail';
import { ProductCard } from './ProductCard';

interface CategoryShelfProps {
  categoryName: string;
  items: Product[];
  currencySymbol: string;
  cart: CartItem[];
  shelfIndex?: number;
  isPaused?: boolean;
  onSelectProduct: (product: Product) => void;
}

/**
 * Renders one menu category as a compact 2-row horizontal shelf: 2 x up to 6
 * columns on desktop, a single row for very small sections.
 */
export function CategoryShelf({
  categoryName,
  items,
  currencySymbol,
  cart,
  shelfIndex = 0,
  isPaused = false,
  onSelectProduct,
}: CategoryShelfProps) {
  const railRef = useRef<HTMLDivElement>(null);
  const [showAll, setShowAll] = useState(false);

  const displayedItems = showAll ? items : items.slice(0, 12);
  const hasMoreThanTwelve = items.length > 12 && !showAll;
  const useTwoRows = displayedItems.length >= 3;

  const { pauseForCooldown, railEvents } = useAutoRotateRail(railRef, {
    staggerIndex: shelfIndex,
    paused: isPaused,
  });

  const scrollRail = (direction: 'left' | 'right') => {
    if (!railRef.current) return;
    pauseForCooldown();
    const distance = railRef.current.clientWidth * 0.78;
    railRef.current.scrollBy({
      left: direction === 'left' ? -distance : distance,
      behavior: 'smooth',
    });
  };

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <h2 className="font-heading text-lg sm:text-xl font-extrabold text-[#3D1F16] truncate">
            {categoryName}
          </h2>
          <span className="px-2.5 py-0.5 rounded-full bg-[#E6DCD0] text-[#5C4A3E] text-[11px] font-bold tabular-nums shrink-0">
            {items.length}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="sm:hidden text-[11px] font-semibold text-[#8C6D58]">Swipe →</span>
          <div className="hidden sm:flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => scrollRail('left')}
              className="w-8 h-8 rounded-full bg-[#F9F6F1] border border-[#DDD0BF] hover:bg-[#6E4A3A] hover:text-[#F9F6F1] text-[#4A251B] flex items-center justify-center transition-colors"
              aria-label={`Scroll ${categoryName} left`}
            >
              <ChevronLeft className="w-4 h-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => scrollRail('right')}
              className="w-8 h-8 rounded-full bg-[#F9F6F1] border border-[#DDD0BF] hover:bg-[#6E4A3A] hover:text-[#F9F6F1] text-[#4A251B] flex items-center justify-center transition-colors"
              aria-label={`Scroll ${categoryName} right`}
            >
              <ChevronRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      <div
        ref={railRef}
        {...railEvents}
        className="overflow-x-auto no-scrollbar pb-2 -mx-4 px-4 sm:mx-0 sm:px-0"
      >
        <div
          className={`grid grid-flow-col auto-cols-[168px] sm:auto-cols-[224px] lg:auto-cols-[235px] gap-3 sm:gap-4 w-max ${
            useTwoRows ? 'grid-rows-2' : 'grid-rows-1'
          }`}
        >
          {displayedItems.map((product) => (
            <div key={product.id} className="h-full">
              <ProductCard
                product={product}
                compact
                currencySymbol={currencySymbol}
                cartItem={cart.find((entry) => entry.productId === product.id)}
                onAdd={() => {
                  pauseForCooldown();
                  onSelectProduct(product);
                }}
              />
            </div>
          ))}

          {hasMoreThanTwelve && (
            <button
              type="button"
              onClick={() => {
                pauseForCooldown();
                setShowAll(true);
              }}
              className="h-full min-h-[180px] bg-[#F9F6F1] border border-dashed border-[#C7B59E] hover:border-[#6E4A3A] flex flex-col items-center justify-center gap-2 p-4 text-center transition-colors"
            >
              <span className="w-9 h-9 rounded-full bg-[#EFE8DE] text-[#4A251B] flex items-center justify-center">
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </span>
              <span className="font-heading text-xs font-bold text-[#3D1F16]">
                View All ({items.length})
              </span>
              <span className="text-[11px] text-[#6B5E55]">Load remaining bakes</span>
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
