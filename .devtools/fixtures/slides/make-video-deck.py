"""Builds video.pptx, the fixture for .devtools/video-smoke.mjs.

    python3 make-video-deck.py   (needs python-pptx and ffmpeg)

Four slides, the second hidden, so the show has three:
  1. text only
  2. hidden, with a video (must not shift the others)
  3. a video that starts on the next press ("In click sequence"), 80% volume
  4. a video inside a scaled group that starts by itself, loops, trimmed 1 s
"""
import copy
import os
import subprocess
import tempfile

from lxml import etree
from pptx import Presentation
from pptx.util import Inches, Pt

here = os.path.dirname(os.path.abspath(__file__))
work = tempfile.mkdtemp()
clip = os.path.join(work, 'clip.mp4')
poster = os.path.join(work, 'poster.png')
subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=640x360:rate=25:duration=6',
                '-f', 'lavfi', '-i', 'sine=frequency=440:duration=6', '-c:v', 'libx264', '-pix_fmt', 'yuv420p',
                '-preset', 'veryfast', '-crf', '32', '-c:a', 'aac', '-b:a', '64k', '-shortest', '-movflags', '+faststart', clip],
               check=True)
subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', clip, '-frames:v', '1', poster], check=True)

P = 'http://schemas.openxmlformats.org/presentationml/2006/main'
A = 'http://schemas.openxmlformats.org/drawingml/2006/main'
NS = {'p': P, 'a': A}

prs = Presentation()
prs.slide_width = Inches(13.333)
prs.slide_height = Inches(7.5)
blank = prs.slide_layouts[6]


def title(slide, text):
    box = slide.shapes.add_textbox(Inches(0.8), Inches(0.4), Inches(11.7), Inches(1))
    box.text_frame.text = text
    box.text_frame.paragraphs[0].runs[0].font.size = Pt(40)


def timing(spid, click, loop):
    group_cond = '<p:cond delay="indefinite"/>' + ('' if click else '<p:cond evt="onBegin" delay="0"><p:tn val="2"/></p:cond>')
    node_type = 'clickEffect' if click else 'afterEffect'
    repeat = ' repeatCount="indefinite"' if loop else ''
    return etree.fromstring(f'''<p:timing xmlns:p="{P}"><p:tnLst><p:par><p:cTn id="1" dur="indefinite" restart="never" nodeType="tmRoot"><p:childTnLst>
<p:seq concurrent="1" nextAc="seek"><p:cTn id="2" dur="indefinite" nodeType="mainSeq"><p:childTnLst>
<p:par><p:cTn id="3" fill="hold"><p:stCondLst>{group_cond}</p:stCondLst><p:childTnLst>
<p:par><p:cTn id="4" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst>
<p:par><p:cTn id="5" presetID="1" presetClass="mediacall" presetSubtype="0" fill="hold" nodeType="{node_type}"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst>
<p:cmd type="call" cmd="playFrom(0.0)"><p:cBhvr><p:cTn id="6" dur="6000" fill="hold"/><p:tgtEl><p:spTgt spid="{spid}"/></p:tgtEl></p:cBhvr></p:cmd>
</p:childTnLst></p:cTn></p:par></p:childTnLst></p:cTn></p:par></p:childTnLst></p:cTn></p:par>
</p:childTnLst></p:cTn><p:prevCondLst><p:cond evt="onPrev" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:prevCondLst><p:nextCondLst><p:cond evt="onNext" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:nextCondLst></p:seq>
<p:video><p:cMediaNode vol="80000"><p:cTn id="7"{repeat} fill="hold" display="0"><p:stCondLst><p:cond delay="indefinite"/></p:stCondLst></p:cTn><p:tgtEl><p:spTgt spid="{spid}"/></p:tgtEl></p:cMediaNode></p:video>
</p:childTnLst></p:cTn></p:par></p:tnLst></p:timing>''')


def set_timing(slide, element):
    sld = slide._element
    for old in sld.findall('p:timing', NS):
        sld.remove(old)
    sld.append(element)


# 1. Text only.
s1 = prs.slides.add_slide(blank)
title(s1, 'Video de prueba')
s1.notes_slide.notes_text_frame.text = 'Bienvenida.'

# 2. Hidden, with a video.
s2 = prs.slides.add_slide(blank)
title(s2, 'Oculta')
s2.shapes.add_movie(clip, Inches(1), Inches(1.5), Inches(6), Inches(3.375), poster_frame_image=poster, mime_type='video/mp4')
s2._element.set('show', '0')

# 3. Starts on the next press.
s3 = prs.slides.add_slide(blank)
title(s3, 'Video al pulsar')
movie = s3.shapes.add_movie(clip, Inches(1), Inches(1.5), Inches(6), Inches(3.375), poster_frame_image=poster, mime_type='video/mp4')
set_timing(s3, timing(movie.shape_id, click=True, loop=False))
s3.notes_slide.notes_text_frame.text = 'Pulsar para reproducir el video.'

# 4. Inside a group drawn at half scale, starts by itself, loops, trimmed.
s4 = prs.slides.add_slide(blank)
title(s4, 'Video automático')
movie = s4.shapes.add_movie(clip, 0, 0, Inches(10), Inches(5.625), poster_frame_image=poster, mime_type='video/mp4')
pic = movie._element
media = pic.find('.//{http://schemas.microsoft.com/office/powerpoint/2010/main}media')
etree.SubElement(media, '{http://schemas.microsoft.com/office/powerpoint/2010/main}trim', st='1000')
tree = pic.getparent()
group = etree.fromstring(f'''<p:grpSp xmlns:p="{P}" xmlns:a="{A}"><p:nvGrpSpPr><p:cNvPr id="40" name="Grupo"/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
<p:grpSpPr><a:xfrm><a:off x="6858000" y="1371600"/><a:ext cx="4572000" cy="2571750"/><a:chOff x="0" y="0"/><a:chExt cx="9144000" cy="5143500"/></a:xfrm></p:grpSpPr></p:grpSp>''')
tree.remove(pic)
group.append(pic)
tree.append(group)
set_timing(s4, timing(movie.shape_id, click=False, loop=True))

prs.save(os.path.join(here, 'video.pptx'))
print('wrote video.pptx')
