"""Makes the DOCX files used by the compatibility tests, with producers other than Baobab Office.

    pip install python-docx && python3 scripts/make-fixtures.py

python-docx starts from a template that Microsoft Word saved; LibreOffice writes its own flavour of DOCX.
"""
import struct, subprocess, tempfile, zlib
from pathlib import Path
from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_COLOR_INDEX, WD_BREAK
from docx.enum.section import WD_ORIENT
from docx.shared import Pt, RGBColor, Inches, Mm

OUT = Path(__file__).parent.parent / 'packages/docs/test/fixtures'

def png(w, h, rgb):
    chunk = lambda t, d: struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d))
    rows = (b'\0' + bytes(rgb) * w) * h
    return b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(rows)) + chunk(b'IEND', b'')

with tempfile.TemporaryDirectory() as tmp:
    picture = Path(tmp) / 'green.png'
    picture.write_bytes(png(120, 60, (46, 139, 87)))
    d = Document()
    d.core_properties.title = 'Farm report'
    d.add_heading('Farm report 2026', 1)
    p = d.add_paragraph('Rice grew by ')
    p.add_run('12 percent').bold = True
    r = p.add_run(' in Lofa.'); r.italic = True; r.font.color.rgb = RGBColor(0xB3, 0x32, 0x1F); r.font.size = Pt(14)
    p.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
    p.add_run(' Marked').font.highlight_color = WD_COLOR_INDEX.YELLOW
    d.add_heading('Crops', 2)
    for t in ('Rice', 'Cassava'): d.add_paragraph(t, style='List Bullet')
    for t in ('Plant', 'Weed', 'Harvest'): d.add_paragraph(t, style='List Number')
    t = d.add_table(rows=3, cols=3, style='Table Grid')
    for i, row in enumerate(t.rows):
        for j, c in enumerate(row.cells): c.text = f'R{i+1}C{j+1}'
    t.cell(0, 0).merge(t.cell(0, 1)); t.cell(1, 2).merge(t.cell(2, 2))
    d.add_picture(str(picture), width=Inches(1))
    d.add_paragraph('Before').add_run().add_break(WD_BREAK.PAGE)
    s = d.sections[0]
    s.orientation, s.page_width, s.page_height = WD_ORIENT.LANDSCAPE, Mm(297), Mm(210)
    s.left_margin = Mm(20)
    s.header.paragraphs[0].text = 'Ministry of Agriculture'
    s.footer.paragraphs[0].text = 'Confidential'
    d.add_paragraph('Naïve façade — “quotes”, العربية, Ɛʋɛ, 你好')
    d.save(OUT / 'word-template.docx')

    html = Path(tmp) / 'libreoffice.html'
    html.write_text('''<html><head><meta charset="utf-8"><title>Minutes</title></head><body><h1>Minutes</h1><p>Present: <b>Ama</b>, <i>Kofi</i>, <u>Zawadi</u>. See <a href="https://example.org/agenda">the agenda</a>.</p>
<ol><li>Budget<ul><li>Fuel</li><li>Seed</li></ul></li><li>Any other business</li></ol>
<table border="1"><tr><th>Item</th><th>Cost</th></tr><tr><td>Seed</td><td align="right">1,500</td></tr></table><p align="center">Signed</p></body></html>''', encoding='utf-8')
    subprocess.run(['soffice', f'-env:UserInstallation=file://{tmp}/profile', '--headless', '--infilter=HTML (StarWriter)', '--convert-to', 'docx:MS Word 2007 XML', '--outdir', str(OUT), str(html)], check=True, capture_output=True)
