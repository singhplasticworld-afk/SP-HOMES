// Reference: SP_HOMES_Catalogue_21.12.2026.pdf, pages 3–7.
// Targets sampled from product surfaces; the catalogue does not label colour
// variants, so the shade names are visual references, not certified matches.
export const CATALOGUE_ORANGE="#f04e05"; // G504
export const CATALOGUE_FIROZA_GREEN="#078a7e"; // S262 and S60
export const CATALOGUE_ICE_GREEN="#10c4c8"; // provisional lighter turquoise, PO18
export const CATALOGUE_BABY_BLUE="#73adf4"; // C307
export const CATALOGUE_DARK_BLUE="#365fce"; // P007, B010 and S275
export const catalogueShades=["Firoza Green","Ice Green","Baby Blue","Dark Blue"] as const;
export const catalogueHexes=[CATALOGUE_ORANGE,CATALOGUE_FIROZA_GREEN,CATALOGUE_ICE_GREEN,CATALOGUE_BABY_BLUE,CATALOGUE_DARK_BLUE];
export function normaliseShade(colour:string){
 const n=colour.trim().toLowerCase().replace(/[-_]+/g," ").replace(/\s+/g," ");
 if(/^(firoza|firozi|feroza|firoza green|firozi green|feroza green|firozagreen)$/.test(n))return "firoza green";
 if(/^(ice|icegreen|ice green)$/.test(n))return "ice green";
 if(/^(babyblue|baby blue)$/.test(n))return "baby blue";
 if(/^(darkblue|dark blue)$/.test(n))return "dark blue";
 return n;
}
// Unchanged catalogue photographs for visually matching variants.
const variantPhotos:Record<string,Record<string,string>>={
 G504:{orange:"G504-orange"}, B220:{orange:"B220-orange"}, B223:{orange:"B223-orange"},
 S262:{"firoza green":"S262-green",green:"S262-green"},
 PB015:{"firoza green":"PB015-green",green:"PB015-green"},
 S60:{"firoza green":"S60-green",green:"S60-green"},
 C307:{"baby blue":"C307-baby-blue"},
 P007:{"dark blue":"P007-dark-blue"},B010:{"dark blue":"B010-dark-blue"},S275:{"dark blue":"S275-dark-blue"}
};
export function catalogueVariantPhoto(code:string,colour:string){
 const file=variantPhotos[code]?.[normaliseShade(colour)];
 return file?"/catalogue-colours/"+file+".png":undefined;
}
