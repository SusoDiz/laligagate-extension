#!/usr/bin/env python3
"""Generate 16x16, 48x48, and 128x128 RGBA PNG icons for #LaLigaGate."""

from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
ICONS_DIR = ROOT / "icons"
ICON_NAMES = ("cf-off", "cf-on", "cf-warning", "cf-blocked")
SIZES = (16, 48, 128)


def main() -> None:
    ICONS_DIR.mkdir(exist_ok=True)

    for name in ICON_NAMES:
        root_src = ROOT / f"{name}.png"
        icons_src = ICONS_DIR / f"{name}-128.png"
        src = root_src if root_src.exists() else icons_src

        if not src.exists():
            raise FileNotFoundError(f"Source icon not found: {src}")

        with Image.open(src) as img:
            base = img.convert("RGBA")
            for size in SIZES:
                out_path = ICONS_DIR / f"{name}-{size}.png"
                if base.size == (size, size):
                    resized = base.copy()
                else:
                    resized = base.resize((size, size), Image.Resampling.LANCZOS)
                resized.save(out_path, format="PNG", optimize=True)
                print(f"Generated {out_path.relative_to(ROOT)} ({size}x{size})")


if __name__ == "__main__":
    main()
