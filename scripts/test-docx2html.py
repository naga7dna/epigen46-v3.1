"""Test docx→html via mammoth (fixed image handler)."""
import mammoth, base64

def img_handler(img):
    with img.open() as f:
        data = base64.b64encode(f.read()).decode()
    return {"src": "data:" + img.content_type + ";base64," + data}

with open("/tmp/p26115-converted.docx", "rb") as f:
    result = mammoth.convert_to_html(f, convert_image=mammoth.images.img_element(img_handler))
html = result.value
print("html length:", len(html))
print("images embedded:", html.count("<img"))
print("tables:", html.count("<table"))
import re
text = re.sub(r"<[^>]+>", " ", html)
print("words:", len(text.split()))
