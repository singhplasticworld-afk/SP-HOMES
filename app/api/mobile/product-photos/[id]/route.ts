import {GET as read} from "../../../product-photos/[id]/route";
import {mobileForward,mobileOptions} from "../../../../../lib/mobile-api";
export const OPTIONS=mobileOptions;
export const GET=(req:Request,ctx:{params:Promise<{id:string}>})=>mobileForward(req,["admin","staff","distributor"],web=>read(web,ctx));