"""A stand-in for a model server at home: one port speaks like Ollama, the other
like LM Studio. models.py <file for the ports> <log>"""
import json, os, sys, threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
BOARD = open(os.path.join(os.path.dirname(os.path.realpath(__file__)), 'session-board.json'), encoding='utf-8').read()
log = open(sys.argv[2], 'a', buffering=1, encoding='utf-8')
class Server(BaseHTTPRequestHandler):
    def reply(self, value, code=200):
        data = value if isinstance(value, bytes) else json.dumps(value).encode()
        self.send_response(code); self.send_header('Content-Length', str(len(data))); self.end_headers(); self.wfile.write(data)
    @property
    def ollama(self): return self.server is servers[0]
    def do_GET(self):
        if self.path == '/api/tags' and self.ollama: return self.reply({'models': [{'name': 'llama3.2:latest'}, {'name': 'nomic-embed-text'}, {'name': 'qwen4:8b'}]})
        if self.path == '/v1/models' and not self.ollama: return self.reply({'data': [{'id': 'gemma-4-12b'}]})
        self.reply({'error': 'not here'}, 404)
    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers['Content-Length'])))
        if self.path == '/api/show': return self.reply({'model_info': {'llama.context_length': 131072}})
        form = body.get('format') or body.get('response_format')
        log.write(json.dumps({'path': self.path, 'model': body['model'], 'form': bool(form), 'context': body.get('options', {}).get('num_ctx')}) + '\n')
        words = BOARD if form else 'Signing out deletes the record on the server.'
        parts = [words[i:i+200] for i in range(0, len(words), 200)]
        if self.path == '/api/chat': return self.reply(''.join(json.dumps({'message': {'content': p}}) + '\n' for p in parts).encode())
        if self.path == '/v1/chat/completions':
            # Many servers refuse a field they do not know.
            if 'chat_template_kwargs' in body: return self.reply({'error': {'message': 'unknown field'}}, 400)
            return self.reply((''.join('data: ' + json.dumps({'choices': [{'delta': {'content': p}}]}) + '\n\n' for p in parts) + 'data: [DONE]\n\n').encode())
        self.reply({}, 404)
    def log_message(self, *_): pass
servers = [ThreadingHTTPServer(('127.0.0.1', 0), Server) for _ in range(2)]
with open(sys.argv[1] + '.new', 'w') as file: file.write(' '.join(str(s.server_port) for s in servers))
os.replace(sys.argv[1] + '.new', sys.argv[1])
threading.Thread(target=servers[1].serve_forever, daemon=True).start()
servers[0].serve_forever()
