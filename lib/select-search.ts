export type SearchChoice={value:string;label:string;disabled?:boolean};

export function normalizeSelectionText(text:string){return text.normalize("NFKD").replace(/\p{Diacritic}/gu,"").toLocaleLowerCase().replace(/\s+/g," ").trim();}

export function matchingChoices<T extends SearchChoice>(choices:T[],query:string){
 const needle=normalizeSelectionText(query);
 return choices.filter(choice=>!choice.disabled&&(!needle||normalizeSelectionText(choice.label+" "+choice.value).includes(needle)));
}