import { AlertCircle, CheckCircle2 } from 'lucide-react';

export type ToastTone = 'success' | 'error';

export interface ToastMessage {
  id: number;
  message: string;
  tone: ToastTone;
}

export function ToastBanner({ toast }: { toast: ToastMessage | null }) {
  if (!toast) return null;
  const isError = toast.tone === 'error';
  const Icon = isError ? AlertCircle : CheckCircle2;

  return (
    <div
      className="pointer-events-none fixed left-1/2 top-4 z-[100] w-[calc(100%-2rem)] max-w-md -translate-x-1/2"
      role={isError ? 'alert' : 'status'}
      aria-live={isError ? 'assertive' : 'polite'}
    >
      <div
        className={`flex items-start gap-2.5 rounded-2xl border px-4 py-3 text-sm font-semibold text-[#F9F6F1] shadow-xl ${
          isError ? 'border-red-800 bg-red-700' : 'border-[#1F5C23] bg-[#2E7D32]'
        }`}
      >
        <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <span className="break-words">{toast.message}</span>
      </div>
    </div>
  );
}
