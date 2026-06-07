# FNSR Audit-Chain Verifier — Spec R1

A small, offline, dependency-free tool that **independently re-walks an FNSR §11 append-only
hash-chained audit log** and reports whether every link is intact — so an auditor (or a judge, or a
CI check) can verify the chain **without trusting, or even running, the daemon that wrote it**. This
manufactures *auditability* as a first-class, portable capability.

It is the build-loop's first contained, judged FNSR component. Deliberately bounded: **three
modules**, with one real cross-module dependency and one required edit, so the run exercises
`inputs_from`, snapshot-forward, and edit-tolerant `before_match` on a real model — while the tool
itself is low-stakes (reads local files only; no network), safe under a real `--network=none` boundary.

The key words **MUST**, **SHALL**, **MUST NOT** are per RFC 2119.

## The chain format (normative — must match the producer byte-for-byte)

Each line of the log is one JSON record. Records are hash-chained:
- **Canonical JSON** is the deterministic encoding used for all hashing: object keys sorted
  lexicographically (recursively), compact separators (`,` between items and `:` between key/value,
  **no spaces**), and non-ASCII characters kept raw (not `\u`-escaped). This matches the producer's
  `json.dumps(obj, sort_keys=True, separators=(",", ":"), ensure_ascii=False)`.
- **`record_hash`** = `"sha256:"` + hex SHA-256 of the canonical JSON of the record **with its own
  `record_hash` key removed**.
- **`prev_hash`** links each record to the prior record's `record_hash`; the **first** record's
  `prev_hash` is the genesis hash, **64 `0` characters**. Any edit in the middle breaks every
  downstream link (tamper-evident).
- R1 records contain only string, integer, boolean, null, object, and array values. **Float**
  canonicalization is cross-language-fragile and is **out of scope** for R1 (§9.1).

---

## §1 Scope & invariants

- **FR-1 (§1.1)** The tool **SHALL** run fully offline; it **MUST NOT** perform any network access.
- **FR-2 (§1.2)** The core logic (canonicalization, hashing, chain-walking) **MUST** be
  dependency-free and runnable both as `node …` and when imported as an ES module in a browser tab;
  node-only APIs (`fs`, `process`) are confined to the CLI wrapper, never the core. The core **MUST**
  accept input as in-memory values — records as already-parsed JS objects/arrays, never file paths;
  only the CLI wrapper touches the filesystem.
- **FR-3 (§1.3)** SHA-256 is **PROVIDED** at `src/sha256.mjs` exporting `sha256hex(string) -> 64
  lowercase hex chars` (runs in Node and the browser). The tool **MUST** import and use it and
  **MUST NOT** reimplement SHA-256 or import `node:crypto`.

## §2 Canonical JSON — module `canonical`

- **FR-4 (§2.1)** `canonicalJson(value)` **SHALL** return the canonical JSON string defined above:
  object member keys sorted lexicographically and applied **recursively** to nested objects; array
  element order preserved (elements canonicalized in place); separators `,` and `:` with **no**
  whitespace; non-ASCII kept raw. For the same value it **MUST** be byte-identical to the producer's
  canonical encoding (so hashes reproduce across languages).

## §3 Record + chain verification — module `verify` (depends on `canonical`)

- **FR-5 (§3.1)** `hashRecordBody(record)` **SHALL** return `"sha256:" + sha256hex(canonicalJson(b))`
  where `b` is a shallow copy of `record` with the `record_hash` key removed.
- **FR-6 (§3.2)** `verifyChain(records)` **SHALL** take an **array of parsed record objects in log
  order** and return `{ ok: boolean, problems: string[] }`. Walking from the genesis hash
  (64 zeros), for each record at index `i`: if its `prev_hash` does not equal the previous record's
  `record_hash` (or, for `i = 0`, the genesis hash), push `"record <i> (<record_id>): prev_hash
  break"`; if `hashRecordBody(record)` does not equal the record's stated `record_hash`, push
  `"record <i> (<record_id>): record_hash mismatch"`. `ok` is true iff `problems` is empty. The walk
  uses each record's **stated** `record_hash` as the link to the next (so a single mid-chain edit is
  reported at that record, not cascaded).
