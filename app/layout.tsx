import type {Metadata,Viewport} from "next";
import "./globals.css";
import SearchableSelectLayer from "./searchable-select-layer";
export const metadata:Metadata={title:"SP HOMES | Operations",description:"Official SP HOMES operations — production, packing, stock, dispatch and field sales",icons:{icon:"/brand/sp-homes-icon.png",apple:"/brand/sp-homes-icon.png"}};
export const viewport:Viewport={themeColor:"#1a1a18"};
export default function RootLayout({children}:{children:React.ReactNode}){return <html lang="en"><body>{children}<SearchableSelectLayer/></body></html>}
