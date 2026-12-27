"""Transcribe every generated clip with Whisper and list the ones that do not match.  pip install faster-whisper"""
import json, re, subprocess, sys, os
from faster_whisper import WhisperModel
d = sys.argv[1]; shard, shards = int(sys.argv[2]), int(sys.argv[3]); here = os.path.dirname(os.path.abspath(__file__))
data = json.loads(subprocess.check_output(["node", "-e", "process.stdout.write(JSON.stringify(require('../app/src/main/assets/www/data.js')))"], cwd=here))
slug = lambda w: re.sub(r"[^a-z]+", "_", w.lower()); norm = lambda s: re.sub(r"[^a-z0-9]", "", s.lower())
want = {}
for w in data["worlds"]:
    for en, *_ in w["words"]: want[slug(en)] = en; want[slug(en) + "~slow"] = en
    for i, s in enumerate(w["sentences"]): want[f"s-{w['id']}-{i}"] = s[0]
for k, v in data["phrases"].items(): want["p-" + k] = v
m = WhisperModel("small.en", device="cpu", compute_type="int8", cpu_threads=1)
for name in sorted(want)[shard::shards]:
    segs, _ = m.transcribe(f"{d}/{name}.ogg", beam_size=1, without_timestamps=True)
    got = " ".join(s.text for s in segs).strip()
    if norm(got) != norm(want[name]): print(f"{name}: want '{want[name]}' heard '{got}'", flush=True)
