"""Generate the bundled English audio with Kokoro-82M (Apache-2.0).

  pip install kokoro-onnx soundfile
  python make_audio.py MODEL.onnx VOICE.bin OUT_DIR [shard] [shards]

Writes <slug>.ogg per word, <slug>~slow.ogg, sentences s-<world>-<i>, phrases p-<id>, letters l-<x>.
"""
import json, re, subprocess, sys, tempfile, os
import numpy as np, soundfile as sf
import onnxruntime as ort
from kokoro_onnx import Kokoro

model, voice, out = sys.argv[1:4]
shard, shards = (int(sys.argv[4]), int(sys.argv[5])) if len(sys.argv) > 5 else (0, 1)
here = os.path.dirname(os.path.abspath(__file__))
data = json.loads(subprocess.check_output(["node", "--input-type=module", "-e", "import {DATA} from './src/data.js'; process.stdout.write(JSON.stringify(DATA))"], cwd=here + '/..'))
slug = lambda w: re.sub(r"[^a-z]+", "_", w.lower())
jobs = []
for w in data["worlds"]:
    for en, *_ in w["words"]:
        jobs += [(slug(en), en, .9), (slug(en) + "~slow", en, 0)]
    for i, (en, *_) in enumerate(w["sentences"]):
        q = "?" if en.split()[0] in ("Why", "Where", "Are", "Have", "Can") else "."
        jobs.append((f"s-{w['id']}-{i}", en + q, .85))
jobs += [(f"p-{k}", v, 1) for k, v in data["phrases"].items()]
jobs += [(f"l-{c.lower()}", c, .9) for c in "ABCDEFGHIJKLMNOPQRSTUVWXYZ"]

vp = tempfile.mktemp(suffix=".npz")
np.savez(vp, v=np.fromfile(voice, dtype=np.float32).reshape(-1, 1, 256))
opts = ort.SessionOptions(); opts.intra_op_num_threads = 1
k = Kokoro.from_session(ort.InferenceSession(model, opts, providers=["CPUExecutionProvider"]), vp)
os.makedirs(out, exist_ok=True)
if os.environ.get('MISSING'): jobs = [j for j in jobs if not os.path.exists(f'{out}/{j[0]}.ogg')]  # only new clips
def isolated(word):
    """A lone short word comes out mangled ("fish" -> "vaish"), so say it at the end of a sentence and cut it out."""
    a, sr = k.create(f"The next word is... {word}.", voice="v", speed=float(os.environ.get("SPEED", .9)), lang="en-us")
    quiet = np.convolve(np.abs(a), np.ones(480) / 480, "same") <= .008
    end = np.where(~quiet)[0][-1]; run = 0
    for j in range(end, 0, -1):
        run = run + 1 if quiet[j] else 0
        if run > (.16 if len(word) > 7 else .09) * sr and end - j > .3 * sr: return a[j + run - int(.07 * sr):], sr
    raise RuntimeError("no pause found before " + word)
for name, text, speed in jobs[shard::shards]:
    a, sr = isolated(text) if speed in (0, .9) else k.create(text, voice="v", speed=speed, lang="en-us")
    loud = np.where(np.abs(a) > .012)[0]                       # trim silence, keep short margins
    a = a[max(0, loud[0] - int(.03 * sr)): loud[-1] + int(.09 * sr)]
    n = int(.02 * sr); a[-n:] *= np.linspace(1, 0, n)
    a = a / np.abs(a).max() * .89
    with tempfile.NamedTemporaryFile(suffix=".wav") as t:
        sf.write(t.name, a, sr)
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", t.name, *([] if speed else ["-af", "atempo=0.68"]), "-ac", "1", "-c:a", "libopus", "-b:a", "28k", f"{out}/{name}.ogg"], check=True)
