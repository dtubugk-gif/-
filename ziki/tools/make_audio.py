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
data = json.loads(subprocess.check_output(["node", "-e", "process.stdout.write(JSON.stringify(require('../app/src/main/assets/www/data.js')))"], cwd=here))
slug = lambda w: re.sub(r"[^a-z]+", "_", w.lower())
jobs = []
for w in data["worlds"]:
    for en, *_ in w["words"]:
        jobs += [(slug(en), en.capitalize() + ".", .9), (slug(en) + "~slow", en.capitalize() + ".", .65)]
    for i, (en, *_) in enumerate(w["sentences"]):
        q = "?" if en.split()[0] in ("Why", "Where", "Are") else "."
        jobs.append((f"s-{w['id']}-{i}", en + q, .85))
jobs += [(f"p-{k}", v, 1) for k, v in data["phrases"].items()]
jobs += [(f"l-{c.lower()}", c + ".", .85) for c in "ABCDEFGHIJKLMNOPQRSTUVWXYZ"]

vp = tempfile.mktemp(suffix=".npz")
np.savez(vp, v=np.fromfile(voice, dtype=np.float32).reshape(-1, 1, 256))
opts = ort.SessionOptions(); opts.intra_op_num_threads = 1
k = Kokoro.from_session(ort.InferenceSession(model, opts, providers=["CPUExecutionProvider"]), vp)
os.makedirs(out, exist_ok=True)
for name, text, speed in jobs[shard::shards]:
    a, sr = k.create(text, voice="v", speed=speed, lang="en-us")
    loud = np.where(np.abs(a) > .012)[0]                       # trim silence, keep short margins
    a = a[max(0, loud[0] - int(.03 * sr)): loud[-1] + int(.09 * sr)]
    n = int(.02 * sr); a[-n:] *= np.linspace(1, 0, n)
    a = a / np.abs(a).max() * .89
    with tempfile.NamedTemporaryFile(suffix=".wav") as t:
        sf.write(t.name, a, sr)
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", t.name, "-ac", "1", "-c:a", "libopus", "-b:a", "28k", f"{out}/{name}.ogg"], check=True)
