import sys, time
from pdf2docx import Converter

t0 = time.time()
cv = Converter("/tmp/p26115.pdf")
cv.convert("/tmp/p26115-converted.docx")
cv.close()
print(f"converted in {time.time()-t0:.1f}s")

# inspect result
from docx import Document
doc = Document("/tmp/p26115-converted.docx")
print("paragraphs:", len(doc.paragraphs))
print("tables:", len(doc.tables))
import zipfile
z = zipfile.ZipFile("/tmp/p26115-converted.docx")
imgs = [n for n in z.namelist() if n.startswith("word/media/")]
print("images kept:", len(imgs))
words = sum(len(p.text.split()) for p in doc.paragraphs)
print("words:", words)
