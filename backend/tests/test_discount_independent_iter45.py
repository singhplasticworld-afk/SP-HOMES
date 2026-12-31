"""Independent transaction-date, catalogue, historical attribution and XLSX checks in ephemeral D1."""
import os
import subprocess
from pathlib import Path

ROOT=Path('/app')

def test_discount_independent_regressions():
    bundle=ROOT/'tests/.review45-independent.mjs'
    try:
        subprocess.run([str(ROOT/'node_modules/.bin/esbuild'),'tests/discount-v2-review-fixture.mts','--bundle','--platform=node','--format=esm','--packages=external',f'--outfile={bundle}'],cwd=ROOT,capture_output=True,text=True,check=True)
        result=subprocess.run(['node',str(bundle)],cwd=ROOT,capture_output=True,text=True,timeout=260,env={**os.environ,'DISCOUNT_EXTENDED_REVIEW':'1','DISCOUNT_REVIEW_ITER45':'1','DISCOUNT_REVIEW_BROWSER_SCRIPT':'tests/e2e_discount_independent_iter45.py'})
        (ROOT/'test_reports/discount_independent_iter45.log').write_text(result.stdout+result.stderr)
        print(result.stdout)
        assert result.returncode==0,result.stdout+result.stderr
    finally:
        bundle.unlink(missing_ok=True)

def test_v2_pdf_supported_image_formats():
    from PIL import Image
    bundle=ROOT/'tests/.review45-images.mjs'
    try:
        for extension in ['png','jpeg','webp']:
            Image.new('RGB',(2,2),'blue').save(ROOT/f'test_reports/TEST_pdf_image_iter45.{extension}')
        subprocess.run([str(ROOT/'node_modules/.bin/esbuild'),'tests/discount-pdf-images-iter45.mts','--bundle','--platform=node','--format=esm','--packages=external',f'--outfile={bundle}'],cwd=ROOT,capture_output=True,text=True,check=True)
        subprocess.run(['node',str(bundle)],cwd=ROOT,capture_output=True,text=True,check=True,timeout=30)
        evidence={}
        for extension in ['png','jpeg','webp']:
            pdf=ROOT/f'test_reports/TEST_pdf_image_iter45_{extension}.pdf'
            result=subprocess.run(['pdfimages','-list',str(pdf)],capture_output=True,text=True,check=True)
            evidence[extension]=result.stdout
            assert ('image' in result.stdout.splitlines()[-1]) == (extension!='webp'),result.stdout
        import json
        (ROOT/'test_reports/pdf_image_formats_iter45.json').write_text(json.dumps(evidence,indent=2))
    finally:
        bundle.unlink(missing_ok=True)