import { CheckCircle2, MessageCircle, X } from 'lucide-react';
import type { OrderPayload } from '../types/bakery';

interface OrderConfirmationProps {
  order: OrderPayload;
  message: string;
  onClose: () => void;
}

/**
 * Confirmation shown after checkout. The WhatsApp handoff is a plain form POST
 * so the message never enters a URL and the CSP needs no inline script.
 */
export function OrderConfirmation({ order, message, onClose }: OrderConfirmationProps) {
  return (
    <div className="fixed inset-0 z-50 bg-[#2B1D16]/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div
        className="bg-[#F9F6F1] border border-[#E2D7C8] rounded-2xl max-w-lg w-full p-6 shadow-2xl space-y-4"
        role="dialog"
        aria-modal="true"
        aria-labelledby="order-confirmation-title"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-full bg-emerald-100 text-emerald-800 flex items-center justify-center">
              <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="order-confirmation-title"
                className="font-heading text-lg font-bold text-[#3D1F16]"
              >
                Order #{order.ref} Ready
              </h2>
              <p className="text-xs text-[#6B5E55]">
                Formatted for WhatsApp and shared with the kitchen
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full hover:bg-[#EFE8DE] text-[#6B5E55]"
            aria-label="Close order confirmation"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <div className="bg-[#EFE8DE] border border-[#E2D7C8] rounded-xl p-3.5 text-xs text-[#3D1F16] whitespace-pre-wrap max-h-56 overflow-y-auto font-mono leading-relaxed">
          {message}
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
          <form
            method="post"
            action="/api/whatsapp-order"
            target="_blank"
            className="flex-1"
          >
            <input type="hidden" name="text" value={message} />
            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-full bg-[#25D366] hover:bg-[#1FB858] text-white text-sm font-bold transition-colors"
            >
              <MessageCircle className="w-4 h-4" aria-hidden="true" />
              <span>Open WhatsApp Chat</span>
            </button>
          </form>
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-3 rounded-full border border-[#D4C6B4] text-[#4A251B] hover:bg-[#EFE8DE] text-sm font-semibold transition-colors"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
