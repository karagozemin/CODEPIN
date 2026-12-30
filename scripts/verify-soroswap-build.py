"""Return verified CI Wasm programs as base64 JSON. Run from the reviewed checkout."""
import base64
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
    names = {"adapter": "codepin_soroswap.wasm", "account": "fx_oz_account.wasm",
             "verifier": "fx_oz_ed25519_verifier.wasm", "guard": "codepin_swap.wasm"}
    with zipfile.ZipFile(io.BytesIO(archive)) as z:
        check(all(z.namelist().count(n) == 1 for n in names.values()), "Wasm filenames")
        programs = {name: z.read(name) for name in names.values()}
    with tempfile.TemporaryDirectory() as folder:
        binary = pathlib.Path(folder) / names["adapter"]
        binary.write_bytes(programs[binary.name])
        results = json.loads(subprocess.check_output([
            "gh", "attestation", "verify", str(binary), "--repo", repo,
            "--source-digest", source, "--signer-workflow", repo + "/" + workflow, "--format", "json",
        ]))
    # GitHub signs one statement for the complete build. Only trust subjects
    # from the verified statement for this exact run and attempt.
    invocation = info["html_url"] + "/attempts/" + str(info["run_attempt"])
    for result in results:
        statement = result["verificationResult"]["statement"]
        if statement["predicate"]["runDetails"]["metadata"]["invocationId"] != invocation:
            continue
        for name, data in programs.items():
            digests = [s["digest"]["sha256"] for s in statement["subject"] if s["name"] == name]
            check(digests == [hashlib.sha256(data).hexdigest()], name)
        return {role: base64.b64encode(programs[n]).decode("ascii") for role, n in names.items()}
    raise SystemExit("Missing run-specific build attestation")


if __name__ == "__main__":
    print(json.dumps(verified(int(sys.argv[1]))))
