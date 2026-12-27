# Generate genuine pixel-encoded image fixtures; never contacts application storage.
from pathlib import Path
from PIL import Image

out = Path(__file__).parent / 'fixtures' / 'product-photos'
out.mkdir(parents=True, exist_ok=True)
image = Image.new('RGB', (3, 2), (16, 90, 200))
for fmt, ext in [('JPEG', 'jpg'), ('PNG', 'png'), ('WEBP', 'webp')]:
    image.save(out / ('TEST_real.' + ext), format=fmt)
print('Generated genuine 3x2 JPEG/PNG/WebP fixtures')