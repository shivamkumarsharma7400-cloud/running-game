import os
import sys
from PIL import Image, ImageDraw

SRC_IMAGE = sys.argv[1] if len(sys.argv) > 1 else ""
RES_DIR = os.path.abspath(
    os.path.join(os.path.dirname(__file__), "..", "android", "app", "src", "main", "res")
)
PUBLIC_ICON = os.path.abspath(
    os.path.join(os.path.dirname(__file__), "..", "public", "icon.png")
)

DENSITIES = {
    "mipmap-mdpi": (48, 108),
    "mipmap-hdpi": (72, 162),
    "mipmap-xhdpi": (96, 216),
    "mipmap-xxhdpi": (144, 324),
    "mipmap-xxxhdpi": (192, 432),
}


def crop_square_portrait(img: Image.Image) -> Image.Image:
    w, h = img.size
    side = min(w, h)
    left = (w - side) // 2
    # Bias slightly upward so Tanjiro's spiky hair + face + haori collar are centered
    top = max(0, int((h - side) * 0.16))
    return img.crop((left, top, left + side, top + side)).convert("RGBA")


def round_mask_image(square: Image.Image, size: int) -> Image.Image:
    resized = square.resize((size, size), Image.Resampling.LANCZOS)
    mask = Image.new("L", (size, size), 0)
    draw = ImageDraw.Draw(mask)
    draw.ellipse((0, 0, size - 1, size - 1), fill=255)
    out = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    out.paste(resized, (0, 0), mask)
    return out


def rounded_rect_image(square: Image.Image, size: int) -> Image.Image:
    resized = square.resize((size, size), Image.Resampling.LANCZOS)
    mask = Image.new("L", (size, size), 0)
    draw = ImageDraw.Draw(mask)
    radius = max(4, int(size * 0.2))
    draw.rounded_rectangle((0, 0, size - 1, size - 1), radius=radius, fill=255)
    out = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    out.paste(resized, (0, 0), mask)
    return out


def adaptive_foreground(square: Image.Image, fg_size: int) -> Image.Image:
    # Seamless full-bleed portrait: Tanjiro's face & hair naturally sit inside Android's 66% safe mask
    return square.resize((fg_size, fg_size), Image.Resampling.LANCZOS)


def main():
    if not SRC_IMAGE or not os.path.exists(SRC_IMAGE):
        raise FileNotFoundError(f"Source image not found: {SRC_IMAGE}")

    img = Image.open(SRC_IMAGE)
    square = crop_square_portrait(img)

    # Save web favicon / app icon
    square.resize((256, 256), Image.Resampling.LANCZOS).save(PUBLIC_ICON, "PNG")
    print(f"Saved web icon: {PUBLIC_ICON}")

    for folder, (legacy_sz, fg_sz) in DENSITIES.items():
        dpath = os.path.join(RES_DIR, folder)
        os.makedirs(dpath, exist_ok=True)
        rounded_rect_image(square, legacy_sz).save(os.path.join(dpath, "ic_launcher.png"), "PNG")
        round_mask_image(square, legacy_sz).save(os.path.join(dpath, "ic_launcher_round.png"), "PNG")
        adaptive_foreground(square, fg_sz).save(os.path.join(dpath, "ic_launcher_foreground.png"), "PNG")
        print(f"Generated icons in {folder} ({legacy_sz}px / {fg_sz}px)")


if __name__ == "__main__":
    main()
