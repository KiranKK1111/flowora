"""Renders the installer artwork in src-tauri/installer/ from scripts/installer-art.html.

Run after changing the design:  python scripts/make-installer-art.py
Needs Python with Playwright and Microsoft Edge (present on Windows 10 and 11).

The bitmaps are drawn at twice their nominal size. The installer scales them to
fit, so they stay sharp on high-DPI screens.
"""
import base64
import pathlib

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "src-tauri" / "installer"
SCALE = 2

OUT.mkdir(exist_ok=True)
with sync_playwright() as p:
    browser = p.chromium.launch(channel="msedge")
    page = browser.new_page()
    page.goto((ROOT / "scripts" / "installer-art.html").as_uri())
    for name in ("sidebar", "header"):
        art = page.evaluate("([n, s]) => window.render(n, s)", [name, SCALE])
        (OUT / f"{name}.bmp").write_bytes(base64.b64decode(art["bmp"]))
        (OUT / f"{name}-preview.png").write_bytes(base64.b64decode(art["png"]))
        print(f"wrote {name}.bmp")
    browser.close()
