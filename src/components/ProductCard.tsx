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

  if (compact) {
    return (
      <div className="bg-[#F9F6F1] border border-[#E5DACB] flex flex-col overflow-hidden h-full transition-shadow hover:shadow-md">
        <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#E7DDD0]">
          <BakeryImage
            src={product.image}
            alt={product.name}
            className={`w-full h-full object-cover transition-transform duration-500 ${
              isOutOfStock ? 'grayscale opacity-65' : 'hover:scale-105'
            }`}
          />

          <div className="absolute top-2 left-2 flex items-center gap-1">
            <VegIndicator eggless={product.egglessEnabled} />
          </div>

          {weight && !isOutOfStock && (
            <span className="absolute bottom-2 left-2 px-2 py-0.5 rounded-full bg-[#3D1F16]/80 text-[#F9F6F1] text-[10px] font-semibold backdrop-blur-xs">
              {weight}
            </span>
          )}

          {isOutOfStock && (
            <div className="absolute inset-0 bg-[#3D1F16]/40 flex items-center justify-center p-2">
              <span className="px-2.5 py-1 rounded-full bg-[#F9F6F1] text-[#6B5E55] text-[10px] font-bold uppercase tracking-wider shadow">
                Out of Stock
              </span>
            </div>
          )}
        </div>

        <div className="p-2.5 sm:p-3.5 flex-1 flex flex-col justify-between gap-2">
          <div>
            <button
              type="button"
              onClick={onAdd}
              disabled={isOutOfStock}
              title={product.name}
              className="font-heading text-left text-xs sm:text-sm font-bold text-[#3D1F16] leading-snug line-clamp-1 hover:underline disabled:no-underline"
            >
              {product.name}
            </button>
            <p className="text-[11px] sm:text-xs text-[#6B5E55] leading-snug mt-0.5 line-clamp-1 sm:line-clamp-2">
              {product.description}
            </p>
          </div>

          <div className="flex items-center justify-between gap-1.5 pt-1.5 border-t border-[#ECE2D5]">
            <span className="font-heading text-xs sm:text-sm font-extrabold text-[#4A251B] tabular-nums">
              {formatINR(price, currencySymbol)}
            </span>

            {isOutOfStock ? (
              <span className="text-[10px] font-bold uppercase tracking-wide text-[#9A8B7E]">
                Unavailable
              </span>
            ) : cartItem ? (
              <button
                type="button"
                onClick={onAdd}
                className="px-3 py-1 rounded-full bg-[#EFE8DE] border border-[#D8CBB9] text-[10px] font-bold text-[#4A251B] tabular-nums hover:bg-[#E4D9CA] transition-colors"
                aria-label={`${cartItem.quantity} in box — edit ${product.name}`}
              >
                {cartItem.quantity} in box
              </button>
            ) : (
              <button
                type="button"
                onClick={onAdd}
                className="inline-flex items-center gap-0.5 px-3 sm:px-3.5 py-2 sm:py-2.5 rounded-full bg-[#6E4A3A] hover:bg-[#4A251B] text-[#F9F6F1] text-[10px] sm:text-[11px] font-bold tracking-wider uppercase transition-colors"
              >
                <Plus className="w-3 h-3" aria-hidden="true" />
                <span>Add</span>
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-[#F9F6F1] border border-[#E5DACB] flex flex-col overflow-hidden transition-shadow hover:shadow-md">
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#E7DDD0]">
        <BakeryImage
          src={product.image}
          alt={product.name}
          className={`w-full h-full object-cover transition-transform duration-500 ${
            isOutOfStock ? 'grayscale opacity-65' : 'hover:scale-105'
          }`}
        />

        <div className="absolute top-3 left-3 flex items-center gap-1.5">
          <VegIndicator eggless={product.egglessEnabled} />
          {product.egglessEnabled && (
            <span className="px-2 py-0.5 rounded-full bg-[#F9F6F1]/95 text-[#2E7D32] text-[10px] font-bold uppercase tracking-wider shadow-sm">
              Eggless
            </span>
          )}
        </div>

        {isOutOfStock && (
          <div className="absolute inset-0 bg-[#3D1F16]/35 flex items-center justify-center">
            <span className="px-4 py-1.5 rounded-full bg-[#F9F6F1] text-[#6B5E55] text-xs font-bold uppercase tracking-wider shadow">
              Out of Stock
            </span>
          </div>
        )}
      </div>

      <div className="p-5 flex-1 flex flex-col justify-between">
        <div>
          <div className="flex items-start justify-between gap-2 mb-1.5">
            <button
              type="button"
              onClick={onAdd}
              disabled={isOutOfStock}
              className="font-heading text-left text-base font-bold text-[#3D1F16] leading-snug hover:underline disabled:no-underline"
            >
              {product.name}
            </button>
            <span className="font-heading text-base font-extrabold text-[#4A251B] tabular-nums shrink-0">
              {formatINR(price, currencySymbol)}
            </span>
          </div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#9A8575] mb-2">
            {product.category}
            {weight ? ` • ${weight}` : ''}
          </p>
          <p className="text-xs sm:text-sm text-[#6B5E55] leading-relaxed mb-5">
            {product.description}
          </p>
        </div>

        {isOutOfStock ? (
          <button
            type="button"
            disabled
            className="w-full py-2.5 rounded-full bg-[#E5DDD2] text-[#8F8075] text-xs font-bold uppercase tracking-wider cursor-not-allowed"
          >
            Currently Unavailable
          </button>
        ) : (
          <button
            type="button"
            onClick={onAdd}
            className="w-full py-2.5 rounded-full bg-[#6E4A3A] hover:bg-[#4A251B] text-[#F9F6F1] text-xs font-bold tracking-[0.1em] uppercase transition-colors"
          >
            {cartItem ? 'Edit in Box' : 'Customize & Add'}
          </button>
        )}
      </div>
    </div>
  );
}
