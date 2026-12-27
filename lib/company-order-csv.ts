import type {Order,Rec,Dist,Employee} from "./company-sales";
export function csvText(rows:(string|number)[][]){
 return rows.map(r=>r.map(v=>'"'+String(v??"").replace(/^[\s]*[=+@-]/,"'$&").replace(/"/g,'""')+'"').join(",")).join("\r\n");
}
export function orderFile(orders:Order[],records:Rec[],ds:Dist[],staff:Pick<Employee,"id"|"name">[]){
 const name=orders.length===1?"SP_HOMES_Order_"+orders[0].date+"_"+orders[0].id.slice(0,8).toUpperCase()+".csv":"SP_HOMES_Secondary_Orders.csv";
 const shops=new Map(records.filter(r=>r.kind==="retailer").map(s=>[s.id,s.name]));
 const rows=[["Order ref","Date","Distributor","Retailer","Salesman","Status","Item code","Item","Colour","PCS","DP incl GST","Item discount %","Order discount %","Combined discount %","Net basic INR","GST INR","Final INR"],...orders.flatMap(o=>o.lines.map(l=>[o.id,o.date,ds.find(d=>d.id===o.distributorId)?.firm||"Distributor",shops.get(o.retailerId)||"Retailer",staff.find(e=>e.id===o.salesmanId)?.name||"",o.status,l.code,l.name,l.color,l.pcs,l.dp,l.discount,o.orderDiscount,Number.isFinite(l.effectiveDiscount)?l.effectiveDiscount.toFixed(2):"",l.basicPaise/100,l.gstPaise/100,l.totalPaise/100]))];
 return {name:name.replace(/[^a-z0-9_.-]/gi,"_"),rows};
}
