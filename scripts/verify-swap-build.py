"""Verify the specific CI release, including an independent source rebuild."""
import base64
import hashlib
import io
import json
import os
import pathlib
import subprocess
import sys
import tempfile
import zipfile

repo = "karagozemin/CODEPIN"
workflow = ".github/workflows/ci.yml"
source = "45eb75c38b2459144ec5ed8ef67a443024f08290"
run = 52514648660
artifact = 18140998651
digest = "a8fb5b51c8ce1481a137eb9dd8ea7b6d3f9305dc51a9b093f7c130d537462c88"
wasm = "codepin_swap.wasm"
expected = "e5a031e6d130ebdfda7d364059790e6d225a134c0eac96531f054c1856450dde"
cli = os.environ.get("STELLAR") or "stellar"


def check(value, name):
    if not value:
        raise SystemExit("Mismatch: " + name)


def api(path):
    return subprocess.check_output(["gh", "api", "repos/" + repo + "/" + path])


def main(dest):
    info = json.loads(api(f"actions/runs/{run}"))
    check(info["repository"]["full_name"] == repo and info["path"] == workflow
          and info["head_sha"] == source and info["conclusion"] == "success"
          and info["event"] == "push" and info["head_branch"] == "main", "run")
    jobs = json.loads(api(f"actions/runs/{run}/jobs"))["jobs"]
    for prefix in ("Build Wasm", "Quality gate"):
        check(any(j["name"].startswith(prefix) and j["conclusion"] == "success" for j in jobs), prefix)
    meta = json.loads(api(f"actions/artifacts/{artifact}"))
    check(meta["workflow_run"]["id"] == run and meta["name"] == "wasm"
          and meta["digest"] == "sha256:" + digest, "artifact")
    archive = api(f"actions/artifacts/{artifact}/zip")
    check(hashlib.sha256(archive).hexdigest() == digest, "ZIP digest")
    code = zipfile.ZipFile(io.BytesIO(archive)).read(wasm)
    check(hashlib.sha256(code).hexdigest() == expected, "CI Wasm")
    with tempfile.TemporaryDirectory() as tmp:
        root = pathlib.Path(tmp)
        binary = root / wasm
        binary.write_bytes(code)
        rows = json.loads(api(f"attestations/sha256:{expected}?per_page=100"))["attestations"]
        bundle = root / "bundle.json"
        for row in rows:
            b = row["bundle"]
            payload = base64.b64decode(b["dsseEnvelope"]["payload"]).decode()
            if f"/actions/runs/{run}/attempts/" in payload and source in payload:
                bundle.write_text(json.dumps(b))
                break
        check(bundle.exists(), "run-specific attestation")
        subprocess.run(["gh", "attestation", "verify", str(binary), "--bundle", str(bundle),
                        "--repo", repo, "--source-digest", source,
                        "--signer-workflow", repo + "/" + workflow], check=True)
        check("30.0.1" in subprocess.check_output([cli, "--version"]).decode().splitlines()[0], "CLI")
        subprocess.run(["tar", "xf", "-", "-C", tmp],
                       input=subprocess.check_output(["git", "archive", source]), check=True)
        subprocess.run([cli, "contract", "build", "--package", "codepin-swap", "--profile", "release",
                        "--meta", "source_repo=github:" + repo], cwd=tmp, check=True,
                       env={**os.environ, "CARGO_TARGET_DIR": tmp + "/target"})
        check((root / "target/wasm32v1-none/release" / wasm).read_bytes() == code, "rebuild")
        if dest:
            pathlib.Path(dest).write_bytes(code)
    print(json.dumps(dict(source=source, workflow=workflow, run=run, artifact=artifact,
                          archiveSha256=digest, wasm=expected)))


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else None)
