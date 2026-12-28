#!/usr/bin/env python3
"""A stand-in for the Codex program: it signs in after a moment and knows its
account and two models. No network and nobody's plan."""
import json, os, sys, time
HOME = os.environ.get('CODEX_HOME') or os.environ['SKETCHLING_FAKE_CODEX']
MARK = os.path.join(HOME, 'signed-in')
def send(message): print(json.dumps(message), flush=True)
for line in sys.stdin:
    asked = json.loads(line); method, number = asked.get('method'), asked.get('id')
    if number is None: continue
    if method == 'account/read':
        send({'id': number, 'result': {'account': {'type': 'chatgpt', 'email': 'painter@example.org', 'planType': 'plus'} if os.path.exists(MARK) else None}})
    elif method == 'account/login/start':
        send({'id': number, 'result': {'authUrl': 'https://example.org/sign-in'}})
        time.sleep(.6); open(MARK, 'w').close()
        send({'method': 'account/login/completed', 'params': {'success': True}})
    elif method == 'model/list':
        send({'id': number, 'result': {'data': [{'model': 'gpt-6-luna', 'isDefault': True}, {'model': 'gpt-6-sol'}]}})
    else: send({'id': number, 'result': {}})
