-- The Bake Box — seed data (mirrors src/data/defaults.ts)
-- Safe to re-run: settings rows are updated in place; products only seed when empty.

update public.settings_store
set "whatsappNumber" = '919876543210',
    "storeHours" = '10:00 AM – 9:00 PM',
    "storeLocation" = 'Same-Day Pickup & Local Delivery',
    "currencySymbol" = '₹',
    "updatedAt" = now()
where id = 1;

update public.settings_customstudio
set enabled = true,
    badge = 'Bespoke Celebrations',
    heading = 'CUSTOM CAKE STUDIO',
    description = 'Planning a birthday, anniversary, or intimate celebration? Share your flavor, size, and design vision—we’ll confirm your bespoke bake directly on WhatsApp.',
    "highlight1Badge" = '24h',
    "highlight1Title" = 'Minimum Notice',
    "highlight1Sub" = 'For custom themed & multi-tier cakes',
    "highlight2Badge" = '100%',
    "highlight2Title" = 'Eggless Available',
    "highlight2Sub" = 'Every custom flavor can be baked eggless',
    occasions = '["Birthday","Anniversary","Wedding","Corporate"]'::jsonb,
    flavors = '["Belgian Dark Chocolate Truffle","Madagascar Vanilla & Fresh Cherry","Lotus Biscoff Caramel","Roasted Hazelnut Praline","Red Velvet Cream Cheese"]'::jsonb,
    sizes = '["500g (4–6 servings)","1 kg (8–12 servings)","1.5 kg (14–18 servings)","2 kg+ / Tiered Cake"]'::jsonb,
    "minNoticeDays" = 1,
    "notesPlaceholder" = 'Color palette, inscription, eggless preference, or inspiration details...',
    "submitButtonText" = 'Send Custom Cake Inquiry on WhatsApp',
    "updatedAt" = now()
where id = 1;

do $seed$
begin
  if not exists (select 1 from public.products) then
    insert into public.products
      (name, category, "basePrice", "flavorNote", description, image,
       "isVisibleInMenu", "isAvailable", "isFeatured", "egglessEnabled", "egglessPrice",
       sizes, flavours, addons)
    values
      (
        'Belgian Dark Chocolate Truffle', 'cakes', 780,
        '70% Belgian ganache and glossy dark truffle glaze',
        'Velvety layers of moist dark cocoa sponge finished with whipped dark chocolate truffle ganache and delicate gold leaf accents.',
        '/src/assets/images/hero_chocolate_truffle_1796994986907.jpg',
        true, true, true, true, 50,
        '[{"label":"500g","price":780},{"label":"1 kg","price":1350}]'::jsonb,
        '[{"label":"Classic 70% Dark","price":0},{"label":"Hazelnut Crunch","price":120}]'::jsonb,
        '[{"label":"Gold Drip Finish","price":100},{"label":"Birthday Topper","price":80}]'::jsonb
      ),
      (
        'Classic Cherry & Vanilla Layer Cake', 'cakes', 750,
        'Madagascar vanilla bean, macerated cherries & chantilly',
        'Signature soft vanilla bean sponge layered with house-simmered tart cherries and lightly whipped ivory chantilly cream.',
        '/src/assets/images/cake_cherry_vanilla_1796994987226.jpg',
        true, true, true, true, 0,
        '[{"label":"500g","price":750},{"label":"1 kg","price":1280}]'::jsonb,
        '[{"label":"Vanilla & Sour Cherry","price":0},{"label":"Dark Cocoa & Cherry","price":90}]'::jsonb,
        '[{"label":"Extra Fresh Cherries","price":120},{"label":"Gift Ribbon Box","price":60}]'::jsonb
      ),
      (
        'Biscoff Caramel Bento Cake', 'cakes', 520,
        'Spiced caramelized biscuit butter, sea-salt caramel & crumble',
        'Brown-butter vanilla bento cake layered with whipped spiced cookie butter mascarpone and finished with a warm caramel drip.',
        '/src/assets/images/cake_biscoff_bento_1796994986995.jpg',
        true, true, false, true, 0,
        '[{"label":"Bento (300g)","price":520},{"label":"500g Cake","price":850}]'::jsonb,
        '[{"label":"Biscoff Caramel","price":0},{"label":"Biscoff Espresso","price":60}]'::jsonb,
        '[{"label":"Mini Candles Pack","price":40}]'::jsonb
      ),
      (
        'Assorted Pastry Keepsake Box', 'boxes', 480,
        'Burnt Basque cheesecake, dark chocolate ganache & hazelnut choux',
        'Packed in a signature biscuit-toned gift box—a curated tasting flight of Basque cheesecake slices, chocolate tarts, and hazelnut praline choux.',
        '/src/assets/images/box_assorted_pastries_1796994987233.jpg',
        true, true, false, true, 0,
        '[{"label":"Box of 4","price":480},{"label":"Box of 8","price":890}]'::jsonb,
        '[{"label":"Chef’s Assortment","price":0},{"label":"All Chocolate Box","price":70}]'::jsonb,
        '[{"label":"Handwritten Gift Card","price":30}]'::jsonb
      ),
      (
        'Pistachio Raspberry Tartlet', 'pastries', 290,
        'Roasted green pistachio frangipane & fresh raspberries',
        'Crisp butter pastry shell filled with roasted pistachio frangipane cream and topped with fresh crimson raspberries.',
        '/src/assets/images/pastry_pistachio_tart_1796994986663.jpg',
        true, true, false, true, 0,
        '[{"label":"Single Tartlet","price":290},{"label":"Box of 2","price":550}]'::jsonb,
        '[{"label":"Pistachio & Raspberry","price":0},{"label":"Pistachio Dark Drizzle","price":40}]'::jsonb,
        '[{"label":"Gift Sleeve","price":30}]'::jsonb
      );
  end if;
end $seed$;
