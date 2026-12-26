// Official registered wordmark, extracted directly from S.P Homes Logo.pdf.
export function BrandLogo({small=false}:{small?:boolean}){
 return <span className={small?"sp-brand-logo sp-brand-logo-small":"sp-brand-logo"}><img src="/brand/sp-homes-logo.png" alt="SP HOMES registered logo" width={728} height={768}/></span>
}
