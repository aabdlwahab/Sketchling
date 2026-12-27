"""A stand-in for Google's picture search. It fails when anything but the
picture and the key is sent. The key decides the answer."""
import base64, json, sys
from http.server import BaseHTTPRequestHandler, HTTPServer
log = open(sys.argv[2], 'a', buffering=1)
PAGES = [
    {'url': 'https://museum.example.org/device', 'pageTitle': 'The <b>Antikythera</b> mechanism &amp; its gears, 1901', 'fullMatchingImages': [{'url': 'x'}]},
    {'url': 'https://museum.example.org/two', 'pageTitle': 'Fragment A', 'fullMatchingImages': [{'url': 'x'}]},
    {'url': 'https://museum.example.org/three', 'pageTitle': 'A third page of one site', 'fullMatchingImages': [{'url': 'x'}]},
    {'url': 'https://www.shop.example.com/poster', 'pageTitle': '<script>alert(1)</script>Poster', 'partialMatchingImages': [{'url': 'x'}]},
    {'url': 'https://words.example.net/dance', 'pageTitle': 'Only the word matches'},
    {'url': 'javascript:alert(1)', 'pageTitle': 'Bad address', 'fullMatchingImages': [{'url': 'x'}]},
    {'url': 'http://192.168.1.1/admin', 'pageTitle': 'A device at home', 'fullMatchingImages': [{'url': 'x'}]},
]
def size(data):
    """Width and height in the frame header of a JPEG."""
    at = 2
    while data[at + 1] not in (0xC0, 0xC1, 0xC2): at += 2 + int.from_bytes(data[at + 2:at + 4], 'big')
    return int.from_bytes(data[at + 7:at + 9], 'big'), int.from_bytes(data[at + 5:at + 7], 'big')
class Google(BaseHTTPRequestHandler):
    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers['Content-Length'])))
        key, problems = self.headers.get('x-goog-api-key', ''), []
        if self.path != '/v1/images:annotate': problems.append('address ' + self.path)
        if set(body) != {'requests'}: problems.append('more than requests')
        for request in body['requests']:
            if set(request) != {'image', 'features'} or set(request['image']) != {'content'}: problems.append('more than the picture')
            elif base64.b64decode(request['image']['content'])[:3] != b'\xff\xd8\xff': problems.append('not a JPEG')
            elif size(base64.b64decode(request['image']['content'])) != (600, 240): problems.append('not a small copy')
            if request['features'] != [{'type': 'WEB_DETECTION', 'maxResults': 12}]: problems.append('other features')
        log.write(json.dumps({'pictures': len(body['requests']), 'problems': problems}) + '\n')
        if problems: return self.reply(500, {})
        if 'wrong' in key: return self.reply(400, {'error': {'message': 'API key not valid. Please pass a valid API key.'}})
        found = {'webEntities': [{'description': 'Antikythera mechanism', 'score': 1.2}, {'score': .3}], 'bestGuessLabels': [{'label': 'antikythera mechanism'}], 'pagesWithMatchingImages': PAGES}
        self.reply(200, {'responses': [{'webDetection': found} for _ in body['requests']]} if body['requests'] else {})
    def reply(self, status, body):
        data = json.dumps(body).encode()
        self.send_response(status); self.send_header('Content-Type', 'application/json'); self.send_header('Content-Length', str(len(data))); self.end_headers(); self.wfile.write(data)
    def log_message(self, *_): pass
server = HTTPServer(('127.0.0.1', 0), Google)
open(sys.argv[1], 'w').write(str(server.server_port))
server.serve_forever()
