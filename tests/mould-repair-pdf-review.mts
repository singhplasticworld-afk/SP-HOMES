// PDF content fidelity with valid long identifiers and non-ASCII problems, no storage needed.
import fs from "node:fs";
import {mouldRepairPDF} from "../src/utils/mould-repair-pdf";
const mouldId="TEST_"+"C".repeat(95),problem="TEST broken pin — टूल रूम में मरम्मत करें";
const pdf=await mouldRepairPDF([{id:crypto.randomUUID(),mouldId,problem,photoIds:[],openedAt:new Date().toISOString(),openedBy:"TEST_Production"}],[{id:mouldId,name:"TEST mould"}],()=>["C310"]);
fs.writeFileSync("test_reports/mould_pdf_fidelity_iter32.pdf",Buffer.from(await pdf.arrayBuffer()));
fs.writeFileSync("test_reports/mould_pdf_expected_iter32.json",JSON.stringify({mouldId,problem},null,2));
console.log("Generated real PDF from permitted long ID and Hindi problem");