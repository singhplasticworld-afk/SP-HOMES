import {Download} from "lucide-react";

export function DealerFormDownload(){
 return <div className="distLine" style={{marginTop:14}}>
  <b>Distributor Appointment Form (Manual)</b>
  <p className="hint">Download, print and fill the official SP HOMES form manually. Sign it and return it directly to your SP HOMES representative.</p>
  <a className="secondary wide" href="/SP_HOMES_DEALER_FORM.pdf" download="SP HOMES DEALER FORM.pdf"><Download size={18} aria-hidden="true"/> Download Dealer Form (PDF)</a>
  <p className="hint">Share the completed form privately. Do not include your online login password.</p>
 </div>
}
