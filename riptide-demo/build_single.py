"""Bundle index.html and its scripts into console.html: one file you can email or open by double-clicking."""
import re
from pathlib import Path

here = Path(__file__).parent
page = (here / "index.html").read_text(encoding="utf-8")
page = re.sub(r'<script src="([\w.]+)"></script>',
              lambda m: "<script>\n" + (here / m[1]).read_text(encoding="utf-8") + "</script>", page)
# these pages are not bundled, so point to them in words instead of dead links
page = re.sub(r'<a href="(?:phone|accuracy)\.html"[^>]*>(.*?)</a>', r"\1", page)
(here / "console.html").write_text(page, encoding="utf-8", newline="\n")
print("Wrote console.html")
