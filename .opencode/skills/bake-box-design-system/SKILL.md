---
name: bake-box-design-system
description: Enforces the exact visual design system, color palette, typography, editorial card geometry, and mobile 6x2 rail patterns of THE BAKE BOX storefront and admin panel. Use on EVERY frontend, UI, modal, page, or component edit in The-Bake-Box repository.
---

# THE BAKE BOX — Design System Guardrails

## 1. Color Palette (Strict Hex Tokens)
Never use default Tailwind `slate-*`, `gray-*`, `zinc-*`, `blue-*`, or `indigo-*` classes, and never use pure `#FFFFFF` as a page background.
- Page Canvas: `#EFE8DE` (body, sticky navbar `bg-[#EFE8DE]/95 backdrop-blur-md`, admin shell)
- Card / Surface: `#F9F6F1` (storefront cards, hero box, modals, cart drawer, admin panels, thermal receipt paper)
- Secondary Band: `#E7DDD0` / `#E6DCD0` (top utility bar, footer, image fallbacks, category count pills)
- Primary Ink: `#3D1F16` (headings, primary text, toast background)
- Brand Cocoa: `#4A251B` (BrandLogo SVG, prices, button hover states, secondary button text)
- Primary CTA: `#6E4A3A` (primary pill buttons `hover:bg-[#4A251B]`, active tabs, focus borders, active steppers)
- Muted Body: `#6B5E55` / `#5C4A3E` (descriptions, nav links, form labels, footer text)
- Eyebrow / Subtle: `#8C6D58` / `#9A8575` (uppercase micro-labels, placeholders, inactive icons)
- Borders: `#E2D7C8`, `#E5DACB`, `#DFD3C3` (1px crisp borders)
- Backdrop Overlay: `#2B1D16/55` – `#2B1D16/60` with `backdrop-blur-xs` or `backdrop-blur-sm`
- Dietary: `#2E7D32` (Eggless/Veg), `#A63A2B` (Contains Egg)
- WhatsApp CTA: `#25D366` (`hover:#1FB858`) only for explicit "Open WhatsApp" launch buttons

## 2. Typography
- Headings (`.font-heading`, `h1`–`h4`): `'Plus Jakarta Sans', system-ui, sans-serif` (`font-bold` / `font-extrabold`, `tracking-tight`).
- Body: `'DM Sans', system-ui, -apple-system, sans-serif`.
- Monospace (Receipts / Order Previews): `font-mono`.
- Prices & Counters: Always use `tabular-nums` and INR formatting (`₹1,250`).
- Eyebrows: `text-[10px]` / `text-[11px]`, `font-bold`, `uppercase`, `tracking-[0.12em]` to `tracking-[0.22em]`.

## 3. Shape & Radius Hierarchy
- Storefront Editorial Cards & Sections: Sharp corners (no `rounded-*`) with `bg-[#F9F6F1] border border-[#E5DACB]`.
- Buttons, Pills, Steppers, Search Bars, Badges: Always `rounded-full`.
- Form Inputs, Option Tiles, Admin Cards, Cart Items: `rounded-xl`.
- Modals & Dialogs: `rounded-2xl` with `bg-[#F9F6F1] border border-[#E2D7C8] shadow-2xl`.

## 4. Layout & Technical Rules
- Container: `max-w-6xl mx-auto px-4 sm:px-6`. Icons: `lucide-react` only.
- Reuse `BrandLogo`, `BakeryEmblem`, `VegIndicator`, `BakeryImage`, and the 6×2 `CategoryShelf` (`useAutoRotateRail`).
- Tailwind CSS v4 (`oklch` colors): Never use `html2canvas` for PNG exports; use `modern-screenshot` (`domToPng`) and wait for `document.fonts.ready`.
- Always honor `prefers-reduced-motion` and keep high contrast (`#3D1F16` on `#F9F6F1` / `#EFE8DE`).