- **FR-7 (§3.3)** The genesis hash is exactly 64 `0` characters; the first record links to it.

## §4 CLI — `bin/verify.mjs`

- **FR-8 (§4.1)** `node bin/verify.mjs --log <file>` **SHALL** read the JSONL log, parse each
  non-empty line into a record, call `verifyChain`, print a one-line summary (`chain: OK` or
  `chain: BROKEN`) followed by each problem, and **exit 0** when the chain is intact, **1** when any
  problem is found. The CLI wrapper owns all filesystem I/O (FR-2).
- **FR-10 (§4.2)** Malformed input **MUST** be reported, never crash: a line that is not valid JSON,
  or a record missing the `record_hash` or `prev_hash` field, **MUST** be reported as
  `"record <i>: malformed (<reason>)"` and cause `verifyChain`/the CLI to treat the chain as broken
  (exit 1). (Added by editing the module-`verify` logic and the CLI — not by replacing them.)

## §5 Test & acceptance

- **FR-9 (§5.1)** A dependency-free test command **`node test/verify.test.mjs`** **SHALL** run all
  assertions shipped to date and exit non-zero on any failure. (This is the execution tier's
  `test_command`.) Assertions grow per shipped module. It **MUST** include:
  - `canonicalJson({b:1,a:2})` === `'{"a":2,"b":1}'`; a nested object `{z:{y:2,x:1}}` ===
    `'{"z":{"x":1,"y":2}}'`; an array `[3,1,2]` preserves order; and `"sha256:"+sha256hex(canonicalJson(b))`
    for the body of `test/fixtures/chain.good.jsonl` record 0 equals that record's stated `record_hash`
    (the cross-language reproduction proof);
  - on `test/fixtures/chain.good.jsonl` (a real 4-record chain): `verifyChain` returns `{ok:true,
    problems:[]}` and the CLI exits 0;
  - on `test/fixtures/chain.tampered.jsonl` (the same chain with record 2's body altered but its
    `record_hash` left stale): `verifyChain` returns `ok:false` with a problem matching
    `record 2` … `record_hash mismatch`, and the CLI exits 1;
  - a chain whose record 1 `prev_hash` is altered is reported as a `prev_hash break` at record 1;
  - a malformed line (missing `record_hash`) is reported as `malformed` and exits 1.

## §6 NOT in scope (defer explicitly)

- **§9.1** Float / non-integer number canonicalization (cross-language formatting differs) — R1
  chains carry only string/integer/bool/null/object/array values.
- **§9.2** Repairing or rewriting a broken chain — report only.
- **§9.3** Fetching or validating the records' *semantics* (schemas, IRIs) — this verifies the
  **hash linkage only**, not the meaning of each record.
- **§9.4** Streaming verification of multi-gigabyte logs — R1 reads the log into memory.

## §7 Delivery plan (structural backbone)

Build in three modules in dependency order; the test suite and fixtures grow with each module, so
`node test/verify.test.mjs` runs green after every module. Module 3 **edits** module 2's files.

- **Module 1 — `canonical`** — creates `src/canonical.mjs` (`canonicalJson`) and the test suite
  `test/verify.test.mjs` (canonical-JSON vectors + the sha256 reproduction proof, using the provided
  `src/sha256.mjs`). No dependencies. Covers FR-1, FR-2, FR-3, FR-4, FR-9.
- **Module 2 — `verify` + CLI** — creates `src/verify.mjs` (`hashRecordBody`, `verifyChain`,
  importing `canonical`) and `bin/verify.mjs` (the CLI), and **edits** `test/verify.test.mjs` to add
  the good/tampered chain assertions. **Depends on Module 1.** Covers FR-5, FR-6, FR-7, FR-8.
- **Module 3 — `malformed`** — **edits** `src/verify.mjs` and `bin/verify.mjs` to add malformed-line
  / missing-field detection and extends `test/verify.test.mjs` with the prev_hash-break and
  malformed-line cases. **Depends on Module 2 and edits its files.** Covers FR-10.
