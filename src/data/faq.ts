/**
 * FAQ content rendered on every page (home and product detail both show the
 * section) and reused for the FAQPage JSON-LD in src/lib/seo.ts.
 * Answers reflect live store policy: WhatsApp ordering, eggless on every
 * flavour, 24h custom-cake notice, same-day pickup & local delivery.
 */

interface FaqItem {
  question: string;
  answer: string;
}

export const FAQ_ITEMS: FaqItem[] = [
  {
    question: 'How do I place an order?',
    answer:
      'Pick any item from the daily menu, choose your size, flavour and add-ons, and tap "Customize & Order on WhatsApp". Your selections arrive as a pre-filled WhatsApp message — our kitchen confirms the order right in the chat. For bespoke designs, use the Custom Cake Studio inquiry form.',
  },
  {
    question: 'Do you bake eggless cakes?',
    answer:
      'Yes. Every flavour on our menu — signature cakes, bento cakes, dessert boxes and custom creations — can be baked 100% eggless. Most items are eggless at no extra cost; where a small eggless charge applies it is shown at checkout.',
  },
  {
    question: 'How much notice do you need for a custom cake?',
    answer:
      'Custom themed and multi-tier cakes need a minimum of 24 hours notice. Everyday menu items like bento cakes, pastry boxes and tartlets are baked fresh daily and can usually be ordered the same day, subject to daily batch availability.',
  },
  {
    question: 'What are your opening hours?',
    answer:
      'We are open daily from 10:00 AM to 9:00 PM. Orders placed on WhatsApp during opening hours are confirmed the fastest.',
  },
  {
    question: 'Do you offer pickup and delivery?',
    answer:
      'Yes — same-day pickup from our kitchen plus local delivery. Every order travels in our signature insulated keepsake box, engineered to keep delicate frostings and pastries intact on the way to your table.',
  },
  {
    question: 'What makes THE BAKE BOX different?',
    answer:
      'We are a small-batch artisanal bakery: zero compound chocolate and zero artificial premixes — only pure dairy cream, cultured butter, single-origin cocoa, Belgian couverture chocolate and real Madagascar vanilla. Everything is layered and frosted fresh in small morning batches.',
  },
];
