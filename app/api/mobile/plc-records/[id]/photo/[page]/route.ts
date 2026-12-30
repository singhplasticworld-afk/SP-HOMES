import {GET as read} from "../../../../../plc-records/[id]/photo/[page]/route";
import {mobileForward,mobileOptions} from "../../../../../../../lib/mobile-api";
export const OPTIONS=mobileOptions;
export const GET=(req:Request,ctx:{params:Promise<{id:string;page:string}>})=>mobileForward(req,["admin","staff"],web=>read(web,ctx));