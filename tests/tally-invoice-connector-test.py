import importlib.util
import sys
from pathlib import Path
spec=importlib.util.spec_from_file_location("connector",Path(__file__).resolve().parents[1]/"public"/"tally-invoice-connector.py")
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
xml=b"""<ENVELOPE><HEADER><STATUS>1</STATUS></HEADER><BODY><DATA><COLLECTION>
<VOUCHER><GUID>QA-GUID</GUID><ALTERID>3</ALTERID><VOUCHERNUMBER>INV1</VOUCHERNUMBER><VOUCHERTYPENAME>Sales</VOUCHERTYPENAME><PARTYLEDGERNAME>QA Distributor</PARTYLEDGERNAME><DATE>20261202</DATE>
<ALLINVENTORYENTRIES.LIST><STOCKITEMNAME>C017</STOCKITEMNAME><ACTUALQTY>-5 BOX</ACTUALQTY><BILLEDQTY>-3 BOX</BILLEDQTY>
<BATCHALLOCATIONS.LIST><BATCHNAME>Blue</BATCHNAME><ORDERNO>SO1</ORDERNO><TRACKINGNUMBER>DN1</TRACKINGNUMBER><ACTUALQTY>-3 BOX</ACTUALQTY><BILLEDQTY>-2 BOX</BILLEDQTY></BATCHALLOCATIONS.LIST>
<BATCHALLOCATIONS.LIST><BATCHNAME>Pink</BATCHNAME><ORDERNO>SO1</ORDERNO><TRACKINGNUMBER>DN1</TRACKINGNUMBER><ACTUALQTY>-2 BOX</ACTUALQTY><BILLEDQTY>-1 BOX</BILLEDQTY></BATCHALLOCATIONS.LIST>
</ALLINVENTORYENTRIES.LIST></VOUCHER>
</COLLECTION></DATA></BODY></ENVELOPE>"""
r=m.parse_vouchers(xml,"2026-12-01","2026-12-26")
assert [(x["colour"],x["quantity"],x["unit"]) for x in r[0]["lines"]]==[("Blue",2,"BDL"),("Pink",1,"BDL")]
assert m.quantity("-2 Box = -40 PCS")== (40,"PCS")
assert m.quantity("2 KG")== (None,"")
bad=xml.replace(b"<BILLEDQTY>-1 BOX</BILLEDQTY>",b"")
assert all(x["quantity"] is None for x in m.parse_vouchers(bad,"2026-12-01","2026-12-26")[0]["lines"])
cancel=xml.replace(b"<GUID>QA-GUID</GUID>",b"<GUID>QA-GUID</GUID><ISCANCELLED>Yes</ISCANCELLED>")
assert m.parse_vouchers(cancel,"2026-12-01","2026-12-26")==[]
for invalid in [xml.replace(b"<STATUS>1</STATUS>",b"<STATUS>0</STATUS>"),xml.replace(b"<GUID>QA-GUID</GUID>",b""),xml.replace(b"<DATE>20261202</DATE>",b"<DATE>20261102</DATE>")]:
    try:
        m.parse_vouchers(invalid,"2026-12-01","2026-12-26")
        assert False,"Malformed export must fail closed"
    except ValueError: pass
request=m.sales_request("SACHIN PLASTICS","2026-12-01","2026-12-26")
assert "<TALLYREQUEST>EXPORT</TALLYREQUEST>" in request and "SACHIN PLASTICS" in request and "BILLEDQTY" in request and "<TALLYREQUEST>IMPORT" not in request
print("Tally XML fixtures: billed vs actual quantity, split batch, compound PCS, cancellation, malformed response and read-only export pass.")
