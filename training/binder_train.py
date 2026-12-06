"""Retrain on a free, temporary mybinder.org CPU and retrieve its weights.

Install requests and websocket-client in a local Python environment, then run
python training/binder_train.py from a checkout. Use --output-dir to keep the
artifacts separate from the shipped weights.
"""
import argparse
import base64
import io
import json
from pathlib import Path
import tempfile
import uuid
import zipfile

import requests
import websocket

ROOT = Path(__file__).resolve().parent.parent
FILES = ["package.json", "puzzle-data.js", "judge-model.js", "training/catalog.json",
         "training/train.py", "training/matcher-tools.js"]
BUILD = "https://mybinder.org/build/gh/binder-examples/requirements/HEAD"


def launch():
    with requests.get(BUILD, headers={"Accept": "text/event-stream"},
                      timeout=(20, 180), stream=True) as response:
        response.raise_for_status()
        for line in response.iter_lines(chunk_size=1):
            if not line.startswith(b"data:"):
                continue
            event = json.loads(line[5:])
            phase = event.get("phase")
            if phase == "ready":
                return event["url"].rstrip("/"), event["token"]
            if phase == "failed":
                raise RuntimeError(event.get("message", "Binder could not launch"))
            if phase:
                print("Binder", phase, flush=True)
    raise RuntimeError("Binder closed the launch stream")


def training_code():
    archive = io.BytesIO()
    with zipfile.ZipFile(archive, "w", zipfile.ZIP_DEFLATED) as bundle:
        for path in FILES:
            bundle.write(ROOT / path, path)
        # The runtime imports this file. Fitting starts from zero coefficients.
        bundle.writestr("training/weights.json", "{}")
    payload = base64.b64encode(archive.getvalue()).decode("ascii")
    return f"""
import base64, io, json, os, platform, shutil, subprocess, sys, tempfile, zipfile
from pathlib import Path
with tempfile.TemporaryDirectory() as work:
    root = Path(work)
    zipfile.ZipFile(io.BytesIO(base64.b64decode({payload!r}))).extractall(root)
    env = os.environ.copy()
    node = shutil.which('node')
    if not node or int(subprocess.check_output([node, '-v']).decode()[1:].split('.')[0]) < 22:
        tools = root / 'tools'
        subprocess.run([sys.executable, '-m', 'pip', 'install', '-q', '--target', str(tools),
                        'nodejs-wheel-binaries==22.14.0'], check=True, stdout=subprocess.PIPE)
        node = next(path for path in tools.rglob('node') if path.is_file() and os.access(path, os.X_OK))
        env['PATH'] = str(node.parent) + os.pathsep + env['PATH']
    run = subprocess.run([sys.executable, 'training/train.py', '--bundled-only'], cwd=root,
                         env=env, capture_output=True, text=True)
    if run.returncode:
        raise RuntimeError(run.stderr[-1200:])
    print(json.dumps({{'weights': (root / 'training/weights.json').read_text(), 'metrics': json.loads(run.stdout),
                       'platform': platform.system(), 'node': subprocess.check_output([node, '-v']).decode().strip()}}))
"""


def train():
    base, token = launch()
    auth = {"Authorization": "token " + token}
    api = base + "/api/kernels"
    response = requests.post(api, json={"name": "python3"}, headers=auth, timeout=30)
    response.raise_for_status()
    kernel = api + "/" + response.json()["id"]
    try:
        channel = websocket.create_connection(kernel.replace("https://", "wss://") + "/channels",
                                               header=auth, suppress_origin=True, timeout=180)
        mid = uuid.uuid4().hex
        message = {"header": {"msg_id": mid, "session": uuid.uuid4().hex, "username": "fathom",
                              "msg_type": "execute_request", "version": "5.3"},
                   "channel": "shell", "parent_header": {}, "metadata": {},
                   "content": {"code": training_code(), "silent": False, "store_history": False,
                               "user_expressions": {}, "allow_stdin": False}}
        channel.send(json.dumps(message))
        output = []
        try:
            while True:
                reply = json.loads(channel.recv())
                if reply.get("parent_header", {}).get("msg_id") != mid:
                    continue
                kind, content = reply["header"]["msg_type"], reply["content"]
                if kind == "stream" and content["name"] == "stdout":
                    output.append(content["text"])
                if kind == "error":
                    raise RuntimeError(content["ename"] + ": " + content["evalue"])
                if kind == "status" and content["execution_state"] == "idle":
                    return json.loads("".join(output))
        finally:
            channel.close()
    finally:
        requests.delete(kernel, headers=auth, timeout=20)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output-dir", type=Path, default=ROOT / "training")
    dest = parser.parse_args().output_dir
    result = train()
    weights = result.pop("weights")
    if not json.loads(weights).get("coefficients"):
        raise ValueError("Runner returned invalid weights")
    dest.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile("w", dir=dest, delete=False) as file:
        file.write(weights)
    Path(file.name).chmod(0o644)
    Path(file.name).replace(dest / "weights.json")
    print(json.dumps(result, indent=2))
