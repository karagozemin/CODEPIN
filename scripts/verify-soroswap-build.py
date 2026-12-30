"""Print only verified CI Wasm bytes on stdout. Run from the reviewed checkout."""
import hashlib
import io
import json
import pathlib
import subprocess
import sys
import tempfile
import zipfile

repo = "karagozemin/CODEPIN"
workflow = ".github/workflows/ci.yml"


def check(ok, field):
    if not ok:
        raise SystemExit("Soroswap provenance mismatch for " + field)


def api(path):
    return subprocess.check_output(["gh", "api", f"repos/{repo}/actions/{path}"])


def verified(run):
    source = subprocess.check_output(["git", "rev-parse", "HEAD"], text=True).strip()
    check(not subprocess.check_output(["git", "status", "--porcelain"]), "working tree")
    info = json.loads(api(f"runs/{run}"))
    check(info["path"] == workflow and info["repository"]["full_name"] == repo
          and info["head_sha"] == source and info["conclusion"] == "success"
          and info["event"] == "workflow_dispatch", "CI source or status")
    jobs = json.loads(api(f"runs/{run}/jobs"))["jobs"]
    for prefix in ("Build Wasm", "Quality gate"):
        check(any(j["name"].startswith(prefix) and j["conclusion"] == "success" for j in jobs), prefix)
    artifacts = json.loads(api(f"runs/{run}/artifacts"))["artifacts"]
    matches = [a for a in artifacts if a["name"] == "wasm" and not a["expired"]]
    check(len(matches) == 1, "artifact")
    artifact = matches[0]
    archive = api(f"artifacts/{artifact['id']}/zip")
    check("sha256:" + hashlib.sha256(archive).hexdigest() == artifact["digest"], "artifact digest")
    name = "codepin_soroswap.wasm"
    with zipfile.ZipFile(io.BytesIO(archive)) as z:
        check(z.namelist().count(name) == 1, "Wasm filename")
        code = z.read(name)
    with tempfile.TemporaryDirectory() as folder:
        binary = pathlib.Path(folder) / name
        binary.write_bytes(code)
        subprocess.run(["gh", "attestation", "verify", str(binary), "--repo", repo,
                        "--source-digest", source, "--signer-workflow", repo + "/" + workflow],
                       check=True, stdout=sys.stderr)
    return code


if __name__ == "__main__":
    sys.stdout.buffer.write(verified(int(sys.argv[1])))
