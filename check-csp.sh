#!/bin/sh
# Checks that every inline script in the built site is allowed by the page's
# Content-Security-Policy (a <meta> in templates/base.html, since GitHub Pages
# can't send headers). Prints the hashes to add when an inline script changed.
# Usage: ./check-csp.sh [public]
set -eu
exec python3 -I - "${1:-public}" <<'PY'
import base64, hashlib, html.parser, pathlib, sys

class Page(html.parser.HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=False)
        self.csp, self.scripts, self.in_script, self.buffer = None, [], False, []
        self.redirect = False

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "meta" and (attrs.get("http-equiv") or "").lower() == "content-security-policy":
            self.csp = attrs.get("content") or ""
        if tag == "meta" and (attrs.get("http-equiv") or "").lower() == "refresh":
            self.redirect = True
        if tag == "script" and "src" not in attrs and attrs.get("type") != "application/ld+json":
            self.in_script, self.buffer = True, []

    def handle_endtag(self, tag):
        if tag == "script" and self.in_script:
            self.scripts.append("".join(self.buffer))
            self.in_script = False

    def handle_data(self, data):
        if self.in_script:
            self.buffer.append(data)

root = pathlib.Path(sys.argv[1])
missing, pages = {}, 0
for path in sorted(root.rglob("*.html")):
    page = Page()
    page.feed(path.read_text(encoding="utf-8"))
    if page.csp is None:
        if not page.redirect:
            print(f"::error::{path}: no Content-Security-Policy meta")
            missing.setdefault("(no CSP)", []).append(str(path))
        continue
    pages += 1
    for script in page.scripts:
        digest = "'sha256-" + base64.b64encode(hashlib.sha256(script.encode()).digest()).decode() + "'"
        if digest not in page.csp:
            missing.setdefault(digest, []).append(str(path))

for digest, paths in missing.items():
    print(f"::error::Inline script not allowed by the CSP: add {digest} to templates/base.html (in {', '.join(paths[:3])}{', ...' if len(paths) > 3 else ''})")
if missing:
    sys.exit(1)
print(f"CSP allows every inline script on {pages} pages.")
PY
