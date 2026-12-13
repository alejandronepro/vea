"""Builds links.pptx: a menu deck whose buttons jump between slides.

Slide 1 is a menu with three buttons (to slides 3, 4 and 5 of the file; the
second slide of the file is hidden, so in the show they are 2, 3 and 4). Each
content slide has a "Menú" button (first slide) and a text link "Volver"
(last slide viewed). One button sits inside a group. Run with python-pptx:

    python3 make-links-deck.py links.pptx
"""
import sys
from pptx import Presentation
from pptx.util import Emu, Pt
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_SHAPE
from pptx.oxml.ns import qn
from lxml import etree

prs = Presentation()
prs.slide_width = Emu(12192000)
prs.slide_height = Emu(6858000)
blank = prs.slide_layouts[6]

def bg(slide, rgb):
    fill = slide.background.fill
    fill.solid()
    fill.fore_color.rgb = RGBColor.from_string(rgb)

def text(slide, s, x, y, w, h, size=44, color='FFFFFF'):
    box = slide.shapes.add_textbox(Emu(x), Emu(y), Emu(w), Emu(h))
    p = box.text_frame.paragraphs[0]
    p.text = s
    p.font.size = Pt(size)
    p.font.color.rgb = RGBColor.from_string(color)
    return box

def button(shapes, label, x, y, w, h, rgb):
    shp = shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Emu(x), Emu(y), Emu(w), Emu(h))
    shp.fill.solid()
    shp.fill.fore_color.rgb = RGBColor.from_string(rgb)
    shp.line.fill.background()
    tf = shp.text_frame
    tf.text = label
    tf.paragraphs[0].font.size = Pt(28)
    tf.paragraphs[0].font.bold = True
    tf.paragraphs[0].font.color.rgb = RGBColor(0x1a, 0x12, 0x08)
    return shp

def show_jump(shape, jump):
    cNvPr = shape._element.find('.//' + qn('p:cNvPr'))
    link = etree.SubElement(cNvPr, qn('a:hlinkClick'))
    link.set(qn('r:id'), '')
    link.set('action', 'ppaction://hlinkshowjump?jump=' + jump)

menu = prs.slides.add_slide(blank)
hidden = prs.slides.add_slide(blank)
pages = [prs.slides.add_slide(blank) for _ in range(3)]

bg(menu, '1E2F6E')
text(menu, '¿Qué sigue?', 4200000, 1300000, 4000000, 900000, 54)
colors = ['F5A623', '4FB3E8', '5FB97A']
labels = ['Himno', 'Lección', 'Misiones']
for i, (label, rgb) in enumerate(zip(labels, colors)):
    x = 1300000 + i * 3400000
    if i == 2:
        # The third button sits in a group, as buttons copied between decks often do.
        group = menu.shapes.add_group_shape()
        b = button(group.shapes, label, x, 3000000, 2800000, 1100000, rgb)
    else:
        b = button(menu.shapes, label, x, 3000000, 2800000, 1100000, rgb)
    b.click_action.target_slide = pages[i]

bg(hidden, '000000')
text(hidden, 'Oculta', 4000000, 3000000, 4000000, 900000)
hidden._element.set('show', '0')

for i, page in enumerate(pages):
    bg(page, ['5A3D1A', '163050', '1E4A2A'][i])
    text(page, labels[i], 800000, 800000, 8000000, 1200000, 60)
    home = button(page.shapes, 'Menú', 9900000, 5700000, 1800000, 700000, 'EFE9E1')
    show_jump(home, 'firstslide')
    back = text(page, 'Volver', 800000, 5800000, 2000000, 600000, 24, 'C2B8AE')
    run = back.text_frame.paragraphs[0].runs[0]
    rPr = run._r.get_or_add_rPr()
    link = etree.SubElement(rPr, qn('a:hlinkClick'))
    link.set(qn('r:id'), '')
    link.set('action', 'ppaction://hlinkshowjump?jump=lastslideviewed')

prs.save(sys.argv[1] if len(sys.argv) > 1 else 'links.pptx')
