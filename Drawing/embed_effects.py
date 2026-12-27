"""Refresh only the bundled sound player and approved samples in the offline demos."""
import base64
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent
DOCS = ROOT.parent / "docs"
BEGIN = "<!-- sketchling-effects:begin -->"
END = "<!-- sketchling-effects:end -->"


def bundle(names):
    bank = {}
    for name in names:
        raw = (ROOT / "sounds" / (name + ".wav")).read_bytes()
        bank[name] = {"loopable": name == "pencil", "base64": base64.b64encode(raw).decode()}
    player = (ROOT / "effects.js").read_text()
    controls = (ROOT / "effects-controls.html").read_text()
    return f'\n<script>\n{player}\nconst effectBank = {json.dumps(bank)};\n</script>\n{controls}'


for page, names in [
    ("sketchling-svg-timing.html", ("tap", "sweep")),
    ("sketchling-linked-visuals.html", ("pencil", "tap", "sweep", "landing")),
]:
    path = DOCS / page
    text = path.read_text()
    if text.count(BEGIN) != 1 or text.count(END) != 1:
        raise ValueError(f"Expected one effects block in {page}")
    before, rest = text.split(BEGIN)
    _, after = rest.split(END)
    result = before + BEGIN + bundle(names) + END + after
    if result != text:
        path.write_text(result)
