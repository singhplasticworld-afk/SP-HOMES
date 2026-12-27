#!/usr/bin/env python3
"""SP HOMES read-only TallyPrime primary sales invoice connector (Python 3.10+).
Runs on the Windows computer with TallyPrime. Exports XML only; never imports.
The app's private bearer token is used only with the HTTPS SP HOMES endpoint.
"""
import argparse
import datetime as dt
import decimal
import getpass
import ipaddress
import json
import os
import re
import sys
import time
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from xml.sax.saxutils import escape

APP = "https://sp-homes-operations.inwardsheep32.chatgpt.site"
MAX_XML = 40 * 1024 * 1024
PCS = {"pcs", "pc", "piece", "pieces", "nos", "no", "number", "numbers", "ea", "each"}
BDL = {"bdl", "bdls", "bundle", "bundles", "box", "boxes", "ctn", "ctns", "carton", "cartons"}
EMPTY = {"", "not applicable", "not applicable.", "primary batch", "not selected", "na", "n/a", "-"}
def tidy(v):
    return " ".join((v or "").strip().split())
def ref(v):
    value = tidy(v)
    return "" if value.lower() in EMPTY else value
def tag(node, *names):
    for name in names:
        val = node.findtext(name)
        if val and val.strip():
            return tidy(val)
    return ""
def children(node, *names):
    # Tally versions may use either of these collection aliases. Never sum both.
    for name in names:
        rows = node.findall(name)
        if rows:
            return rows
    return []
def yes(node, name):
    return tag(node, name).lower() in {"yes", "true", "1"}
def day(v):
    for form in ("%Y%m%d", "%Y-%m-%d"):
        try:
            return dt.datetime.strptime(v, form).date().isoformat()
        except ValueError:
            pass
    raise ValueError("Tally returned an invalid voucher date; snapshot was not sent.")
def quantity(raw):
    """Use BILLEDQTY only. Pick explicit PCS when compound qty provides it."""
    options = []
    for part in (raw or "").split("="):
        match = re.fullmatch(r"\s*([+-]?[\d,]+(?:\.\d+)?)\s*([a-zA-Z. ]+)\s*", part)
        if not match:
            continue
        try:
            number = abs(decimal.Decimal(match[1].replace(",", "")))
        except decimal.InvalidOperation:
            continue
        unit = match[2].strip()
        key = unit.lower().replace(".", "")
        if number != number.to_integral_value() or number > 100000000:
            continue
        if key in PCS:
            options.insert(0, (int(number), "PCS"))
        elif key in BDL:
            options.append((int(number), "BDL"))
    return options[0] if options else (None, "")
def envelope(company, collection, coll_tdl, start=None, through=None):
    dates = "" if not start else f"<SVFROMDATE>{start.replace('-', '')}</SVFROMDATE><SVTODATE>{through.replace('-', '')}</SVTODATE>"
    return (f"<ENVELOPE><HEADER><VERSION>1</VERSION><TALLYREQUEST>EXPORT</TALLYREQUEST>"
            f"<TYPE>COLLECTION</TYPE><ID>{collection}</ID></HEADER><BODY><DESC><STATICVARIABLES>"
            f"<SVCURRENTCOMPANY>{escape(company)}</SVCURRENTCOMPANY><SVEXPORTFORMAT>$$SysName:XML</SVEXPORTFORMAT>{dates}"
            f"</STATICVARIABLES><TDL><TDLMESSAGE>{coll_tdl}</TDLMESSAGE></TDL></DESC></BODY></ENVELOPE>")
def sales_request(company, start, through):
    fields = [
        "GUID", "ALTERID", "DATE", "VOUCHERNUMBER", "VOUCHERTYPENAME", "PARTYLEDGERNAME",
        "ISCANCELLED", "ISOPTIONAL", "ORDERNO", "BASICORDERREF", "TRACKINGNUMBER",
        "ALLINVENTORYENTRIES.STOCKITEMNAME", "ALLINVENTORYENTRIES.BILLEDQTY",
        "ALLINVENTORYENTRIES.ORDERNO", "ALLINVENTORYENTRIES.TRACKINGNUMBER",
        "ALLINVENTORYENTRIES.BATCHALLOCATIONS.BATCHNAME",
        "ALLINVENTORYENTRIES.BATCHALLOCATIONS.BILLEDQTY",
        "ALLINVENTORYENTRIES.BATCHALLOCATIONS.ORDERNO",
        "ALLINVENTORYENTRIES.BATCHALLOCATIONS.TRACKINGNUMBER"]
    methods = "".join(f"<NATIVEMETHOD>{x}</NATIVEMETHOD>" for x in fields)
    tdl = (f'<COLLECTION NAME="SPHomesReadOnlySalesInvoices" ISINITIALIZE="Yes"><TYPE>Voucher</TYPE>{methods}'
           '<FILTER>SPHomesInvoiceFilter</FILTER></COLLECTION>'
           '<SYSTEM TYPE="Formulae" NAME="SPHomesInvoiceFilter">'
           '$$IsSales:$VoucherTypeName AND $Date &gt;= ##SVFromDate AND $Date &lt;= ##SVToDate'
           '</SYSTEM>')
    return envelope(company,"SPHomesReadOnlySalesInvoices",tdl,start,through)
