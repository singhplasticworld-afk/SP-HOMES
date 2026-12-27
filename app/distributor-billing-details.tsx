"use client";
type BillingDetails={address:string;gstin:string;city?:string};
export default function DistributorBillingDetails({details}:{details:BillingDetails}){
 return <div className="distributor-billing-details">
  <label>Distributor address<textarea readOnly rows={3} value={details.address||details.city||""} placeholder="Address not available"/></label>
  <label>GST number / GSTIN<input readOnly value={details.gstin||""} placeholder="GST number not available"/></label>
  {(!details.address||!details.gstin)&&<p className="hint">{!details.address&&details.city?"Full address is not saved; showing the saved city. ":""}Check the linked ledger in Distributor Login → Tally Distributor Master for any missing details.</p>}
 </div>;
}
