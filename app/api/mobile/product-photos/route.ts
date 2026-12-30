import {POST as write} from "../../product-photos/route";
import {mobileForward,mobileOptions} from "../../../../lib/mobile-api";
export const OPTIONS=mobileOptions;
export const POST=(req:Request)=>mobileForward(req,["admin"],write,6*1024*1024);