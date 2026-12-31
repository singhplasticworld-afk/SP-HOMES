"""XLSX workbook/browser and grouped-report review in disposable D1 only."""
import os
import subprocess
from pathlib import Path

ROOT=Path('/app')

def test_additional_financial_edges():
    bundle=ROOT/'tests/.review44-financial.mjs'
    try:
        subprocess.run([str(ROOT/'node_modules/.bin/esbuild'),'tests/discount-financial-extra-iter44.mts','--bundle','--platform=node','--format=esm','--packages=external',f'--outfile={bundle}'],cwd=ROOT,capture_output=True,text=True,check=True)
        result=subprocess.run(['node',str(bundle)],cwd=ROOT,capture_output=True,text=True,timeout=60)
        (ROOT/'test_reports/financial_extra_iter44.log').write_text(result.stdout+result.stderr)
        print(result.stdout)
        assert result.returncode==0,result.stdout+result.stderr
    finally: bundle.unlink(missing_ok=True)

def test_isolated_xlsx_and_report_browser():
    bundle=ROOT/'tests/.review44-xlsx-reports.mjs'
    try:
        subprocess.run([str(ROOT/'node_modules/.bin/esbuild'),'tests/discount-v2-review-fixture.mts','--bundle','--platform=node','--format=esm','--packages=external',f'--outfile={bundle}'],cwd=ROOT,capture_output=True,text=True,check=True)
        result=subprocess.run(['node',str(bundle)],cwd=ROOT,capture_output=True,text=True,timeout=260,env={**os.environ,'DISCOUNT_EXTENDED_REVIEW':'1','DISCOUNT_REVIEW_BROWSER_SCRIPT':'tests/e2e_discount_xlsx_reports_iter44.py'})
        (ROOT/'test_reports/xlsx_reports_iter44.log').write_text(result.stdout+result.stderr)
        print(result.stdout)
        assert result.returncode==0,result.stdout+result.stderr
    finally:
        bundle.unlink(missing_ok=True)