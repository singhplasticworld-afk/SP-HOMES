import {GET as read,POST as write} from "../../plc-records/route";
import {mobileForward,mobileOptions} from "../../../../lib/mobile-api";
export const OPTIONS=mobileOptions;
export const GET=(req:Request)=>mobileForward(req,["admin","staff"],read);
export const POST=(req:Request)=>mobileForward(req,["admin","staff"],write,26*1024*1024);