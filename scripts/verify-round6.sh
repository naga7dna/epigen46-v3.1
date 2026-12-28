#!/bin/bash
# End-to-end verification of the 5 new requirements
set -e
BASE=http://localhost:3000
J=/tmp/cookies.txt
rm -f $J

echo "=== login ==="
curl -s -c $J -X POST $BASE/api/auth/login -H 'Content-Type: application/json' -d '{"username":"nagaraj","password":"nagaraj"}' | head -c 200; echo

echo "=== R4: standalone HTML export (single file, everything) ==="
curl -s -b $J -X POST $BASE/api/export -H 'Content-Type: application/json' \
  -d '{"format":"standalone","current":{"topic":"SGLT2 inhibitors in heart failure"}}' -o /tmp/standalone.html
wc -c /tmp/standalone.html
grep -c "Saved papers" /tmp/standalone.html && echo "papers section OK"
grep -c "epigen46" /tmp/standalone.html && echo "branding OK"
grep -o "<style>" /tmp/standalone.html | wc -l
grep -c "script" /tmp/standalone.html || echo "no scripts (true standalone)"

echo "=== R2: research paper generation (type=paper) ==="
curl -s -b $J -X POST $BASE/api/write/draft -H 'Content-Type: application/json' \
  -d '{"topic":"SGLT2 inhibitors in heart failure","type":"paper","papers":[{"title":"Dapagliflozin in patients with heart failure","authors":"McMurray J et al","year":2021,"journal":"NEJM"},{"title":"Empagliflozin heart failure outcomes","authors":"Packer M et al","year":2021,"journal":"NEJM"}]}' -o /tmp/paper.json
python3 -c "
import json
d = json.load(open('/tmp/paper.json'))
print('title:', d.get('title'))
print('type:', d.get('type'))
print('docId:', bool(d.get('documentId')))
html = d.get('html','')
for tag in ['<h1','Abstract','Introduction','Methods','Results','Discussion','References']:
    print(f'  {tag}:', tag in html)
"

echo "=== R1: literature draft still works (default type) ==="
curl -s -b $J -X POST $BASE/api/write/draft -H 'Content-Type: application/json' \
  -d '{"topic":"SGLT2 inhibitors heart failure","papers":[{"title":"Dapagliflozin HF trial","authors":"McMurray J et al","year":2021}]}' -o /tmp/lit.json
python3 -c "
import json
d = json.load(open('/tmp/lit.json'))
print('type:', d.get('type'), '| docId:', bool(d.get('documentId')), '| has html:', bool(d.get('html')))
"

echo "=== documents list shows the new paper kind ==="
curl -s -b $J $BASE/api/documents | python3 -c "
import json,sys
docs = json.load(sys.stdin)['documents']
for d in docs[:6]:
    print(f\"  [{d['kind']}] {d['title'][:60]} — {d['words']} words\")
"

echo "=== R4: JSON bundle now includes pipelines ==="
curl -s -b $J -X POST $BASE/api/export -H 'Content-Type: application/json' -d '{"format":"json"}' | python3 -c "
import json,sys
b = json.load(sys.stdin)
print('  papers:', len(b.get('papers',[])), '| documents:', len(b.get('documents',[])), '| pipelines:', len(b.get('pipelines',[])))
"

echo "ALL API CHECKS DONE"
