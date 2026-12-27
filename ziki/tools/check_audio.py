"""Transcribe every generated clip with Whisper and list the ones that do not match.  pip install faster-whisper"""
import json, re, subprocess, sys, os
import numpy as np
from faster_whisper import WhisperModel
d = sys.argv[1]; shard, shards = int(sys.argv[2]), int(sys.argv[3]); here = os.path.dirname(os.path.abspath(__file__))
data = json.loads(subprocess.check_output(["node", "--input-type=module", "-e", "import {DATA} from './src/data.js'; process.stdout.write(JSON.stringify(DATA))"], cwd=here + '/..'))
slug = lambda w: re.sub(r"[^a-z]+", "_", w.lower()); norm = lambda s: re.sub(r"[^a-z0-9]", "", s.lower())
want = {}
for w in data["worlds"]:
    for en, *_ in w["words"]: want[slug(en)] = en; want[slug(en) + "~slow"] = en
    for i, s in enumerate(w["sentences"]): want[f"s-{w['id']}-{i}"] = s[0]
for k, v in data["phrases"].items(): want["p-" + k] = v
if os.environ.get("ONLY"): want = {k: v for k, v in want.items() if k in open(os.environ["ONLY"]).read().split()}
m = WhisperModel("small.en", device="cpu", compute_type="int8", cpu_threads=1)
def pcm(path):  # decode with ffmpeg; faster-whisper's own decoder breaks on some PyAV versions
    raw = subprocess.check_output(["ffmpeg", "-loglevel", "error", "-i", path, "-ac", "1", "-ar", "16000", "-f", "f32le", "-"])
    return np.concatenate([np.zeros(4000, np.float32), np.frombuffer(raw, np.float32), np.zeros(8000, np.float32)])
for name in sorted(want)[shard::shards]:
    segs, _ = m.transcribe(pcm(f"{d}/{name}.ogg"), beam_size=1, without_timestamps=True)
    got = " ".join(s.text for s in segs).strip()
    if norm(got) != norm(want[name]): print(f"{name}: want '{want[name]}' heard '{got}'", flush=True)
