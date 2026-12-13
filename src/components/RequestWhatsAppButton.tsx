import type { ReactNode } from 'react';
import { openWhatsAppMessage } from '../bakeBoxLogic';

interface RequestWhatsAppButtonProps {
  message: string;
  className?: string;
  children: ReactNode;
  ariaLabel?: string;
}

/**
 * POSTs a short inquiry to the Worker so the business number never appears in
 * the page source and customer details never enter a URL.
 */
export function RequestWhatsAppButton({
  message,
  className,
  children,
  ariaLabel,
}: RequestWhatsAppButtonProps) {
  return (
    <button type="button" onClick={() => openWhatsAppMessage(message)} className={className} aria-label={ariaLabel}>
      {children}
    </button>
  );
}
