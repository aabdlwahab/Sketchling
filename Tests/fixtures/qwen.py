"""A stand-in for the Qwen 4 server: fixed answers, and a line in a log for
everything it was asked. qwen.py <file for the port> <log>"""
import base64, json, os, re, sys
from http.server import BaseHTTPRequestHandler, HTTPServer
BOARD = open(os.path.join(os.path.dirname(os.path.realpath(__file__)), 'session-board.json'), encoding='utf-8').read()
WORDS = 'Signing out deletes the record on the server, so the old cookie opens nothing.'
log = open(sys.argv[2], 'a', buffering=1, encoding='utf-8')
def between(text, name):
    found = re.search(f'<<<{name}\n(.*?)\n{name}>>>', text, re.S)
    return found and found.group(1)
class Qwen(BaseHTTPRequestHandler):
    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers['Content-Length'])))
        content, picture = body['messages'][1]['content'], None
        if isinstance(content, list):
            picture = len(base64.b64decode(content[0]['image_url']['url'].split(',')[1]))
            content = content[1]['text']
        form = body.get('response_format', {}).get('json_schema', {}).get('name', '')
        question = re.search(r'The reader asks about the part in the picture: (.*)', content)
        log.write(json.dumps({'form': form, 'highlight': between(content, 'HIGHLIGHT'), 'snip': between(content, 'PICTURE'),
                              'picture': picture, 'question': question and question.group(1)}) + '\n')
        words = BOARD if form else WORDS + ('\n[kind: text; answered: yes]' if question else '')
        data = json.dumps({'choices': [{'message': {'content': words}}]}).encode()
        self.send_response(200); self.send_header('Content-Type', 'application/json'); self.send_header('Content-Length', str(len(data))); self.end_headers(); self.wfile.write(data)
    def log_message(self, *_): pass
server = HTTPServer(('127.0.0.1', 0), Qwen)
with open(sys.argv[1], 'w') as file: file.write(str(server.server_port))
server.serve_forever()
