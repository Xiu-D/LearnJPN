#!/bin/bash
# Fetches the VOICEVOX engine (2 GB download) into a folder if it is not there yet, then runs it for tools/build_voice.py.
#   tools/voicevox.sh <folder> [threads]
# With Docker running, this does the same:
#   docker run --rm -p 127.0.0.1:50121:50021 voicevox/voicevox_engine:cpu-ubuntu24.04-0.26.2
# Terms of the engine and of each voice: <folder>/resources/engine_manifest_assets/terms_of_service.md and
# <folder>/resources/character_info/*/policy.md
set -euo pipefail
folder=${1:?folder for the engine}
repo=voicevox/voicevox_engine
# The /opt/voicevox_engine layer of that image, for Intel and AMD processors. Linux only.
layer=sha256:920e8e05e3d53f63043f43011d65b15aa2b6b58b3126184638ae3e0a1d21198b
if [ ! -x "$folder/run" ]; then
  mkdir -p "$folder"
  token=$(curl -fsS "https://auth.docker.io/token?service=registry.docker.io&scope=repository:$repo:pull" | python3 -c 'import sys, json; print(json.load(sys.stdin)["token"])')
  curl -fL --retry 5 -H "Authorization: Bearer $token" "https://registry-1.docker.io/v2/$repo/blobs/$layer" -o "$folder/engine.tgz"
  echo "${layer#sha256:}  $folder/engine.tgz" | sha256sum -c
  tar xzf "$folder/engine.tgz" -C "$folder" --no-same-owner --strip-components=2 opt/voicevox_engine
  rm "$folder/engine.tgz"
fi
cd "$folder"
exec ./run --host 127.0.0.1 --port 50121 --cpu_num_threads "${2:-3}"
