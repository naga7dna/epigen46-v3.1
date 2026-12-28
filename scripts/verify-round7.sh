#!/bin/bash
# Verification of round-7 requirements (4,5 + engine output formats)
set -e
BASE=http://localhost:3000
J=/tmp/cj7.txt
rm -f $J

echo "=== login ==="
curl -s -c $J -X POST $BASE/api/auth/login -H 'Content-Type: application/json' -d '{"username":"nagaraj","password":"nagaraj"}' | head -c 120; echo

echo "=== Req 4: projects list ==="
curl -s -b $J -c $J $BASE/api/projects | python3 -c "
import json,sys
d=json.load(sys.stdin)
print('projects:', len(d['projects']))
for p in d['projects']: print('  -', p['name'], '| papers', p['paperCount'], '| notes', p['noteCount'])
print('active:', d['activeId'])
"

echo "=== Req 4: create project ==="
curl -s -b $J -c $J -X POST $BASE/api/projects -H 'Content-Type: application/json' -d '{"name":"Test project A"}' | python3 -c "
import json,sys
d=json.load(sys.stdin)
print('created:', d.get('project',{}).get('name'), '| active now:', d.get('activeId'))
"
ACTIVE_A=$(curl -s -b $J $BASE/api/projects | python3 -c "import json,sys; print(json.load(sys.stdin)['activeId'])")
echo "cookie active: $ACTIVE_A"

echo "=== active project scoping: papers in the NEW project should be 0 ==="
curl -s -b $J $BASE/api/project | python3 -c "
import json,sys
d=json.load(sys.stdin)
print('active project:', d['project']['name'], '| papers:', d['project']['paperCount'])
print('savedPapers count:', len(d['savedPapers']))
"

echo "=== Req 5: save a paper then DELETE it ==="
PID=$(curl -s -b $J -X POST $BASE/api/project -H 'Content-Type: application/json' -d '{"title":"Test delete paper XYZ","authors":"A, B","year":2024,"citationCount":5}' | python3 -c "import json,sys; print(json.load(sys.stdin)['paperId'])")
echo "saved paper id: $PID"
curl -s -b $J -X DELETE "$BASE/api/project?id=$PID" | head -c 100; echo
curl -s -b $J $BASE/api/project | python3 -c "
import json,sys
d=json.load(sys.stdin)
print('after delete — papers:', d['project']['paperCount'], '| still listed:', any(p['title'].startswith('Test delete') for p in d['savedPapers']))
"

echo "=== Req 4: switch back to first project (PUT) ==="
FIRST=$(curl -s -b $J $BASE/api/projects | python3 -c "
import json,sys
d=json.load(sys.stdin)
ps=[p for p in d['projects'] if p['name']!='Test project A']
print(ps[0]['id'])
")
curl -s -b $J -c $J -X PUT $BASE/api/projects -H 'Content-Type: application/json' -d "{\"id\":\"$FIRST\"}" | head -c 80; echo
curl -s -b $J $BASE/api/project | python3 -c "
import json,sys
d=json.load(sys.stdin)
print('now active:', d['project']['name'], '| papers visible:', d['project']['paperCount'])
"

echo "=== Req 4: delete the test project ==="
A_ID=$(curl -s -b $J $BASE/api/projects | python3 -c "
import json,sys
d=json.load(sys.stdin)
print([p['id'] for p in d['projects'] if p['name']=='Test project A'][0])
")
curl -s -b $J -X DELETE "$BASE/api/projects?id=$A_ID" | python3 -c "
import json,sys
d=json.load(sys.stdin)
print('deleted, new active:', d.get('activeId') is not None)
"
curl -s -b $J $BASE/api/projects | python3 -c "
import json,sys
d=json.load(sys.stdin)
print('projects remaining:', [p['name'] for p in d['projects']])
"
echo "ALL API CHECKS DONE"
