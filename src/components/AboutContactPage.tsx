import { Clock, ExternalLink, MapPin, MessageCircle, Phone, Store, Truck } from 'lucide-react';
import type { StoreSettings } from '../types/bakery';
import { BakeryEmblem, BakeryImage } from './Brand';
import { RequestWhatsAppButton } from './RequestWhatsAppButton';

interface AboutContactPageProps {
  settings: StoreSettings;
}

export function AboutContactPage({ settings }: AboutContactPageProps) {
  return (
    <section id="contact" className="max-w-6xl mx-auto px-4 sm:px-6 py-10 sm:py-14 space-y-10 scroll-mt-20">
      <div className="text-center max-w-2xl mx-auto">
        <BakeryEmblem />
        <h2 className="font-heading text-3xl sm:text-4xl font-extrabold text-[#3D1F16] tracking-tight mb-3">
          About {settings.bakeryName}
        </h2>
        <p className="text-sm sm:text-base text-[#6B5E55] leading-relaxed">{settings.aboutText}</p>
      </div>

      {/* Pickup & Delivery Info Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-[#F9F6F1] border border-[#E2D7C8] p-7 space-y-3">
          <div className="w-10 h-10 rounded-full bg-[#EFE8DE] flex items-center justify-center text-[#6E4A3A]">
            <Store className="w-5 h-5" aria-hidden="true" />
          </div>
          <h3 className="font-heading text-lg font-bold text-[#3D1F16]">Store Pickup</h3>
          <p className="text-sm text-[#6B5E55] leading-relaxed">{settings.pickupInfo}</p>
        </div>

        <div className="bg-[#F9F6F1] border border-[#E2D7C8] p-7 space-y-3">
          <div className="w-10 h-10 rounded-full bg-[#EFE8DE] flex items-center justify-center text-[#6E4A3A]">
            <Truck className="w-5 h-5" aria-hidden="true" />
          </div>
          <h3 className="font-heading text-lg font-bold text-[#3D1F16]">Local Delivery</h3>
          <p className="text-sm text-[#6B5E55] leading-relaxed">{settings.deliveryInfo}</p>
        </div>
      </div>

      {/* Contact, Hours & Location Card */}
      <div className="bg-[#F9F6F1] border border-[#E2D7C8] grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
        <div className="lg:col-span-5 p-7 sm:p-9 space-y-5">
          <h3 className="font-heading text-2xl font-extrabold text-[#3D1F16]">Visit &amp; Contact Us</h3>
          <div className="space-y-4 text-sm text-[#5C4A3E]">
            <div className="flex items-start gap-3">
              <MapPin className="w-4 h-4 text-[#6E4A3A] shrink-0 mt-1" aria-hidden="true" />
              <div>
                <p className="font-bold text-[#3D1F16]">Bakery Studio</p>
                <address className="not-italic text-[#6B5E55]">{settings.address}</address>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <Clock className="w-4 h-4 text-[#6E4A3A] shrink-0 mt-1" aria-hidden="true" />
              <div>
                <p className="font-bold text-[#3D1F16]">Opening &amp; Closing Hours</p>
                <p className="text-[#6B5E55]">{settings.storeHours}</p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <Phone className="w-4 h-4 text-[#6E4A3A] shrink-0 mt-1" aria-hidden="true" />
              <div>
                <p className="font-bold text-[#3D1F16]">Phone &amp; WhatsApp</p>
                <p className="text-[#6B5E55]">{settings.phoneDisplay}</p>
                <p>
                  <a href={`mailto:${settings.email}`} className="text-[#6B5E55] hover:underline">
                    {settings.email}
                  </a>
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-3 pt-2">
            <RequestWhatsAppButton
              message={`Hi ${settings.bakeryName}, I would like to inquire about placing an order.`}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-full bg-[#6E4A3A] hover:bg-[#4A251B] text-[#F9F6F1] text-xs font-bold uppercase tracking-wider transition-colors"
            >
              <MessageCircle className="w-4 h-4" aria-hidden="true" />
              <span>Chat on WhatsApp</span>
            </RequestWhatsAppButton>
            <a
              href={settings.mapUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-6 py-3 rounded-full border border-[#6E4A3A] text-[#4A251B] hover:bg-[#EFE8DE] text-xs font-bold uppercase tracking-wider transition-colors"
            >
              <ExternalLink className="w-4 h-4" aria-hidden="true" />
              <span>Open Map</span>
            </a>
          </div>
        </div>

        {/* Visual location card */}
        <div className="lg:col-span-7 relative min-h-[300px] bg-[#E7DDD0] flex items-center justify-center">
          <BakeryImage
            src="/src/assets/images/box_assorted_pastries_1796994987233.webp"
            alt={`${settings.bakeryName} studio`}
            className="absolute inset-0 w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-[#3D1F16]/35" />
          <div className="relative z-10 bg-[#F9F6F1]/95 backdrop-blur-sm p-6 max-w-sm text-center border border-[#E2D7C8] m-4">
            <MapPin className="w-6 h-6 text-[#6E4A3A] mx-auto mb-2" aria-hidden="true" />
            <p className="font-heading font-bold text-[#3D1F16] text-base mb-1">Find Our Kitchen</p>
            <p className="text-xs text-[#6B5E55] mb-4">{settings.address}</p>
            <a
              href="#menu"
              className="inline-block px-6 py-2 rounded-full bg-[#6E4A3A] text-[#F9F6F1] text-xs font-bold uppercase tracking-wider"
            >
              Browse Today&apos;s Menu
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
