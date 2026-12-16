#!/usr/bin/env python3
"""Fails if a Wasm file imports a Soroban host function that can change its own
executable. That is all it checks: not storage, not admin logic, not behaviour.
Usage: check-guard-imports.py <wasm> <env.json>"""
import json, sys

def leb(b, i):
    r = s = 0
    while True:
        x = b[i]; i += 1; r |= (x & 0x7F) << s; s += 7
        if not x & 0x80:
            return r, i

def imports(path):
    b = open(path, "rb").read()
    assert b[:4] == b"\0asm", "not wasm"
    i, out = 8, []
    while i < len(b):
        sid = b[i]; i += 1
        size, i = leb(b, i); end = i + size
        if sid == 2:
            n, i = leb(b, i)
            for _ in range(n):
                l, i = leb(b, i); mod = b[i:i+l].decode(); i += l
                l, i = leb(b, i); name = b[i:i+l].decode(); i += l
                kind = b[i]; i += 1
                if kind == 0: _, i = leb(b, i)
                else: raise SystemExit("unexpected non-function import")
                out.append((mod, name))
        i = end
    return out

wasm, envjson = sys.argv[1], sys.argv[2]
names = {(m["export"], f["export"]): f["name"]
         for m in json.load(open(envjson))["modules"] for f in m["functions"]}
FORBIDDEN = {"update_current_contract_wasm", "update_current_contract_executable_ref",
             "create_executable_tag"}
bad = 0
for mod, name in imports(wasm):
    fn = names.get((mod, name), "?")
    flag = "FORBIDDEN" if fn in FORBIDDEN else ""
    bad += bool(flag)
    print(f"{mod}.{name:3} {fn} {flag}")
print("RESULT:", "FAIL" if bad else "PASS (no executable-changing imports)")
sys.exit(1 if bad else 0)
