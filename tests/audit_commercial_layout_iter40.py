"""Read-only geometric audit of generated A4 PDFs, using Poppler's actual text bounds."""
import json
import subprocess
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT=Path('/app/test_reports')
results=[]
for name in ['review_1_items_iter40.pdf','review_15_items_iter40.pdf','review_50_items_iter40.pdf','commercial_sample_sales_order.pdf','commercial_sample_dispatch_note.pdf','commercial_sample_warehouse_note.pdf']:
    xml=subprocess.run(['pdftotext','-bbox',str(ROOT/name),'-'],capture_output=True,text=True,check=True).stdout
    tree=ET.fromstring(xml)
    pages=tree.findall('.//{*}page')
    clipped=[]
    overlaps=[]
    words_all=[]
    for number,page in enumerate(pages,1):
        width,height=float(page.attrib['width']),float(page.attrib['height'])
        assert abs(width-841.89)<.1 and abs(height-595.28)<.1
        words=[]
        for word in page.findall('.//{*}word'):
            box=tuple(float(word.attrib[k]) for k in ['xMin','yMin','xMax','yMax'])
            text=word.text or ''
            words.append((text,box))
            if box[0]<0 or box[1]<0 or box[2]>width or box[3]>height:clipped.append({'page':number,'text':text})
        for i,(text,a) in enumerate(words):
            for other,b in words[i+1:]:
                if min(a[2],b[2])-max(a[0],b[0])>.6 and min(a[3],b[3])-max(a[1],b[1])>.6:
                    overlaps.append({'page':number,'words':[text,other]})
        words_all.extend(t for t,b in words)
    result={'file':name,'a4_pages':len(pages),'out_of_page_words':clipped,'overlapping_words':overlaps}
    results.append(result)
    print(json.dumps(result))
(ROOT/'commercial_layout_iter40.json').write_text(json.dumps(results,indent=2))
assert all(not r['out_of_page_words'] and not r['overlapping_words'] for r in results)