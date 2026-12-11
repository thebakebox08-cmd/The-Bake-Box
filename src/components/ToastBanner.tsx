import { Check, ExternalLink, X } from 'lucide-react';

export interface ToastState {
  visible: boolean;
  title: string;
  message: string;
  actionHref?: string;
  actionLabel?: string;
}

interface ToastBannerProps {
  toast: ToastState;
  onDismiss: () => void;
}

export function ToastBanner({ toast, onDismiss }: ToastBannerProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={`fixed top-5 left-1/2 -translate-x-1/2 z-[80] w-[92%] max-w-md rounded-2xl bg-espresso text-vanilla px-4 py-3.5 shadow-2xl border border-biscuit/20 flex items-center gap-3 transition-all duration-300 ${
        toast.visible
          ? 'translate-y-0 opacity-100 pointer-events-auto'
          : '-translate-y-24 opacity-0 pointer-events-none'
      }`}
    >
      <div className="w-8 h-8 rounded-full bg-cherry flex items-center justify-center shrink-0">
        <Check className="w-4 h-4 text-vanilla" aria-hidden="true" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-bold leading-tight truncate">{toast.title}</p>
        <p className="text-xs text-biscuit/90 truncate mt-0.5">{toast.message}</p>
        {toast.actionHref && toast.actionLabel && (
          <a
            href={toast.actionHref}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs font-semibold text-biscuit underline mt-1 hover:text-vanilla"
          >
            <span>{toast.actionLabel}</span>
            <ExternalLink className="w-3 h-3" aria-hidden="true" />
          </a>
        )}
      </div>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss notification"
        className="w-7 h-7 rounded-lg text-biscuit/70 hover:text-vanilla flex items-center justify-center shrink-0 transition-colors"
      >
        <X className="w-4 h-4" aria-hidden="true" />
      </button>
    </div>
  );
}
