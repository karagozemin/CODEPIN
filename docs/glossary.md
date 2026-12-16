# Glossary

- **Wasm hash**: the fingerprint of a contract's code (SHA-256 of its compiled WebAssembly). Different code has a different hash.
- **Guard**: a small CODEPIN contract. It checks the target's Wasm hash against the one you signed, then makes the call. It has no admin and stores nothing. CI checks one part of that: that its Wasm imports no function that can change its own code.
- **Pin**: a CODEPIN policy for OpenZeppelin smart accounts. It lets a session key call only listed contracts, functions and Wasm hashes.
- **Session key**: an extra key on a smart account with limited, standing permissions (for example "may swap up to 300 IN"), so the owner doesn't have to sign every action.
- **Attestation**: a signed record from GitHub Actions saying which workflow and source commit built a given Wasm hash. It lets you check that the deployed code is the code in this repo.
- **Test codes and section numbers**: R1, G4, C1 and D1 to D8 are names of tests. `D2` alone is a test: a session key can't call a pinned target directly. `D2.31`, with a dot, is section 31 of "Day 2" in the [test log](test-log.md) and has nothing to do with the test D2. `D4a`, `D4b` and `D7b` are variants of the tests D4 and D7.
