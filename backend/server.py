# Preview-only: the preview ingress sends /api/* to port 8001. This forwards those
# requests through the same preview proxy as pages. Not used in production.
import os
import httpx
from dotenv import load_dotenv
from starlette.applications import Starlette
from starlette.requests import Request
from starlette.responses import Response
from starlette.routing import Route

load_dotenv()

# The page proxy owns the exact preview-origin allow-list. APP_URL can differ
# between services after a fork, so never independently rewrite Origin here.
TARGET = os.environ.get("PREVIEW_PROXY_URL") or (
    "http://127.0.0.1:" + os.environ.get("PREVIEW_PORT", "3000")
)
client = httpx.AsyncClient(base_url=TARGET, timeout=60)


async def forward(request: Request):
    headers = {k: v for k, v in request.headers.items() if k.lower() not in ("host", "content-length")}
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
