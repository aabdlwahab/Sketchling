"""Compile bundled lessons with the shipped engine. No network or third-party modules."""
import argparse
import base64
import json
import math
from pathlib import Path
import re
import subprocess
import xml.etree.ElementTree as ET

HERE = Path(__file__).resolve().parent
APP = HERE.parent
ART = APP / 'Identity' / 'Inky'


def encoded(path):
    return base64.b64encode(path.read_bytes()).decode('ascii')


def catalog():
    folder = HERE / 'assets'
    data = json.loads((folder / 'catalog.json').read_text())
    attributes = set('viewBox x y x1 y1 x2 y2 width height cx cy r rx ry d points fill stroke '
                     'fill-rule stroke-width stroke-linecap stroke-linejoin opacity fill-opacity '
                     'stroke-opacity transform data-joint'.split())
    attributes.add('{http://www.w3.org/XML/1998/namespace}space')
    for name, item in data.items():
        if name == 'custom' or not re.fullmatch(r'[a-z][a-z0-9.]{0,48}', name):
            raise ValueError(f"{name}: invalid asset ID")
        svg = (folder / (name + '.svg')).read_text().strip()
        root = ET.fromstring(svg)
        if root.tag != '{http://www.w3.org/2000/svg}svg' or not svg.startswith('<svg '):
            raise ValueError(f"{name}: expected an SVG root")
        x, y, w, h = item['viewBox']
        if not (w > 0 and h > 0) or list(map(float, root.get('viewBox').split())) != item['viewBox']:
            raise ValueError(f"{name}: inconsistent viewBox")
        if item['contact'] != [x + w / 2, y + h] or item['version'] < 1:
            raise ValueError(f"{name}: expected bottom center contact and a version")
        for slot, (cx, base, width, height) in item['anchors'].items():
            if not (x <= cx <= x + w and y <= base <= y + h and width > 0 and height > 0):
                raise ValueError(f"{name}: invalid clearance for {slot}")
        joints = item.get('joints', {})
        if sorted(n.get('data-joint') for n in root.iter() if 'data-joint' in n.attrib) != sorted(joints):
            raise ValueError(f"{name}: joint IDs must match the SVG groups")
        for joint in joints.values():
            lo, hi = joint['min'], joint['max']
            if joint['axis'] not in ('x', 'y') or not (math.isfinite(lo) and lo < hi and math.isfinite(hi)):
                raise ValueError(f"{name}: invalid joint limits")
        if any(node.tag.split('}')[-1] not in
               ('svg','g','path','circle','ellipse','rect','polygon','line','polyline')
               or any(k not in attributes or 'url(' in v.lower()
                      for k, v in node.attrib.items()) for node in root.iter()):
            raise ValueError(f"{name}: unexpected SVG content")
        item['body'] = svg.split('>',1)[1].rsplit('</svg>',1)[0]
    return json.dumps(data, separators=(',', ':')).replace('<', r'\u003c')


RENDERER = ('text', 'strokes', 'assets', 'assembly', 'spatial', 'solid', 'objects', 'map', 'drawing', 'views', 'check')


def library():
    notice = (HERE / 'assets' / 'NOTICE.txt').read_text()
    return ['const SketchlingAssetNotice = ' + json.dumps(notice).replace('<', r'\u003c') + ';',
            'const SketchlingCatalog = ' + catalog() + ';']


def checker():
    """The renderer alone, for JavaScriptCore. There is no page, sound or player."""
    return '\n'.join(["if(typeof structuredClone==='undefined')globalThis.structuredClone=x=>x===undefined?x:JSON.parse(JSON.stringify(x));",
                      *library(), *((HERE / (name + '.js')).read_text() for name in RENDERER),
                      'globalThis.inspectDrawing=unit=>SketchlingCheck.inspect(JSON.parse(unit));\n'])


def build(engine):
    examples = {}
    for name in ('area', 'fault', 'cube', 'crank', 'network', 'convolution', 'attention', 'route', 'session', 'hiding', 'answer', 'objects', 'pump', 'gears', 'pulley', 'lever', 'tank', 'cache'):
        path = HERE / 'examples' / (name + '.json')
        item = json.loads(path.read_text())
        request = item['request']
        result = subprocess.run([engine, 'drawing'], text=True, check=True,
                                input=json.dumps(request) + '\n', stdout=subprocess.PIPE)
        reply = json.loads(result.stdout)
        if not reply['ok']:
            raise ValueError(f"{name}: {reply['error']}")
        unit = reply['unit']
        if 'source' in unit and item['sourceText'] != unit['source']['text']:
            raise ValueError(f"{name}: quote checked against a different document")
        examples[name] = dict(item, unit=unit, audio=encoded(path.with_suffix('.mp3')))
    assets = dict(
        examples=examples,
        css=(HERE / 'player.css').read_text() + (APP / 'UI/inky.css').read_text(),
        room=(HERE / 'examples' / 'room.svg').read_text(),
        art={name: (ART / (name + '.svg')).read_text() for name in ('draw', 'listen', 'aha')},
        bank={name: dict(base64=encoded(HERE / 'sounds' / (name + '.wav')), loopable=name == 'pencil')
              for name in ('pencil', 'landing', 'sweep', 'tap', 'pop', 'dial', 'erase', 'stamp')})
    data = json.dumps(assets, separators=(',', ':')).replace('<', r'\u003c')
    scripts = [(HERE / (name + '.js')).read_text() for name in ('effects', *RENDERER, 'player')]
    pen = assets['art']['draw'].split('>',1)[1].rsplit('</svg>',1)[0]
    scripts.insert(0, 'const SketchlingPen = ' + json.dumps(pen).replace('<', r'\u003c') + ';')
    scripts[:0] = library()
    return '\n'.join(scripts + ['const SketchlingExamples = ' + data + ';\n'])


def standalone(js):
    template = (HERE / 'standalone.html').read_text()
    return (template.replace('<!--license-->', '<!--' + (APP / 'UI/fonts.txt').read_text() + '-->')
            .replace('@@font@@', encoded(APP / 'UI/figtree.woff2'))
            .replace('<!--brand-->', (ART / 'wordmark.svg').read_text())
            .replace('/* library */', js))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('engine', type=Path)
    parser.add_argument('--resources', type=Path)
    parser.add_argument('--html', type=Path)
    args = parser.parse_args()
    if not (args.resources or args.html):
        parser.error('Provide --resources, --html, or both')
    script = build(args.engine.resolve())
    if args.resources:
        args.resources.mkdir(parents=True, exist_ok=True)
        (args.resources / 'drawing-library.js').write_text(script)
        (args.resources / 'drawing-check.js').write_text(checker())
    if args.html:
        args.html.write_text(standalone(script))
