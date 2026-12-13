"""Generate the PWA icon set without external services.

Run from the project root:
    python3 scripts/generate-icons.py
"""

from __future__ import annotations

import math
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
ICONS = ROOT / "public" / "icons"
ICONS.mkdir(parents=True, exist_ok=True)

FOREST_TOP = (46, 92, 70)
FOREST_BOTTOM = (30, 66, 50)
GOLD = (197, 164, 109)
CANVAS = (250, 248, 244)


def gradient(size: int) -> Image.Image:
    image = Image.new("RGBA", (size, size), FOREST_BOTTOM + (255,))
    draw = ImageDraw.Draw(image)
    for y in range(size):
        ratio = y / max(1, size - 1)
        # Smooth vertical blend between the two brand greens.
        eased = ratio * ratio * (3 - 2 * ratio)
        color = tuple(
            round(FOREST_TOP[i] + (FOREST_BOTTOM[i] - FOREST_TOP[i]) * eased) for i in range(3)
        )
        draw.line([(0, y), (size, y)], fill=color + (255,))
    return image


def add_light(image: Image.Image, size: int) -> None:
    overlay = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)
    draw.ellipse(
        (-size * 0.35, -size * 0.45, size * 0.65, size * 0.55),
        fill=(255, 255, 255, 22),
    )
    draw.ellipse(
        (size * 0.55, size * 0.6, size * 1.25, size * 1.3),
        fill=(0, 0, 0, 26),
    )
    overlay = overlay.filter(ImageFilter.GaussianBlur(size * 0.18))
    image.alpha_composite(overlay)


def add_pattern(image: Image.Image, size: int) -> None:
    overlay = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)
    step = size // 18
    radius = max(1, size // 400)
    for y in range(step, size, step):
        for x in range(step, size, step):
            draw.ellipse((x - radius, y - radius, x + radius, y + radius), fill=GOLD + (18,))
    image.alpha_composite(overlay)


def star_points(cx: float, cy: float, outer: float, inner: float) -> list[tuple[float, float]]:
    points = []
    for index in range(16):
        angle = -math.pi / 2 + index * math.pi / 8
        radius = outer if index % 2 == 0 else inner
        points.append((cx + math.cos(angle) * radius, cy + math.sin(angle) * radius))
    return points


def draw_mark(image: Image.Image, size: int, scale: float = 1.0) -> None:
    overlay = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)
    center = size / 2
    outer = size * 0.305 * scale
    inner = outer * 0.4142
    width = max(2, round(size * 0.021 * scale))

    # Soft halo behind the star.
    halo = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    halo_draw = ImageDraw.Draw(halo)
    halo_draw.ellipse(
        (center - outer * 1.15, center - outer * 1.15, center + outer * 1.15, center + outer * 1.15),
        fill=GOLD + (26,),
    )
    overlay.alpha_composite(halo.filter(ImageFilter.GaussianBlur(size * 0.035)))

    draw.polygon(star_points(center, center, outer, inner), outline=GOLD + (255,), width=width)
    # Thin outer ring for depth.
    ring = outer * 1.14
    draw.ellipse(
        (center - ring, center - ring, center + ring, center + ring),
        outline=GOLD + (70,),
        width=max(1, round(size * 0.004)),
    )
    dot = size * 0.056 * scale
    draw.ellipse((center - dot, center - dot, center + dot, center + dot), fill=GOLD + (255,))
    image.alpha_composite(overlay)


def build(size: int, scale: float = 1.0) -> Image.Image:
    # Render at high resolution then downscale for clean edges.
    work = max(size * 2, 1024)
    image = gradient(work)
    add_light(image, work)
    add_pattern(image, work)
    draw_mark(image, work, scale)
    return image.resize((size, size), Image.LANCZOS).convert("RGB")


def main() -> None:
    build(512).save(ICONS / "icon-512.png", optimize=True)
    build(192).save(ICONS / "icon-192.png", optimize=True)
    build(512, 0.78).save(ICONS / "maskable-512.png", optimize=True)
    build(192, 0.78).save(ICONS / "maskable-192.png", optimize=True)
    build(180).save(ICONS / "apple-touch-icon.png", optimize=True)
    build(32).save(ICONS / "favicon-32.png", optimize=True)

    print("Generated:", ", ".join(sorted(path.name for path in ICONS.glob("*.png"))))


if __name__ == "__main__":
    main()
