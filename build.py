from pathlib import Path
base = Path(__file__).parent
p = base / 'index.html'
prefix = p.read_text().split('<script>', 1)[0]
p.write_text(prefix + '<script>\n' + (base/'engine.js').read_text() + (base/'ui.js').read_text() + '\n</script></body></html>\n')
