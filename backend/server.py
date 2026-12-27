# Preview-only: the preview ingress sends /api/* to port 8001. This forwards those
# requests to the SP HOMES web app dev server. Not used in production.
import os
import re
from urllib.parse import urlparse
import httpx
from starlette.applications import Starlette
from starlette.requests import Request
from starlette.responses import Response
from starlette.routing import Route

TARGET = "http://127.0.0.1:5173"
PREVIEW_ID = re.sub(r"[^a-z0-9-]", "", (urlparse(os.environ.get("APP_URL", "")).hostname or "").split(".")[0])
PREVIEW_ORIGIN = re.compile(r"^https://" + PREVIEW_ID + r"(\.cluster-\d+)?\.preview\.(emergentagent\.com|emergentcf\.cloud)$")
client = httpx.AsyncClient(base_url=TARGET, timeout=60)


async def forward(request: Request):
    proto = (request.headers.get("x-forwarded-proto") or "").split(",")[0].strip()
    scheme = "https" if proto == "https" else "http"
    headers = {k: v for k, v in request.headers.items() if k.lower() not in ("host", "content-length")}
    headers["host"] = "localhost:5173"
    if "origin" in headers and PREVIEW_ORIGIN.match(headers["origin"]):
        headers["origin"] = f"{scheme}://localhost:5173"
    url = request.url.path + (("?" + request.url.query) if request.url.query else "")
    try:
        r = await client.request(request.method, url, headers=headers, content=await request.body())
    except httpx.HTTPError:
        return Response("Preview is starting, refresh in a few seconds.", status_code=503)
    out = [(k, v) for k, v in r.headers.multi_items() if k.lower() not in ("content-length", "content-encoding", "transfer-encoding", "connection")]
    resp = Response(content=r.content, status_code=r.status_code)
    resp.raw_headers = [(k.encode(), v.encode()) for k, v in out] + [(b"content-length", str(len(r.content)).encode())]
    return resp


app = Starlette(routes=[Route("/{path:path}", forward, methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS", "HEAD"])])
