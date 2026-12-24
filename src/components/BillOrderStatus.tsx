import type { ReactNode } from 'react';
import { Check } from 'lucide-react';
import { ORDER_STATUSES, type OrderStatus } from '../types/bakery';

/** Read-only, customer-facing order progress tracker shown above the bill. */
export function BillOrderStatus({ status }: { status: OrderStatus }): ReactNode {
  const currentIndex = Math.max(0, ORDER_STATUSES.indexOf(status));
  const currentStatus = ORDER_STATUSES[currentIndex];

  return (
    <section
      aria-label="Order status"
      className="border border-[#E5DACB] bg-[#F9F6F1] px-4 py-4 sm:px-5"
    >
      <div className="flex items-center justify-between gap-3">
        <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#8C6D58]">
          Order Status
        </p>
        <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#6E4A3A]">
          {currentStatus}
        </p>
      </div>
      <ol className="mt-4 grid grid-cols-5" aria-label="Order progress">
        {ORDER_STATUSES.map((step, index) => {
          const isCompleted = index < currentIndex;
          const isCurrent = index === currentIndex;
          const isReached = index <= currentIndex;

          return (
            <li
              key={step}
              className="relative flex flex-col items-center text-center"
              aria-current={isCurrent ? 'step' : undefined}
            >
              {index > 0 && (
                <span
                  aria-hidden="true"
                  className={`absolute right-1/2 top-3.5 h-[2px] w-full -translate-y-1/2 ${
                    isReached ? 'bg-[#6E4A3A]' : 'bg-[#DFD3C3]'
                  }`}
                />
              )}
              <span
                aria-hidden="true"
                className={`relative z-10 flex h-7 w-7 items-center justify-center rounded-full border-2 transition-colors ${
                  isCompleted
                    ? 'border-[#6E4A3A] bg-[#6E4A3A] text-[#F9F6F1]'
                    : isCurrent
                      ? 'border-[#6E4A3A] bg-[#F9F6F1] text-[#6E4A3A]'
                      : 'border-[#DFD3C3] bg-[#F9F6F1] text-[#9A8575]'
                }`}
              >
                {isCompleted ? (
                  <Check className="h-3.5 w-3.5" strokeWidth={3} />
                ) : (
                  <span
                    className={`h-2 w-2 rounded-full ${
                      isCurrent ? 'bg-[#6E4A3A]' : 'bg-[#DFD3C3]'
                    }`}
                  />
                )}
              </span>
              <span
                className={`mt-2 text-[9px] font-bold uppercase leading-tight tracking-[0.04em] sm:text-[10px] sm:tracking-[0.08em] ${
                  isCurrent
                    ? 'text-[#3D1F16]'
                    : isCompleted
                      ? 'text-[#6E4A3A]'
                      : 'text-[#9A8575]'
                }`}
              >
                {step}
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