def company_request(company):
    return envelope(company,"SPHomesLoadedCompanies",'<COLLECTION NAME="SPHomesLoadedCompanies" ISINITIALIZE="Yes"><TYPE>Company</TYPE><NATIVEMETHOD>Name</NATIVEMETHOD></COLLECTION>')
def get_collection(raw):
    # Tally XML can represent "Not Applicable" with forbidden XML 1.0 control refs.
    if raw.startswith((b"\xff\xfe", b"\xfe\xff")):
        text = raw.decode("utf-16")
    else:
        text = raw.decode("utf-8-sig")
    def control(match):
        value = int(match.group(1)[1:],16) if match.group(1).lower().startswith("x") else int(match.group(1))
        return "" if value < 32 and value not in (9,10,13) else match.group(0)
    text = re.sub(r"&#(x[0-9a-fA-F]+|[0-9]+);",control,text)
    text = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f]", "", text)
    if "<!DOCTYPE" in text.upper() or "<!ENTITY" in text.upper():
        raise ValueError("Unexpected XML declaration; snapshot was not sent.")
    root = ET.fromstring(text)
    if root.findtext("./HEADER/STATUS","").strip()!="1" or root.find(".//LINEERROR") is not None:
        raise ValueError("Tally did not confirm a successful XML export; no data sent.")
    collection = root.find("./BODY/DATA/COLLECTION")
    if collection is None:
        raise ValueError("Tally response has no requested collection; no data sent.")
    return collection
def parse_vouchers(raw, start, through):
    collection = get_collection(raw)
    vouchers, seen = [], set()
    for voucher in collection:
        if voucher.tag != "VOUCHER":
            raise ValueError("Unexpected Tally collection object; no snapshot sent.")
        if yes(voucher, "ISCANCELLED") or yes(voucher, "ISOPTIONAL"):
            continue
        guid, number, party = tag(voucher,"GUID"),tag(voucher,"VOUCHERNUMBER"),tag(voucher,"PARTYLEDGERNAME")
        date = day(tag(voucher,"DATE"))
        if not guid or not number or not party or not tag(voucher,"VOUCHERTYPENAME") or guid in seen or not start <= date <= through:
            raise ValueError("Missing voucher identity or unexpected sync period; no snapshot sent.")
        seen.add(guid)
        alter = tag(voucher,"ALTERID")
        if not alter.isdigit():
            raise ValueError("Missing Tally alteration ID; no snapshot sent.")
        rows=[]
        for item in children(voucher,"ALLINVENTORYENTRIES.LIST","INVENTORYENTRIES.LIST","INVENTORYENTRIESOUT.LIST"):
            code=tag(item,"STOCKITEMNAME")
            if not code:
                raise ValueError("Missing stock item; no snapshot sent.")
            overall_raw=tag(item,"BILLEDQTY")
            overall=quantity(overall_raw)
            batches=children(item,"BATCHALLOCATIONS.LIST","BATCHALLOCATIONS")
            batch_rows=[]
            for batch in batches or [None]:
                order=ref(tag(batch,"ORDERNO")) if batch is not None else ""
                order=order or ref(tag(item,"ORDERNO")) or ref(tag(voucher,"ORDERNO","BASICORDERREF"))
                note=ref(tag(batch,"TRACKINGNUMBER")) if batch is not None else ""
                note=note or ref(tag(item,"TRACKINGNUMBER")) or ref(tag(voucher,"TRACKINGNUMBER"))
                raw_qty=tag(batch,"BILLEDQTY") if batch is not None else overall_raw
                if not raw_qty and len(batches)==1:
                    raw_qty=overall_raw
                n,u=quantity(raw_qty)
                batch_rows.append({"item":code,"colour":ref(tag(batch,"BATCHNAME")) if batch is not None else "",
                                   "orderRef":order,"deliveryNote":note,"qtyText":raw_qty,
                                   "quantity":n,"unit":u})
            # Do not infer billed allocation from actual dispatched quantities.
            # For multi-batch items require a verifiable billed total in the same unit.
            # A zero billed line is a free item, not an invoice quantity.
            if overall[0]==0:
                for row in batch_rows:
                    row["quantity"]=0
            elif overall[0] is None or any(row["quantity"] is None or row["unit"]!=overall[1] for row in batch_rows) or sum(row["quantity"] or 0 for row in batch_rows)!=overall[0]:
                for row in batch_rows:
                    row["quantity"]=None
            rows.extend(batch_rows)
        vouchers.append({"guid":guid,"alterId":int(alter),"number":number,"date":date,"party":party,"lines":rows})
    return vouchers
