import { ArrowRight, CakeSlice, Home, LayoutGrid, Lock, Sparkles } from 'lucide-react';

interface NavbarProps {
  onOpenAdmin: () => void;
  onOrderFeatured: () => void;
}

export function Navbar({ onOpenAdmin, onOrderFeatured }: NavbarProps) {
  return (
    <>
      <header className="glass-nav sticky top-0 z-40 border-b border-espresso/[0.08]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 sm:h-20 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <a
            href="#home"
            className="flex items-center whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cherry/50 rounded-lg"
            aria-label="THE BAKE BOX Home"
          >
            <svg
              className="h-9 sm:h-11 w-auto"
              viewBox="0 0 230 82"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              aria-hidden="true"
            >
              <text
                x="2"
                y="16"
                fill="#442116"
                fontFamily="'Plus Jakarta Sans', sans-serif"
                fontWeight="700"
                fontSize="13"
                letterSpacing="4.5"
              >
                THE
              </text>
              <path
                d="M2 22H28C41 22 48 28.5 48 37.5C48 43.2 44.5 47.2 39.5 49C46 50.8 50 55.8 50 63C50 73 42 79 29 79H2V22Z"
                fill="#442116"
              />
              <path d="M11 49L29 37L38 49V61L11 55V49Z" fill="#FAF3EB" />
              <line x1="12" y1="52.5" x2="37" y2="57.8" stroke="#442116" strokeWidth="1.8" />
              <line x1="12" y1="56.2" x2="37" y2="61.5" stroke="#442116" strokeWidth="1.8" />
              <circle cx="26.5" cy="39.5" r="4.2" fill="#B83B3B" stroke="#FAF3EB" strokeWidth="1.4" />
              <path
                d="M27 35.5C27.5 32.5 29.8 30.8 32 30.5"
                stroke="#FAF3EB"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
              <text
                x="51"
                y="67"
                fill="#442116"
                fontFamily="'Archivo Black', sans-serif"
                fontSize="55"
                letterSpacing="-2.5"
              >
                AKE
              </text>
              <text
                x="53"
                y="80"
                fill="#442116"
                fontFamily="'Plus Jakarta Sans', sans-serif"
                fontWeight="700"
                fontSize="13"
                letterSpacing="5"
              >
                BOX
              </text>
            </svg>
          </a>

          {/* Zone 2: Clean Typography Nav Links */}
          <nav aria-label="Primary Navigation" className="hidden md:flex items-center gap-7">
            <a
              href="#home"
              className="text-sm font-semibold text-espresso hover:text-cherry underline-offset-4 hover:underline whitespace-nowrap shrink-0 transition-colors"
            >
              Home
            </a>
            <a
              href="#menu"
              className="text-sm font-semibold text-cocoa hover:text-espresso underline-offset-4 hover:underline whitespace-nowrap shrink-0 transition-colors"
            >
              Menu
            </a>
            <a
              href="#custom"
              className="text-sm font-semibold text-cocoa hover:text-espresso underline-offset-4 hover:underline whitespace-nowrap shrink-0 transition-colors"
            >
              Custom Cakes
            </a>
            <a
              href="#craft"
              className="text-sm font-semibold text-cocoa hover:text-espresso underline-offset-4 hover:underline whitespace-nowrap shrink-0 transition-colors"
            >
              Our Craft
            </a>
          </nav>

          {/* Zone 3: Primary Action + Subtle Admin Trigger */}
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onOpenAdmin}
              title="Baker Admin Dashboard"
              aria-label="Baker Admin Dashboard"
              className="w-10 h-10 rounded-lg bg-cream/80 hover:bg-cream text-espresso border border-espresso/12 flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cherry/40"
            >
              <Lock className="w-4 h-4" aria-hidden="true" />
            </button>
            <a
              href="#menu"
              className="inline-flex items-center gap-2 bg-cherry hover:bg-cherry-dark text-vanilla text-sm font-semibold px-4 sm:px-5 py-2.5 rounded-lg shadow-sm transition-colors whitespace-nowrap shrink-0"
            >
              <span>Order Now</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </a>
          </div>
        </div>
      </header>

      {/* Compact Mobile Bottom Dock (<15% Mobile Viewport Cap) */}
      <nav
        aria-label="Mobile Navigation"
        className="md:hidden fixed bottom-3 left-1/2 -translate-x-1/2 z-40 glass-dock border border-espresso/12 shadow-xl rounded-2xl px-2 py-1 flex items-center gap-1"
      >
        <a
          href="#home"
          className="flex flex-col items-center justify-center gap-0.5 min-w-[64px] min-h-[44px] px-3 py-1 rounded-xl text-cherry transition-colors"
        >
          <Home className="w-4 h-4" aria-hidden="true" />
          <span className="text-[11px] font-semibold leading-none">Home</span>
        </a>
        <a
          href="#menu"
          className="flex flex-col items-center justify-center gap-0.5 min-w-[64px] min-h-[44px] px-3 py-1 rounded-xl text-cocoa hover:text-espresso transition-colors"
        >
          <LayoutGrid className="w-4 h-4" aria-hidden="true" />
          <span className="text-[11px] font-semibold leading-none">Menu</span>
        </a>
        <a
          href="#custom"
          className="flex flex-col items-center justify-center gap-0.5 min-w-[64px] min-h-[44px] px-3 py-1 rounded-xl text-cocoa hover:text-espresso transition-colors"
        >
          <Sparkles className="w-4 h-4" aria-hidden="true" />
          <span className="text-[11px] font-semibold leading-none">Custom</span>
        </a>
        <button
          type="button"
          onClick={onOrderFeatured}
          className="flex flex-col items-center justify-center gap-0.5 min-w-[64px] min-h-[44px] px-3 py-1 rounded-xl text-cocoa hover:text-cherry transition-colors"
        >
          <CakeSlice className="w-4 h-4" aria-hidden="true" />
          <span className="text-[11px] font-semibold leading-none">Order</span>
        </button>
      </nav>
    </>
  );
}
