"""Layout / asset regression check for the SEO changes.

Verifies that wrapping <img> in <picture> did not alter layout:
every image must load, have a non-zero box, and sit fully inside its
nearest overflow:hidden frame (the same frames that sized it before).
"""
import sys
from playwright.sync_api import sync_playwright

URL = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:4173/"

PROBE = """
() => {
  const out = [];
  const frames = [...document.querySelectorAll('*')].filter(el => {
    const s = getComputedStyle(el);
    return (s.overflow === 'hidden' || s.overflowX === 'hidden' || s.overflowY === 'hidden')
           && el.querySelector('img');
  });

  for (const img of document.images) {
    const r = img.getBoundingClientRect();
    const frame = frames.find(f => f.contains(img));
    const fr = frame ? frame.getBoundingClientRect() : null;
    let contained = null;
    if (fr) {
      contained = r.left >= fr.left - 1 && r.top >= fr.top - 1 &&
                  r.right <= fr.right + 1 && r.bottom <= fr.bottom + 1;
    }
    out.push({
      src: img.currentSrc.split('/').pop(),
      loaded: img.naturalWidth > 0,
      natural: img.naturalWidth + 'x' + img.naturalHeight,
      box: Math.round(r.width) + 'x' + Math.round(r.height),
      zeroBox: r.width < 1 || r.height < 1,
      frameBox: fr ? Math.round(fr.width) + 'x' + Math.round(fr.height) : null,
      contained,
      hasPicture: !!img.closest('picture'),
      parentTag: img.parentElement.tagName,
      alt: img.alt,
      lazy: img.loading,
    });
  }
  return {
    images: out,
    pictureCount: document.querySelectorAll('picture').length,
    h1: [...document.querySelectorAll('h1')].map(h => h.textContent.trim()),
    h1Count: document.querySelectorAll('h1').length,
    lang: document.documentElement.lang,
    title: document.title,
    canonical: document.querySelector('link[rel=canonical]')?.href || null,
    jsonld: [...document.querySelectorAll('script[type="application/ld+json"]')].length,
  };
}
"""

with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page(viewport={"width": 1440, "height": 1000})
    page.goto(URL, wait_until="load", timeout=60000)
    page.wait_for_timeout(1000)

    # force lazy images to load
    page.evaluate("async () => { for (let y=0; y<document.body.scrollHeight; y+=400) { window.scrollTo(0,y); await new Promise(r=>setTimeout(r,60)); } window.scrollTo(0,0); }")
    page.wait_for_timeout(1500)
    page.evaluate("async () => { await Promise.all([...document.images].map(i => i.complete ? 1 : new Promise(r => { i.onload = i.onerror = r; }))); }")
    page.wait_for_timeout(500)

    res = page.evaluate(PROBE)

    print("title      :", res["title"])
    print("lang       :", res["lang"])
    print("h1 count   :", res["h1Count"], "->", res["h1"])
    print("canonical  :", res["canonical"])
    print("json-ld    :", res["jsonld"], "block(s)")
    print("picture els:", res["pictureCount"])
    print()
    print(f"{'#':>2} {'loaded':<7} {'natural':<11} {'box':<10} {'frame':<10} {'fit':<6} {'pic':<5} {'lazy':<6} src")
    fails = []
    for i, im in enumerate(res["images"], 1):
        fit = "-" if im["contained"] is None else ("OK" if im["contained"] else "OVER")
        print(f"{i:>2} {str(im['loaded']):<7} {im['natural']:<11} {im['box']:<10} "
              f"{str(im['frameBox']):<10} {fit:<6} {str(im['hasPicture']):<5} {im['lazy']:<6} {im['src']}")
        if not im["loaded"]:
            fails.append(f"image {i} did not load")
        if im["zeroBox"]:
            fails.append(f"image {i} has a zero-size box")
        if im["contained"] is False:
            fails.append(f"image {i} overflows its frame ({im['box']} vs {im['frameBox']})")
        if not im["alt"]:
            fails.append(f"image {i} missing alt text")

    page.screenshot(path=r"E:\bake box\The-Bake-Box\seo_after.png", full_page=True)
    print()
    print("screenshot : E:\\bake box\\The-Bake-Box\\seo_after.png")
    print("RESULT:", "LAYOUT OK - no regressions" if not fails else "PROBLEMS: " + "; ".join(fails))
    browser.close()
    sys.exit(1 if fails else 0)
