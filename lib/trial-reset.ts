import type {State} from "./operations";
const transactionKeys=["loose","stock","orders","logs","dispatch","componentStock","productionPlans","stockTakes","attendanceRecords"] as const;
export function trialCounts(s:State){return {...Object.fromEntries(transactionKeys.map(k=>[k,(s[k]||[]).length])),materialPlan:Object.keys(s.materialPlan||{}).length}}
export function resetTrialTransactions(s:State):State{
 return {...s,loose:[],stock:[],orders:[],logs:[],dispatch:[],componentStock:[],productionPlans:[],stockTakes:[],attendanceRecords:[],materialPlan:{}};
}
export function masterSnapshot(s:State){const copy={...s} as Record<string,unknown>;for(const k of transactionKeys)delete copy[k];delete copy.materialPlan;return JSON.stringify(copy);}
