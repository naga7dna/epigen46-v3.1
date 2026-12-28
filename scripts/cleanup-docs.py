#!/usr/bin/env python3
"""Clean EDITOR-TEST marker from documents (verification cleanup)."""
import json
import urllib.request

BASE = "http://localhost:3000"

# read session cookie from the curl cookie jar
cookie = ""
for line in open("/tmp/cookies.txt"):
    if "epigen_session" in line and not line.startswith("#"):
        cookie = "epigen_session=" + line.strip().split("\t")[-1]

def req(url, data=None, method="GET"):
    r = urllib.request.Request(
        url,
        data=json.dumps(data).encode() if data else None,
        headers={"Content-Type": "application/json", "Cookie": cookie},
        method=method,
    )
    return json.load(urllib.request.urlopen(r))

docs = req(BASE + "/api/documents")["documents"]
for d in docs:
    content = d.get("content") or ""
    if "EDITOR-TEST" in content:
        cleaned = content.replace(" EDITOR-TEST ", " ").replace("EDITOR-TEST", "")
        res = req(BASE + "/api/documents/" + d["id"], {"content": cleaned}, "PUT")
        print("cleaned:", d["title"][:50], "->", "EDITOR-TEST" in res["document"]["content"])
    # fix doubled title from earlier pipeline run
    if d["title"].startswith("Literature review — Literature review"):
        new_title = d["title"].replace("Literature review — Literature review — ", "Literature review — ")
        req(BASE + "/api/documents/" + d["id"], {"title": new_title}, "PUT")
        print("retitled:", new_title[:60])
print("done")
