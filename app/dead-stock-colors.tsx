"use client";
import styles from "./product-management.module.css";

type Product={code:string;colors:string[];pack:number;stockByColor?:Record<string,number>};
type Props={product?:Product;selected:string[];wholeItem:boolean;onSelect:(colors:string[])=>void;onScope:(whole:boolean)=>void};
export default function DeadStockColors({product,selected,wholeItem,onSelect,onScope}:Props){
 const colors=product?.colors||[];
 const stock=selected.reduce((sum,c)=>sum+(product?.stockByColor?.[c]||0),0);
 return <div className={styles.batchColors}>
  <div className={styles.scopeButtons} role="group" aria-label="Discount coverage">
   <button type="button" className={wholeItem?"secondary":"primary"} data-testid="dead-stock-scope-colors" aria-pressed={!wholeItem} disabled={!product} onClick={()=>onScope(false)}>Selected colours</button>
   <button type="button" className={wholeItem?"primary":"secondary"} data-testid="dead-stock-scope-item" aria-pressed={wholeItem} disabled={!product} onClick={()=>onScope(true)}>Whole item</button>
  </div>
  <p data-testid="dead-stock-scope-help" className={styles.muted}>{wholeItem?"The same extra discount will cover every colour shown for this SKU. Colours added to the product later need a new offer.":"Choose one or more colours. The same extra percentage will apply to each selected colour."}</p>
  {product&&<>
   {!wholeItem&&<div className={styles.selectionActions}>
    <button type="button" className="secondary" data-testid="dead-stock-select-all" onClick={()=>onSelect([...colors])}>Select all</button>
    <button type="button" className="secondary" data-testid="dead-stock-clear-colors" onClick={()=>onSelect([])} disabled={!selected.length}>Clear selection</button>
   </div>}
   <fieldset className={styles.colorSelection}>
    <legend data-testid="dead-stock-selection-count">{wholeItem?"Whole item":"Selected colours"}: {selected.length} / {colors.length}</legend>
    <div className={styles.batchColorGrid}>{colors.map((c,i)=><label key={c} className={styles.check}>
     <input data-testid={`dead-stock-color-choice-${i}`} type="checkbox" checked={selected.includes(c)} disabled={wholeItem} onChange={e=>onSelect(e.target.checked?[...selected,c]:selected.filter(v=>v!==c))}/>
     <span data-testid={`dead-stock-color-label-${i}`}>{c}<small>{(product.stockByColor?.[c]||0).toLocaleString("en-IN")} PCS in stock</small></span>
    </label>)}</div>
   </fieldset>
   {!!selected.length&&<p data-testid="dead-stock-current-stock" className={styles.muted}>Selected finished stock: {stock.toLocaleString("en-IN")} PCS · {product.pack} PCS / BDL</p>}
  </>}
 </div>;
}