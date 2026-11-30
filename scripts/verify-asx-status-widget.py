"""Read the small, fixed ASX widget when the hosted status check needs its link."""

import hashlib
import json
import re
from datetime import datetime, timezone
from html.parser import HTMLParser
from urllib.request import HTTPRedirectHandler, build_opener

ORIGIN = "https://mcw59b7dl3hk0mnrsr49zd4b7jby.pub.sfmc-content.com/"
WIDGET = ORIGIN + "4q1oqu0xi3m"
SCRIPT = ORIGIN + "mompxhm4iri"
MAX_BYTES = 32 * 1024


class DirectOnly(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


class ScriptLinks(HTMLParser):
    def __init__(self):
        super().__init__()
        self.sources = []

    def handle_starttag(self, tag, attrs):
        if tag == "script":
            self.sources.extend(value for name, value in attrs if name == "src")


def verify():
    with build_opener(DirectOnly()).open(WIDGET, timeout=15) as response:
        if response.status != 200 or response.geturl() != WIDGET:
            raise ValueError("Unexpected widget response")
        if response.headers.get_content_type() != "text/html":
            raise ValueError("Unexpected widget content type")
        body = read_body(response)
    links = ScriptLinks()
    links.feed(body.decode("utf-8"))
    links.close()
    if SCRIPT not in links.sources:
        raise ValueError("Official widget script link changed")
    return dict(widget=WIDGET, script=SCRIPT, sha256=hashlib.sha256(body).hexdigest(),
                observed_at=datetime.now(timezone.utc).isoformat(), bytes=len(body))


def read_body(response):
    lengths = response.headers.get_all("Content-Length", [])
    transfer = response.headers.get("Transfer-Encoding", "").lower()
    if lengths:
        if transfer or len(lengths) != 1 or not re.fullmatch(r"[0-9]{1,8}", lengths[0]):
            raise ValueError("Ambiguous widget length")
        if not 0 < int(lengths[0]) <= MAX_BYTES:
            raise ValueError("Invalid declared widget size")
    elif transfer != "chunked":
        raise ValueError("Unverified widget response framing")
    body = response.read(MAX_BYTES + 1)
    if not 0 < len(body) <= MAX_BYTES or (lengths and len(body) != int(lengths[0])):
        raise ValueError("Incomplete or oversized widget")
    return body


if __name__ == "__main__":
    print(json.dumps(verify()))
