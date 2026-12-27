"""Narrate a bundled example again after changing its steps. Offline, macOS only.

python3 Drawing/record.py tank
"""
import json
from pathlib import Path
import subprocess
import sys
import tempfile

HERE = Path(__file__).resolve().parent


def record(name):
    path = HERE / 'examples' / (name + '.json')
    example = json.loads(path.read_text())
    steps = [step['say'] for step in example['request']['steps']]
    speech = ' '.join(steps)
    with tempfile.TemporaryDirectory() as folder:
        subprocess.run(['swift', HERE / 'record.swift', folder, *steps], check=True)
        heard = json.loads(Path(folder, 'words.json').read_text())
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', Path(folder, 'speech.caf'),
                        '-af', 'loudnorm=I=-19:TP=-2:LRA=8', '-ar', '22050', '-ac', '1', '-b:a', '64k',
                        path.with_suffix('.mp3')], check=True)
    words, end = [], 0
    # Overlapping markers repeat a word.
    for offset, start, length, text in sorted(heard['words'], key=lambda w: (w[1], -w[2])):
        if start >= end:
            words.append([round(offset / heard['rate'] * 1000), text])
            end = start + length
    if ' '.join(w for _, w in words) != speech:
        raise SystemExit('The voice did not report every word: ' + ' '.join(w for _, w in words))
    if any(b[0] <= a[0] for a, b in zip(words, words[1:])):
        raise SystemExit(name + ': the word times go backwards')
    example['sourceText'] = speech
    example['track'] = dict(words=words, ms=round(1000 * heard['samples'] / heard['rate']))
    path.write_text(json.dumps(example, indent=2, ensure_ascii=False) + '\n')
    print(f"{name}: {len(words)} words, {example['track']['ms'] / 1000:.1f}s")


for name in sys.argv[1:]:
    record(name)
