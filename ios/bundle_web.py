"""Bundle the existing Pulse codec with the local iOS interface."""
import argparse
from pathlib import Path

parser = argparse.ArgumentParser()
parser.add_argument("output", type=Path)
args = parser.parse_args()
ios = Path(__file__).resolve().parent
root = ios.parent
assets = ios / "Pulse"

def read(path):
    return path.read_text(encoding="utf-8-sig")

def script(path):
    # Escape an HTML closing script sequence without changing the JS string value.
    return "<script>\n" + read(path).replace("</script", "<\\/script") + "\n</script>"

html = read(assets / "Interface.html")
for marker, content in {
    "<!-- PULSE_STYLE -->": "<style>\n" + read(root / "app.css") + "\n</style>",
    "<!-- PULSE_BRIDGE -->": script(assets / "Bridge.js"),
    "<!-- PULSE_CODEC -->": script(root / "codec.js"),
    "<!-- PULSE_APP -->": script(assets / "Native.js"),
}.items():
    if html.count(marker) != 1:
        raise ValueError(f"Missing or ambiguous template marker {marker}")
    html = html.replace(marker, content)

args.output.parent.mkdir(parents=True, exist_ok=True)
args.output.write_text(html, encoding="utf-8")
