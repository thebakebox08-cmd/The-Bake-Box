import { Plus } from 'lucide-react';
import type { CartItem, Product } from '../types/bakery';
import { getStartingPrice, getWeightLabel } from '../bakeBoxLogic';
import { BakeryImage, VegIndicator, formatINR } from './Brand';

interface ProductCardProps {
  product: Product;
  currencySymbol?: string;
  cartItem?: CartItem;
  /** Opens the customization sheet. Per-item options are never skipped. */
  onAdd: () => void;
  compact?: boolean;
}

export function ProductCard({
  product,
  currencySymbol = '₹',
  cartItem,
  onAdd,
  compact = false,
}: ProductCardProps) {
  const isOutOfStock = product.isAvailable === false;
  const price = getStartingPrice(product);
  const weight = getWeightLabel(product);
  const specLine = [product.egglessEnabled ? 'Eggless' : 'Contains Egg', weight]
    .filter(Boolean)
    .join(' · ');

  return (
    <div className="flex h-full flex-col overflow-hidden border border-[#E2D7C8] bg-[#F9F6F1] transition-shadow hover:shadow-md">
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#E7DDD0]">
        <BakeryImage
          src={product.image}
          alt={product.name}
          className={`h-full w-full object-cover transition-transform duration-500 ${
            isOutOfStock ? 'grayscale opacity-65' : 'hover:scale-105'
          }`}
        />

        <div className="absolute left-2 top-2">
          <VegIndicator eggless={product.egglessEnabled} />
        </div>

        {isOutOfStock && (
          <div className="absolute inset-0 flex items-center justify-center bg-[#120D0B]/45 p-2">
            <span className="bg-[#F9F6F1] px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-[#5C4A3E]">
              Out of Stock
            </span>
          </div>
        )}
      </div>

      <div className={`flex flex-1 flex-col justify-between gap-2.5 ${compact ? 'p-3' : 'p-3.5 sm:p-4'}`}>
        <div>
          <button
            type="button"
            disabled={isOutOfStock}
            onClick={onAdd}
            className="text-left focus:outline-none disabled:cursor-not-allowed"
          >
            <h3 className="line-clamp-2 font-heading text-sm font-bold leading-snug text-[#120D0B] sm:text-[15px]">
              {product.name}
            </h3>
          </button>
          <p className="mt-1 truncate font-mono text-[10px] uppercase tracking-[0.08em] text-[#8C6D58]">
            {specLine}
          </p>
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-[#E5DACB] pt-2.5">
          <span className="font-mono text-sm font-bold tabular-nums text-[#120D0B]">
            {formatINR(price, currencySymbol)}
          </span>
          <button
            type="button"
            disabled={isOutOfStock}
            onClick={onAdd}
            aria-label={`Select ${product.name}`}
            className="inline-flex min-h-9 items-center gap-1 bg-[#120D0B] px-3 py-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.1em] text-[#F9F6F1] transition-colors hover:bg-[#3D1F16] disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Plus className="h-3 w-3" aria-hidden="true" />
            <span>{cartItem ? `In Box (${cartItem.quantity})` : 'Order'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
