"""Build offline/CORPUS.html: one self-contained file that opens straight from disk.

usage (from the repository root, after `npm i three@0.170.0 esbuild@0.24.0`):
    python3 tools/build-offline.py
"""
import base64, json, pathlib, subprocess

root = pathlib.Path(__file__).resolve().parent.parent
src = (root / "index.html").read_text()
i = src.index('<script type="module">'); j = src.index("</script>", i)
mod = src[i + len('<script type="module">'):j].replace("from 'three/addons/", "from 'three/examples/jsm/")
for f in ("physics", "surface"):
    mod = mod.replace(f"from './{f}.js'", f"from '../{f}.js'")  # the bundle source sits in tools/
mod = mod.replace("'eye_brown.png'", "(window.__EMBED?window.__EMBED.eye:'eye_brown.png')")
shim = ("const __E=window.__EMBED;if(__E){const _f=window.fetch.bind(window);window.fetch=(u,...a)=>{"
        "const k={'human.json':'human','shapes.json':'shapes'}[u];if(k)return Promise.resolve(new Response(__E[k],"
        "{headers:{'content-length':String(__E[k].length)}}));return _f(u,...a)}}")
lines = mod.split("\n"); last = max(k for k, l in enumerate(lines) if l.startswith("import "))
lines.insert(last + 1, shim)
tmp = root / "tools" / "_bundle_src.js"; out = root / "tools" / "_bundle.js"
tmp.write_text("\n".join(lines))
subprocess.run(["npx", "esbuild", str(tmp), "--bundle", "--format=esm", "--minify", f"--outfile={out}"], check=True, cwd=root)
shell = src[:i] + "<!--MODULE-->" + src[j + len("</script>"):]
a = shell.index('<script type="importmap">'); b = shell.index("</script>", a) + len("</script>")
shell = shell[:a] + shell[b:]
emb = {"human": (root / "human.json").read_text(), "shapes": (root / "shapes.json").read_text(),
       "eye": "data:image/png;base64," + base64.b64encode((root / "eye_brown.png").read_bytes()).decode()}
html = shell.replace("<!--MODULE-->", "<script>window.__EMBED=" + json.dumps(emb) + "</script>\n<script type=\"module\">" + out.read_text() + "</script>")
(root / "offline").mkdir(exist_ok=True); (root / "offline" / "CORPUS.html").write_text(html)
tmp.unlink(); out.unlink()
print("wrote offline/CORPUS.html", round(len(html) / 1e6, 1), "MB")
