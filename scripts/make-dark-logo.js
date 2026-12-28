const { execSync } = require("child_process");
const fs = require("fs");

/**
 * Build epigen46-logo-dark.png: transparent background + light-teal tinted
 * marks, for use on dark surfaces (login page header + watermark).
 * The source logo has an opaque white background and dark teal/blue marks.
 */
try {
  execSync(
    `python3 - << 'PYEOF'
from PIL import Image

src = Image.open("public/epigen46-logo.png").convert("RGBA")
w, h = src.size
out = Image.new("RGBA", (w, h), (0, 0, 0, 0))
sp, op = src.load(), out.load()

# light teal -> white ramp for the tinted version
TINT = (224, 255, 248)

for y in range(h):
    for x in range(w):
        r, g, b, a = sp[x, y]
        # near-white (background + antialias highlights) -> transparent
        if r > 242 and g > 242 and b > 238:
            continue
        # darkness of the pixel -> opacity of the light mark
        lum = (r * 299 + g * 587 + b * 114) / 1000
        alpha = max(28, min(255, int(255 - lum * 0.82)))
        # keep a hint of the original hue: blend tint toward original color
        nr = int(TINT[0] * 0.86 + r * 0.14)
        ng = int(TINT[1] * 0.86 + g * 0.14)
        nb = int(TINT[2] * 0.86 + b * 0.14)
        op[x, y] = (nr, ng, nb, alpha)

out.save("public/epigen46-logo-dark.png")
print("saved dark logo", out.size)
PYEOF`,
    { stdio: "inherit" }
  );
  const stat = fs.statSync("public/epigen46-logo-dark.png");
  console.log("OK:", (stat.size / 1024).toFixed(0) + "KB");
} catch (e) {
  console.error("FAILED", e.message);
  process.exit(1);
}
