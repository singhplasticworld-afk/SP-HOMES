// Preview-only: runs the vinext dev server on 127.0.0.1:5173 and exposes it on 0.0.0.0:3000
// (the preview ingress port). Not used by production builds or publishing.
import http from "node:http";
import {spawn} from "node:child_process";
import {fileURLToPath} from "node:url";

const root=fileURLToPath(new URL("..",import.meta.url));
const target="localhost:5173";
// Only this preview's own host (from the preview URL) is treated as same-origin.
const previewId=(()=>{try{return new URL(process.env.EXPO_PACKAGER_PROXY_URL||process.env.APP_URL||"").hostname.split(".")[0]}catch{return ""}})();
const previewOrigin=new RegExp("^https://"+previewId.replace(/[^a-z0-9-]/g,"")+"(\\.cluster-\\d+)?\\.preview\\.(emergentagent\\.com|emergentcf\\.cloud)$");
const vite=spawn(process.execPath,["node_modules/vite/bin/vite.js","dev","--host","127.0.0.1","--port","5173","--strictPort"],{cwd:root,stdio:"inherit"});
vite.on("exit",code=>process.exit(code??1));
for(const sig of ["SIGTERM","SIGINT"])process.on(sig,()=>{vite.kill(sig);process.exit(0)});

http.createServer((req,res)=>{
 const headers={...req.headers,host:target};
 const proto=String(req.headers["x-forwarded-proto"]||"").split(",")[0].trim()==="https"?"https":"http";
 // Only the bearer-token mobile API opts into CORS. The preview's dev-origin
 // guard runs before its route handlers, so forward mobile requests as local.
 // Keep the existing cookie-based routes restricted to this preview's host.
 if(headers.origin&&(previewOrigin.test(String(headers.origin))||/^\/api\/mobile(?:\/|$)/.test(req.url||"")))headers.origin=proto+"://"+target;
 if(headers.referer)headers.referer=headers.referer.replace(/^https?:\/\/[^/]+/,proto+"://"+target);
 const upstream=http.request({host:"127.0.0.1",port:5173,path:req.url,method:req.method,headers},r=>{
  const out={...r.headers};
  if(/^\/node_modules\/\.vite\/deps\/.+[?&]v=/.test(req.url||"")&&r.statusCode===200)out["cache-control"]="public, max-age=31536000, immutable";
  if(out.location)out.location=String(out.location).replace(/^https?:\/\/localhost:5173/,"");
  res.writeHead(r.statusCode||502,out);r.pipe(res);
 });
 upstream.on("error",()=>{if(!res.headersSent)res.writeHead(503,{"Content-Type":"text/plain"});res.end("Preview is starting, refresh in a few seconds.")});
 req.pipe(upstream);
}).listen(Number(process.env.PREVIEW_PORT||3000),"0.0.0.0");
