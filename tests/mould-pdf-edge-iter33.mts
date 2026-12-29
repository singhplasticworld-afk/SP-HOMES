// Accepted-language and multi-page fidelity; actual PDF generator, no API/storage calls.
import fs from "node:fs";
import {mouldRepairPDF} from "../src/utils/mould-repair-pdf";
const cases=[{name:"tamil",problem:"TEST பழுது சரிசெய்யவும்"},{name:"multiline",problem:"TEST FIRST INSTRUCTION\nSECOND INSTRUCTION"},{name:"multipage",problem:"TEST "+"मरम्मत — broken ejector pin. ".repeat(25)}];
for(const item of cases){
 const id="TEST_"+"C".repeat(95);
 const rows=Array.from({length:item.name==="multipage"?8:1},(_,i)=>({id:crypto.randomUUID(),mouldId:id,problem:item.problem+" END_"+i,photoIds:[],openedAt:new Date().toISOString(),openedBy:"TEST_Production"}));
 const pdf=await mouldRepairPDF(rows,[{id,name:"TEST mould"}],()=>Array.from({length:50},(_,i)=>"TEST_SKU_"+i));
 fs.writeFileSync(`test_reports/mould_pdf_${item.name}_iter33.pdf`,Buffer.from(await pdf.arrayBuffer()));
 console.log("PASS generated real",item.name,"PDF",pdf.size);
}