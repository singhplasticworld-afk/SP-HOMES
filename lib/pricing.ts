// Dealer ARO per piece, GST inclusive. Final dealer list dated 20 Dec 2026.
export const dealerRates:Record<string,number>={
C310:29,C307:18,C313:34,ST01:18,ST03:20,R001:27,POT01:41,
D014:118,C014:95,C015:91,C016:113,M015:109,PO16:102,PO18:154,P020:195,P022:243,
C017:134,C019:172,C020:222,C022:288,C024:408,I016:150,I017:163,K017:116,K018:152,K023:249,M021:284,
P007:34,B010:57,PL007:54,BL010:86,T211:82,L215:154,B220:218,V225:261,B235:318,A255:494,B223:238,S262:499,S275:574,SH275:612,AS2110:885,A2110:966,
G504:136,T507:159,G509:254,G513:386,G518:367,G511:358,R506:254,BC700:159,
R103:64,R105:75,R107:111,R110:141,R113:177,R116:211,R120:261,R127:345,RL105:102,RL107:145,L105:27,L107:34,
DS411:143,DSF414:181,DL10:127,DL13:163,DB11:91,DB14:122,PB07:122,PB012:177,PUK108:195,PB015:218,B440:376,B460:535,B480:739,
S40:129,S60:181,S80:231,L40:102,L60:147,L80:195,DSF441:440,DSF461:658,DSF481:903,SW4M:29,SW5L:45,SW7B:57,
KC015:118,KC018:154,KC022:249,B767:136,MJ20:218,FBN500:204,FSN536:344,S535:373,
RT01:39,RT02:59,RT03:70,RT04:100,RT05:141,G006:16,G008:27,G010:43,G012:70,G014:93,G016:134
};
export const GST_RATE=18;
export function priceLine(rate:number,pcs:number){
 if(!Number.isFinite(rate)||rate<=0||!Number.isSafeInteger(pcs)||pcs<0)throw Error("Valid dealer rate and quantity required");
 const grossPaise=Math.round(rate*100)*pcs;
 if(!Number.isSafeInteger(grossPaise)||grossPaise>Number.MAX_SAFE_INTEGER/100)throw Error("Order amount too large");
 const basicPaise=Math.round(grossPaise*100/118);
 const taxPaise=grossPaise-basicPaise;
 return {rate, basicRate:rate/1.18,gstRate:GST_RATE,basicPaise,taxPaise,grossPaise};
}
export const money=(paise:number)=>new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",minimumFractionDigits:2,maximumFractionDigits:2}).format(paise/100);
export const rateText=(rate:number)=>"₹"+rate.toLocaleString("en-IN",{minimumFractionDigits:2,maximumFractionDigits:4});
