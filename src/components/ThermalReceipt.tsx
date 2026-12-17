import { type ReactNode } from 'react';

/** Thermal receipt printed on cream `#F9F6F1` paper with `#3D1F16` ink. */
export function ThermalReceipt({
  ref,
  items,
  total,
  createdAt,
  hasReferencePhoto,
}: {
  ref: string;
  items: { name: string; quantity: number; unitPrice: number }[];
  total: number;
  createdAt: string;
  hasReferencePhoto?: boolean;
}): ReactNode {
  const date = new Date(createdAt);
  const itemRows = items.map((it, i) => (
    <div
      key={i}
      className="flex items-baseline justify-between py-1 text-xs text-[#3D1F16]"
    >
      <span className="font-heading font-bold">{i + 1}. {it.name}</span>
      <span className="font-mono tabular-nums">×{it.quantity} ₹{it.unitPrice.toLocaleString('en-IN')}</span>
      <span className="font-mono tabular-nums">₹{it.quantity * it.unitPrice}</span>
    </div>
  ));

  const photoLine = hasReferencePhoto
    ? <p className="mt-2 text-[11px] text-[#8C6D58]">Ref. Photo: Attach in WhatsApp</p>
    : null;

  return (
    <div className="bg-[#F9F6F1] border border-[#E2D7C8] rounded-2xl p-6 shadow-sm">
      <h3 className="font-heading text-base font-bold text-[#3D1F16] mb-4">THE BAKE BOX</h3>
      <p className="text-[11px] text-[#6B5E55] mb-4">Order <strong>{ref}</strong> · {date.toLocaleDateString('en-IN')} {date.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}</p>

      {itemRows}

      <div className="pt-3 border-t border-[#E5DACB] mb-3">
        <span className="text-xs font-bold uppercase tracking-wider text-[#5C4A3E]">Total</span>
        <span className="font-heading text-xl font-extrabold text-[#3D1F16] tabular-nums">₹{total.toLocaleString('en-IN')}</span>
      </div>

      {photoLine}
    </div>
  );
}