"""Read-only staging checkpoint comparison and independently measured PDF text geometry."""
import hashlib
import json
import sqlite3
import subprocess
from pathlib import Path
from xml.etree import ElementTree

ROOT=Path('/app')
CHECKPOINT=Path('/tmp/sp-homes-so4-checkpoint-20270101')
def main():
    out={'staging':{},'pdf':{}}
    with sqlite3.connect(f'file:{CHECKPOINT}/staging-before-so-management.sqlite?mode=ro',uri=True) as old:
        revision,payload=old.execute('SELECT revision,payload FROM operations_state WHERE id=1').fetchone()
        assert revision==83
        assert hashlib.sha256(payload.encode()).hexdigest()=='680bd7ad74d36df4cd557ff0c5665fa31a4a439f6b5913d21e3f1e48fee5c6d8'
        for file in (ROOT/'.wrangler/state/v3/d1/miniflare-D1DatabaseObject').glob('*.sqlite'):
            with sqlite3.connect(f'file:{file}?mode=ro',uri=True) as db:
                if not db.execute("SELECT count(*) FROM sqlite_master WHERE name='operations_state'").fetchone()[0]:continue
                current=db.execute('SELECT revision,payload FROM operations_state WHERE id=1').fetchone()
                assert current==(revision,payload),'Persistent stage changed'
                checked=[]
                for (table,) in old.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'"):
                    if 'session' in table or table in ['distributor_limits','_cf_METADATA','operations_state']:continue
                    query='SELECT * FROM "'+table.replace('"','""')+'"'
                    assert sorted(old.execute(query).fetchall(),key=repr)==sorted(db.execute(query).fetchall(),key=repr),table
                    checked.append(table)
                out['staging']={'revision':revision,'sha256':hashlib.sha256(payload.encode()).hexdigest(),'exact_checkpoint_match':True,'unchanged_business_tables':checked}
                break
        assert out['staging'],'Persistent database not found'
    for name in ['SO','DN','105_items']:
        file=ROOT/f'test_reports/SO4_generated_{name}_isolated.pdf'
        xml=subprocess.run(['pdftotext','-bbox',str(file),'-'],capture_output=True,text=True,check=True).stdout
        tree=ElementTree.fromstring(xml)
        pages=tree.findall('.//{*}page')
        outside=[]
        for i,page in enumerate(pages):
            width,height=float(page.attrib['width']),float(page.attrib['height'])
            for word in page.findall('.//{*}word'):
                if float(word.attrib['xMin'])<0 or float(word.attrib['yMin'])<0 or float(word.attrib['xMax'])>width or float(word.attrib['yMax'])>height:
                    outside.append({'page':i+1,'text':word.text,'bounds':word.attrib})
        out['pdf'][name]={'pages':len(pages),'width':pages[0].attrib['width'],'height':pages[0].attrib['height'],'out_of_page_words':outside}
    (ROOT/'test_reports/so4_readonly_pdf_audit_iter50.json').write_text(json.dumps(out,indent=2))
    from PIL import Image, ImageDraw
    contact=Image.new('RGB',(1600,1040),'#eeeeee')
    draw=ImageDraw.Draw(contact)
    for row,kind in enumerate(['SO','DN']):
        for col,(label,file) in enumerate([
            ('Approved '+kind,Path(f'/tmp/sp-so4-references-20270101/SO4_{kind}_render.png')),
            ('Generated '+kind,ROOT/f'test_reports/SO4_generated_{kind}_render.png')]):
            image=Image.open(file).convert('RGB');image.thumbnail((790,490))
            contact.paste(image,(col*800,row*520+24));draw.text((col*800+10,row*520+5),label,fill='black')
    contact.save(ROOT/'test_reports/so4_pdf_side_by_side_iter50.jpg',quality=70)
    print(json.dumps(out,indent=2))

if __name__=='__main__':main()