class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        raise ValueError("Unexpected HTTP redirect; no data sent to another host.")

def request(url, data=None, headers=None, max_bytes=MAX_XML, timeout=90):
    req=urllib.request.Request(url,data=data,headers=headers or {},method="POST" if data is not None else "GET")
    with urllib.request.build_opener(NoRedirect()).open(req,timeout=timeout) as resp:
        content=resp.read(max_bytes+1)
        if len(content)>max_bytes:
            raise ValueError("Response exceeds the safety size limit; previous data preserved.")
        return content
def tally(url,xml):
    return request(url,xml.encode("utf-8"),{"Content-Type":"text/xml; charset=utf-8"})
def app_call(app,token,payload=None):
    data=json.dumps(payload,ensure_ascii=False,separators=(",",":")).encode() if payload is not None else None
    if data is not None and len(data)>1600000:
        raise ValueError("Monthly snapshot exceeds upload size limit; previous data preserved.")
    return json.loads(request(app.rstrip("/")+"/api/tally-invoice-sync",data,
                              {"Authorization":"Bearer "+token,"Content-Type":"application/json"},max_bytes=2000000,timeout=60))
def verify_company(url,company):
    collection=get_collection(tally(url,company_request(company)))
    names=[tidy(c.get("NAME") or tag(c,"NAME")) for c in collection if c.tag=="COMPANY"]
    if company not in names:
        raise ValueError("Configured Tally company is not found in the loaded company collection. Check the exact name.")
def sync(app,url,token,plan):
    company=plan["company"]
    verify_company(url,company)
    for w in plan["windows"]:
        raw=tally(url,sales_request(company,w["from"],w["through"]))
        vouchers=parse_vouchers(raw,w["from"],w["through"])
        result=app_call(app,token,{"company":company,**w,"complete":True,"vouchers":vouchers})
        print(f"{w['month']}: {result['vouchers']} Tally sales vouchers received.",flush=True)
    print("Read-only Tally invoice fetch completed.",flush=True)
def local_tally_url(value):
    u=urllib.parse.urlparse(value)
    if u.scheme not in ("http","https") or u.username or u.password or u.query or u.fragment or not u.hostname:
        raise ValueError("Use the local Tally HTTP endpoint, e.g. http://127.0.0.1:9000")
    if u.hostname.lower()!="localhost":
        try:
            ip=ipaddress.ip_address(u.hostname)
            if not(ip.is_private or ip.is_loopback): raise ValueError()
        except ValueError:
            raise ValueError("Use localhost or a private LAN IP, not an Internet Tally endpoint.")
    return value
def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--app-url",default=APP)
    p.add_argument("--tally-url",default="http://127.0.0.1:9000")
    p.add_argument("--once",action="store_true",help="Fetch once directly from Tally then stop.")
    p.add_argument("--interval",type=int,default=300,help="Automatic full reconciliation interval, seconds (min 60).")
    a=p.parse_args()
    if urllib.parse.urlparse(a.app_url).scheme!="https":
        p.error("The SP HOMES cloud endpoint must use HTTPS.")
    url=local_tally_url(a.tally_url)
    token=os.environ.get("SP_TALLY_INVOICE_TOKEN") or getpass.getpass("Paste SP HOMES invoice connector token: ")
    token=token.strip()
    if not re.fullmatch(r"[0-9a-f]{64}",token):
        p.error("Invalid connector token.")
    print("Read-only Tally invoice connector started. Keep TallyPrime and the correct company open.",flush=True)
    last_requested=-1
    last_run=0.
    while True:
        try:
            plan=app_call(a.app_url,token)
            if a.once or plan["requestedAt"]!=last_requested or time.monotonic()-last_run>=max(60,a.interval):
                sync(a.app_url,url,token,plan)
                last_requested=plan["requestedAt"];last_run=time.monotonic()
            if a.once:
                return 0
        except Exception as ex:
            # Don't print responses/payloads or secrets; error categories only.
            print("Fetch failed; previous successful snapshots retained. "+str(ex)[:220],file=sys.stderr,flush=True)
            if a.once:
                return 1
        time.sleep(30)
if __name__=="__main__":
    try:
        sys.exit(main())
    except KeyboardInterrupt:
        print("\nConnector stopped.")
