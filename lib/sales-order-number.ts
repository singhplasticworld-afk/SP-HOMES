import type {State} from "./operations";

// Primary sales order counter is stored with the orders, in the same
// optimistic-concurrency-protected state write. Legacy references stay intact.
export function allocateSalesOrderRef(state:State):string{
 let last=Number.isSafeInteger(state.lastSalesOrderSerial)&&state.lastSalesOrderSerial!>=0?state.lastSalesOrderSerial!:0;
 // Resume past any existing numerical SO references, including legacy manually
 // entered ones. Logs and dispatches also guard previously issued references.
 for(const row of [...state.orders,...state.dispatch,...state.logs.filter(l=>l.type==="Sales order"||l.type==="Dispatch")]){
  const match=/^SO[.\- ]?(\d+)$/i.exec(String(row.ref??"").trim());
  if(!match)continue;
  const number=Number(match[1]);
  if(Number.isSafeInteger(number))last=Math.max(last,number);
 }
 if(last>=Number.MAX_SAFE_INTEGER)throw Error("Sales order serial limit reached. Contact Admin.");
 state.lastSalesOrderSerial=last+1;
 return "SO"+String(state.lastSalesOrderSerial);
}
