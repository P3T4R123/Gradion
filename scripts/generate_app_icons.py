from __future__ import annotations

import argparse
from pathlib import Path

from PIL import Image


ROOT = Path(__file__).resolve().parents[1]

WEB_TARGETS = {
    "public/icons/icon-192.png": ("cover", 192),
    "public/icons/icon-512.png": ("cover", 512),
    "public/icons/icon-maskable-512.png": ("contain", 512),
    "public/favicon.png": ("cover", 64),
    "public/apple-touch-icon.png": ("cover", 180),
}

ANDROID_LAUNCHER_TARGETS = {
    "android/twa/store_icon.png": 512,
    "android/twa/app/src/main/res/mipmap-mdpi/ic_launcher.png": 48,
    "android/twa/app/src/main/res/mipmap-hdpi/ic_launcher.png": 72,
    "android/twa/app/src/main/res/mipmap-xhdpi/ic_launcher.png": 96,
    "android/twa/app/src/main/res/mipmap-xxhdpi/ic_launcher.png": 144,
    "android/twa/app/src/main/res/mipmap-xxxhdpi/ic_launcher.png": 192,
}

ANDROID_MASKABLE_TARGETS = {
    "android/twa/app/src/main/res/mipmap-mdpi/ic_maskable.png": 82,
    "android/twa/app/src/main/res/mipmap-hdpi/ic_maskable.png": 123,
    "android/twa/app/src/main/res/mipmap-xhdpi/ic_maskable.png": 164,
    "android/twa/app/src/main/res/mipmap-xxhdpi/ic_maskable.png": 246,
    "android/twa/app/src/main/res/mipmap-xxxhdpi/ic_maskable.png": 328,
}

ANDROID_SPLASH_TARGETS = {
    "android/twa/app/src/main/res/drawable-mdpi/splash.png": 300,
    "android/twa/app/src/main/res/drawable-hdpi/splash.png": 450,
    "android/twa/app/src/main/res/drawable-xhdpi/splash.png": 600,
    "android/twa/app/src/main/res/drawable-xxhdpi/splash.png": 900,
    "android/twa/app/src/main/res/drawable-xxxhdpi/splash.png": 1200,
}


def center_square(image: Image.Image) -> Image.Image:
    width, height = image.size
    side = min(width, height)
    left = (width - side) // 2
    top = (height - side) // 2
    return image.crop((left, top, left + side, top + side))


def render_cover(base: Image.Image, size: int) -> Image.Image:
    return base.resize((size, size), Image.Resampling.LANCZOS)


def render_contain(base: Image.Image, size: int, scale: float, background=(0, 0, 0, 0)) -> Image.Image:
    canvas = Image.new("RGBA", (size, size), background)
    inner = max(1, int(size * scale))
    icon = base.resize((inner, inner), Image.Resampling.LANCZOS)
    offset = ((size - inner) // 2, (size - inner) // 2)
    canvas.paste(icon, offset, icon)
    return canvas


def write_image(image: Image.Image, rel_path: str) -> None:
    out = ROOT / rel_path
    out.parent.mkdir(parents=True, exist_ok=True)
    image.save(out, "PNG")
    print(f"wrote {rel_path}")


def main() -> None:
    parser = argparse.ArgumentParser(description="Generate web + Android icon assets from a single PNG source.")
    parser.add_argument("--source", required=True, help="Path to source PNG (1024x1024 recommended).")
    args = parser.parse_args()

    source = Path(args.source)
    if not source.is_absolute():
        source = ROOT / source
    if not source.exists():
        raise SystemExit(f"Source image not found: {source}")

    with Image.open(source) as src:
        base = center_square(src.convert("RGBA"))

    for rel_path, (mode, size) in WEB_TARGETS.items():
        image = render_cover(base, size) if mode == "cover" else render_contain(base, size, scale=0.84)
        write_image(image, rel_path)

    for rel_path, size in ANDROID_LAUNCHER_TARGETS.items():
        write_image(render_cover(base, size), rel_path)

    for rel_path, size in ANDROID_MASKABLE_TARGETS.items():
        write_image(render_contain(base, size, scale=0.84), rel_path)

    for rel_path, size in ANDROID_SPLASH_TARGETS.items():
        write_image(render_contain(base, size, scale=0.74), rel_path)


if __name__ == "__main__":
    main()
