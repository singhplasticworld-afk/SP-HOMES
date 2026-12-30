import {GET as read,POST as write} from "../../state/route";
import {mobileForward,mobileOptions} from "../../../../lib/mobile-api";
export const OPTIONS=mobileOptions;
export const GET=(req:Request)=>mobileForward(req,["admin","staff"],read);
export const POST=(req:Request)=>mobileForward(req,["admin","staff"],write);