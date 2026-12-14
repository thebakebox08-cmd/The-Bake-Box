import io, json, re, sys

p = r"E:\bake box\The-Bake-Box\index.html"
t = io.open(p, encoding="utf-8").read()

ok = True


def check(label, cond, detail=""):
    global ok
    ok = ok and bool(cond)
    print(("PASS  " if cond else "FAIL  ") + label + (("  -> " + detail) if detail else ""))


# --- meta ---
m = re.search(r'name="description"\s+content="([^"]+)"', t)
desc = m.group(1) if m else ""
check("meta description present", bool(desc))
check("meta description <= 160 chars", len(desc) <= 160, f"{len(desc)} chars")
check("robots meta index,follow", 'name="robots" content="index, follow"' in t)
check("canonical tag", 'rel="canonical"' in t)
check("sitemap link", 'rel="sitemap"' in t)
check("og:url", 'property="og:url"' in t)

# --- absolute image urls ---
og = re.search(r'property="og:image"\s+content="([^"]+)"', t)
tw = re.search(r'name="twitter:image"\s+content="([^"]+)"', t)
for name, v in (("og:image", og and og.group(1)), ("twitter:image", tw and tw.group(1))):
    check(f"{name} absolute", bool(v) and v.startswith("https://"), str(v))

# --- heading ---
# The h1 is rendered by React (HeroBento.tsx); index.html's #root is empty by
# design, so we assert exactly one h1 in the component and no duplicate in the
# static shell (which React would wipe on mount anyway).
hb = io.open(r"E:\bake box\The-Bake-Box\src\components\HeroBento.tsx", encoding="utf-8").read()
check("exactly one h1 in HeroBento.tsx", hb.count("<h1") == 1, str(hb.count("<h1")))
check("no duplicate static h1 in shell", "<h1" not in t[t.index("<body") :])
check("h1 carries descriptive keywords",
      "ARTISANAL CAKES" in hb and "PASTRIES" in hb)

# --- json-ld ---
blocks = re.findall(r'<script type="application/ld\+json">(.*?)</script>', t, re.S)
check("json-ld blocks == 2", len(blocks) == 2, str(len(blocks)))
parsed = []
for i, b in enumerate(blocks):
    try:
        parsed.append(json.loads(b))
        print(f"PASS  json-ld block {i+1} parses as JSON")
    except Exception as e:
        ok = False
        print(f"FAIL  json-ld block {i+1}: {e}")

if parsed:
    bakery = parsed[0]
    check("Bakery @type", bakery.get("@type") == "Bakery")
    check("Bakery url", bakery.get("url") == "https://the-bake-box.thebakebox08.workers.dev/")
    check("Bakery telephone", bool(bakery.get("telephone")))
    items = bakery.get("hasOfferCatalog", {}).get("itemListElement", [])
    check("5 offers present", len(items) == 5, str(len(items)))
    priced = [o for o in items if o.get("price") and o.get("priceCurrency")]
    check("every offer has price + currency", len(priced) == len(items))
    avail = [o for o in items if o.get("availability")]
    check("every offer has availability", len(avail) == len(items))
    imgs = [o["itemOffered"]["image"] for o in items if "image" in o.get("itemOffered", {})]
    check("every product has absolute image", len(imgs) == len(items) and all(
        i.startswith("https://") for i in imgs))

if len(parsed) > 1:
    bc = parsed[1]
    check("BreadcrumbList @type", bc.get("@type") == "BreadcrumbList")
    check("breadcrumb positions 1..4",
          [e.get("position") for e in bc.get("itemListElement", [])] == [1, 2, 3, 4])

# --- performance attributes ---
pi = io.open(r"E:\bake box\The-Bake-Box\src\components\ProductImage.tsx", encoding="utf-8").read()
check("ProductImage defaults to lazy loading", bool(re.search(r"loading\s*=\s*['\"]lazy['\"]", pi)))
check("ProductImage sets decoding=async", 'decoding="async"' in pi)
check("ProductImage sets fetchPriority", "fetchPriority={fetchPriority}" in pi)
check("ProductImage offers webp <source>", '<source srcSet={webp} type="image/webp" />' in pi)
check("hero image is eager + high priority",
      'loading="eager"' in hb and 'fetchPriority="high"' in hb)

# --- assets exist ---
import os
imgdir = r"E:\bake box\The-Bake-Box\src\assets\images"
jpgs = sorted(f for f in os.listdir(imgdir) if f.endswith(".jpg"))
webps = sorted(f for f in os.listdir(imgdir) if f.endswith(".webp"))
check("webp sibling for every jpg",
      [os.path.splitext(j)[0] for j in jpgs] == [os.path.splitext(w)[0] for w in webps],
      f"{len(jpgs)} jpg / {len(webps)} webp")

print()
print("RESULT:", "ALL CHECKS PASSED" if ok else "SOME CHECKS FAILED")
sys.exit(0 if ok else 1)
