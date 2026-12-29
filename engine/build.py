"""Rebuilds ../engine.js from source. Needs git and `pip install ziglang==0.17.1`.
With the same versions the result is byte-for-byte identical to the shipped engine."""
import base64, pathlib, re, subprocess, sys, tempfile
HERE = pathlib.Path(__file__).resolve().parent
REPO, COMMIT = "https://github.com/xpple/cubiomes", "f91cf70e6eac8d3202e2e3a555494e6dadc91cd7"
SOURCES = "biomenoise biomes finders generator layers noise quadbase sin util".split()
with tempfile.TemporaryDirectory() as tmp:
    src, wasm = pathlib.Path(tmp, "cubiomes"), pathlib.Path(tmp, "engine.wasm")
    subprocess.run(["git", "init", "-q", src], check=True)
    subprocess.run(["git", "-C", src, "fetch", "-q", "--depth", "1", REPO, COMMIT], check=True)
    subprocess.run(["git", "-C", src, "checkout", "-q", "FETCH_HEAD"], check=True)
    subprocess.run([sys.executable, "-m", "ziglang", "cc", "-target", "wasm32-wasi", "-mexec-model=reactor", "-O3", "-DNDEBUG", "-Wno-everything", f"-I{src}", HERE / "wrap.c", *[src / f"{s}.c" for s in SOURCES], "-Wl,--strip-all", "-Wl,--gc-sections", "-o", wasm], check=True)
    out, new = HERE.parent / "engine.js", base64.b64encode(wasm.read_bytes()).decode()
    old = out.read_text()
    print("identical to the shipped engine" if new in old else "engine changed")
    out.write_text(re.sub(r'ENGINE_B64="[^"]*"', f'ENGINE_B64="{new}"', old))
