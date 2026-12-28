#!/usr/bin/env python3
"""A stand-in for the Claude Code program: the same options and messages, no
network and nobody's plan. Words in the first message choose the answer."""
import copy, json, os, sys, time
HERE, WORK = os.path.dirname(os.path.realpath(__file__)), os.environ['SKETCHLING_FAKE_CLAUDE']
BOARD = json.load(open(os.path.join(HERE, 'session-board.json')))

def chapter(number):
    flow = {'title': f'Sign in {number}', 'kind': 'flow', 'parts': [{'id': 'browser', 'label': 'Browser'}, {'id': 'server', 'label': 'Server'}], 'links': [{'from': 'browser', 'to': 'server'}],
            'steps': [{'say': 'The browser sends its cookie.', 'move': ['browser', 'server']}, {'say': 'The server looks it up.', 'mark': {'server': 'good'}}]}
    picture = {'title': 'The cookie', 'kind': 'illustration', 'steps': [{'say': 'Look here.'}, {'say': 'This is the cookie.'}],
               'illustration': {'alt': 'A cookie', 'layers': [{'paths': [{'fill': '#ffe6b0', 'points': [[160, 90], [125, 68, 79, 74], [68, 126], [120, 118, 160, 143]]}], 'frames': [{'opacity': 0}, {'opacity': 1, 'offset': [10, 5.1]}]}]}}
    compare = {'title': 'Before and after', 'kind': 'compare', 'parts': [{'id': 'old', 'label': 'Signed in', 'side': 'before'}, {'id': 'new', 'label': 'Signed out', 'side': 'after'}], 'steps': [{'say': 'It opened the page.'}, {'say': 'Now it opens nothing.'}]}
    whole = {'chapter': number, 'summary': f'Question {number}', 'scenes': [flow, picture, compare]}
    return whole | ({'outline': ['The cookie', 'Signing out']} if number == 1 else {})

def checked(form, words):
    """Answers the fact check. Only one sentence of the lesson is wrong."""
    if 'clash' in form: return {'why': 'The record is deleted, not the cookie.', 'clash': 'yes'}
    def one(name, kind):
        if kind == 'string': return 'Signing out deleted the record, and the cookie stayed.'
        wrong = 'deleted the cookie' in words.split(f'[{name}] ')[1].split('\n')[0]
        found = {'part': 'Signing out deletes the cookie.', 'shows': 'It deletes the record.', 'verdict': 'contradicted' if wrong else 'supported',
                 'quote': 'Signing out deletes the record on the server.' if wrong else 'The server keeps a session record.'}
        return [found] if kind == 'array' else found
    return {name: one(name, field['type']) for name, field in form.items()}

def note(problem):
    with open(os.path.join(WORK, 'problems'), 'a') as log: log.write(problem + '\n')
def send(message): print(json.dumps(message), flush=True)
def result(words='', **more): send({'type': 'result', 'subtype': 'success', 'is_error': False, 'result': words} | more)
def filled(value): result(json.dumps(value), structured_output=value)

arguments = sys.argv[1:]
if arguments[:1] == ['auth']:
    # The first account is signed in unless a test says otherwise. Every other one has a folder.
    home = os.environ.get('CLAUDE_CONFIG_DIR')
    mark = os.path.join(home, 'signed-in') if home else os.path.join(WORK, 'signed-out')
    if arguments[1] == 'login':
        time.sleep(float(os.environ.get('SKETCHLING_FAKE_WAIT', 1)))
        if home: open(mark, 'w').close()
        elif os.path.exists(mark): os.remove(mark)
        sys.exit(0)
    if arguments[1] == 'logout':
        note('signed out the first account') if not home else os.remove(mark)
        sys.exit(0)
    signed = os.path.exists(mark) == bool(home)
    print(json.dumps({'loggedIn': True, 'authMethod': 'claude.ai', 'email': 'second@example.org' if home else 'reader@example.org', 'subscriptionType': 'max' if home else 'pro'} if signed else {'loggedIn': False, 'authMethod': 'none'}))
    sys.exit(0 if signed else 1)

given = {}
alone = ('-p', '--verbose', '--strict-mcp-config', '--safe-mode', '--disable-slash-commands', '--no-session-persistence')
while arguments:
    name = arguments.pop(0)
    given[name] = True if name in alone else arguments.pop(0)
wanted = {'--input-format': 'stream-json', '--output-format': 'stream-json', '--effort': 'low', '--tools': '', '--strict-mcp-config': True, '--safe-mode': True, '--disable-slash-commands': True, '--no-session-persistence': True, '--verbose': True, '-p': True}
for name, value in wanted.items():
    if given.pop(name, None) != value: note('option ' + name)
if given.pop('--model', '') not in ('claude-opus-5-6', 'claude-sonnet-5-6', 'claude-haiku-5-5'): note('model')
form = json.loads(given.pop('--json-schema', '{}')).get('properties', {})
# A command line on Windows is too short for the instructions, so they come in a file.
file = given.pop('--system-prompt-file', None)
if len(open(file, encoding='utf-8').read() if file else given.pop('--system-prompt', '')) < 100: note('instructions')
if given: note('unknown options ' + ' '.join(given))
if os.listdir('.'): note('files in its folder')

first = None
for turn, line in enumerate(sys.stdin):
    content = json.loads(line)['message']['content']
    words = content[-1]['text']
    first = first or words
    for picture in content[:-1]:
        if picture['source']['media_type'] != 'image/jpeg' or not picture['source']['data'].startswith('/9j/'): note('picture')
    send({'type': 'system', 'subtype': 'init', 'apiKeySource': 'none'})
    if 'TRY stop' in first: sys.exit(1)
    if 'TRY wait' in first: time.sleep(60)
    if 'TRY limit' in first:
        send({'type': 'rate_limit_event', 'rate_limit_info': {'status': 'rejected', 'resetsAt': time.time() + 60, 'rateLimitType': 'five_hour'}})
        result("You've hit your limit", is_error=True)
    elif 'TRY error' in first: result('API Error: something broke', is_error=True)
    elif 'TRY again' in first and turn == 0: result(subtype='error_max_structured_output_retries', is_error=True)
    elif 'chapter' in form:
        # Reject the first attempt, then respect the depth the engine requires.
        quick = 'Quick: teach the central idea in exactly one chapter.' in first
        if turn == 0: filled({'chapter': {'summary': 'Only words', 'scenes': []}})
        elif turn <= (1 if quick else 2):
            part = chapter(turn)
            if quick: part['outline'] = ['The cookie']
            filled({'chapter': part})
        else: filled({'answer': 'The record is gone, so the cookie is useless.'})
    elif 'topics' in form: filled({'title': 'Sessions', 'opening': {'question': 'Why does a ticket stop working?', 'visual': 'A guard tears up a ticket.'}, 'topics': [{'question': 'How does it work?', 'goal': 'The record.'}]})
    elif form and 'steps' not in form: filled(checked(form, words))
    elif form:
        board = copy.deepcopy(BOARD)
        if 'TRY facts' in first: board['steps'][2]['say'] = 'Signing out deleted the cookie, so nothing opens.'
        if 'TRY fix' in first and turn == 0: board['source']['quote'] = 'Words that are nowhere in the document.'
        filled(board)
    else: result('Signing out deletes the record, so the cookie opens nothing.\n[kind: photo; name: unknown].')
