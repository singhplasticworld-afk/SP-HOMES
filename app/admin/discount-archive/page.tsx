import {headers} from "next/headers";
import {redirect} from "next/navigation";
import {BrandLogo} from "../../brand-logo";
import {chatOwner,adminSessionActive} from "../../../lib/admin-auth";
import {getState} from "../../../lib/state-server";
import {emptyPrimaryDiscounts} from "../../../lib/primary-discounts";

export const dynamic="force-dynamic";
export default async function DiscountArchivePage(){
 const h=await headers();if(!chatOwner(h)&&!await adminSessionActive(h))redirect("/admin");
 const {state}=await getState(),archive=state.discountArchive,settings=archive?.settings||state.primaryDiscounts||emptyPrimaryDiscounts();
 const items=Object.entries(settings.items||{}),overrides=Object.entries(settings.overrides||{}),colours=settings.deadStock||[],slabs=settings.quantityRules||[];
 return <div className="distributor"><div className="distHeader"><BrandLogo/><div><strong>SP HOMES</strong><small>Admin historical records</small></div></div><main className="distBody"><section className="panel" data-testid="historical-discount-archive"><h1>Historical discount archive</h1><p className="hint" data-testid="archive-status">Old discount configuration is read-only and is not used to price new primary orders. {archive?`Snapshot recorded ${archive.archivedAt}.`:"A persisted archive snapshot has not yet been created for this database."}</p>
 <div className="distTotals"><span>Legacy policy version <b>{settings.version}</b></span><span>Original policy state <b data-testid="archive-original-policy-state">{settings.enabled?"Enabled (historical)":"Paused (historical)"}</b></span><span>Distributor discount <b>{settings.distributorPercent}%</b></span><span>Freight discount <b>{settings.freightPercent}%</b></span><span>Cash discount <b>{settings.cashPercent}%</b></span></div>
 <h2>Item rules</h2><div className="tablewrap"><table><thead><tr><th>SKU</th><th>Minimum PCS</th><th>Recorded rate</th></tr></thead><tbody>{items.map(([code,r])=><tr key={code}><td>{code}</td><td>{r.minPcs}</td><td>{r.percent}%</td></tr>)}</tbody></table></div>{!items.length&&<p>No recorded item rules.</p>}
 <h2>Colour rules</h2><div className="tablewrap"><table><thead><tr><th>SKU</th><th>Colour</th><th>Recorded rate</th><th>Historical state</th></tr></thead><tbody>{colours.map((r,i)=><tr key={`${r.code}-${r.color}-${i}`}><td>{r.code}</td><td>{r.color}</td><td>{r.percent}%</td><td>{r.enabled?"Enabled":"Paused"}</td></tr>)}</tbody></table></div>{!colours.length&&<p>No recorded colour rules.</p>}
 <h2>Quantity slabs</h2><div className="tablewrap"><table><thead><tr><th>SKU</th><th>Threshold BDL</th><th>Recorded rate</th></tr></thead><tbody>{slabs.map((r,i)=><tr key={`${r.code}-${r.minBdl}-${i}`}><td>{r.code}</td><td>{r.minBdl}</td><td>{r.percent}%</td></tr>)}</tbody></table></div>{!slabs.length&&<p>No recorded quantity slabs.</p>}
 <h2>Distributor overrides</h2><div className="tablewrap"><table><thead><tr><th>Distributor ID</th><th>Recorded rate</th></tr></thead><tbody>{overrides.map(([id,rate])=><tr key={id}><td>{id}</td><td>{rate}%</td></tr>)}</tbody></table></div>{!overrides.length&&<p>No recorded overrides.</p>}
 <p className="hint">These are historical settings only. Previous orders retain their saved individual prices, taxes and discounts. This archive cannot activate or edit any rule.</p><a className="secondary wide" data-testid="archive-back-admin" href="/admin/security">Back to Admin Security</a>
 </section></main></div>;
}