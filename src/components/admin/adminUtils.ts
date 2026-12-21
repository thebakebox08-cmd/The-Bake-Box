import type { OrderStatus } from '../../types/bakery';

export function getErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message.trim()) return error.message;
  if (typeof error === 'string' && error.trim()) return error;
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string' && message.trim()) return message;
  }
  return fallback;
}

export function getStatusStyle(status: string): string {
  switch (status) {
    case 'Pending':
      return 'bg-amber-50 text-amber-900 border-amber-200';
    case 'Confirmed':
      return 'bg-blue-50 text-blue-800 border-blue-200';
    case 'Preparing':
      return 'bg-purple-50 text-purple-800 border-purple-200';
    case 'Ready':
      return 'bg-emerald-50 text-emerald-800 border-emerald-200';
    case 'Completed':
      return 'bg-stone-100 text-stone-700 border-stone-300';
    default:
      return 'bg-stone-100 text-stone-700 border-stone-300';
  }
}

export const ORDER_STATUS_OPTIONS: OrderStatus[] = [
  'Pending',
  'Confirmed',
  'Preparing',
  'Ready',
  'Completed',
];
