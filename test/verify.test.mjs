// FR-1, FR-2, FR-3, FR-4, FR-9: Module 1 (canonical) test suite
// FR-5, FR-6, FR-7, FR-8: Module 2 (verify + CLI) test suite
// FR-10: Module 3 (malformed) test suite
// Runnable: node test/verify.test.mjs — dependency-free, exits non-zero on any failure.
import { readFileSync } from 'fs';
import { spawnSync } from 'child_process';
import { canonicalJson } from '../src/canonical.mjs';
import { sha256hex } from '../src/sha256.mjs';
import { verifyChain } from '../src/verify.mjs';

let passed = 0;
let failed = 0;

function assertEqual(actual, expected, label) {
  if (actual === expected) {
    console.log('PASS:', label);
    passed++;
  } else {
    console.error('FAIL:', label);
    console.error('  expected:', JSON.stringify(expected));
    console.error('  actual:  ', JSON.stringify(actual));
    failed++;
  }
}

function assertOk(cond, label) {
  if (cond) {
    console.log('PASS:', label);
    passed++;
  } else {
    console.error('FAIL:', label);
    failed++;
  }
}

function equal(a, e, label) { assertEqual(a, e, label); }

// FR-4: flat object — keys sorted lexicographically
equal(canonicalJson({b:1,a:2}), '{"a":2,"b":1}', 'FR-4 flat key sort');

// FR-4: nested object — keys sorted recursively
equal(canonicalJson({z:{y:2,x:1}}), '{"z":{"x":1,"y":2}}', 'FR-4 nested key sort');

// FR-4: array — element order preserved
equal(canonicalJson([3,1,2]), '[3,1,2]', 'FR-4 array order preserved');

// FR-3, FR-4, FR-9: cross-language sha256 reproduction proof for chain.good.jsonl record 0
const goodLines = readFileSync(new URL('./fixtures/chain.good.jsonl', import.meta.url), 'utf8')
  .split('\n').filter(l => l.trim());
const rec0 = JSON.parse(goodLines[0]);
const statedHash = rec0.record_hash;
const body = Object.fromEntries(Object.entries(rec0).filter(([k]) => k !== 'record_hash'));
const computed = 'sha256:' + sha256hex(canonicalJson(body));
equal(computed, statedHash, 'FR-3,FR-4,FR-9 sha256 reproduction proof record 0');

// FR-5, FR-6, FR-7: verifyChain on good chain
const goodRecords = goodLines.map(l => JSON.parse(l));
const goodResult = verifyChain(goodRecords);
assertOk(goodResult.ok === true, 'FR-6,FR-7 verifyChain good chain ok:true');
assertOk(goodResult.problems.length === 0, 'FR-6 verifyChain good chain problems:[]');

// FR-5, FR-6: verifyChain on tampered chain
const tamperedLines = readFileSync(new URL('./fixtures/chain.tampered.jsonl', import.meta.url), 'utf8')
  .split('\n').filter(l => l.trim());
const tamperedRecords = tamperedLines.map(l => JSON.parse(l));
const tamperedResult = verifyChain(tamperedRecords);
assertOk(tamperedResult.ok === false, 'FR-6 verifyChain tampered chain ok:false');
assertOk(
  tamperedResult.problems.some(p => p.includes('record 2') && p.includes('record_hash mismatch')),
  'FR-6 tampered chain problem mentions record 2 record_hash mismatch'
);

// FR-8: CLI exits 0 on good chain
const cliGood = spawnSync(process.execPath, ['bin/verify.mjs', '--log', 'test/fixtures/chain.good.jsonl']);
assertOk(cliGood.status === 0, 'FR-8 CLI exits 0 on good chain');
assertOk(cliGood.stdout.toString().includes('chain: OK'), 'FR-8 CLI prints chain: OK');

// FR-8: CLI exits 1 on tampered chain
const cliBad = spawnSync(process.execPath, ['bin/verify.mjs', '--log', 'test/fixtures/chain.tampered.jsonl']);
assertOk(cliBad.status === 1, 'FR-8 CLI exits 1 on tampered chain');
assertOk(cliBad.stdout.toString().includes('chain: BROKEN'), 'FR-8 CLI prints chain: BROKEN');

// FR-10: prev_hash break at record 1 (alter record 1's prev_hash in memory)
const prevHashBreakRecords = goodLines.map(l => JSON.parse(l));
prevHashBreakRecords[1] = Object.assign({}, prevHashBreakRecords[1], { prev_hash: '0'.repeat(64) });
const prevHashBreakResult = verifyChain(prevHashBreakRecords);
assertOk(prevHashBreakResult.ok === false, 'FR-10 prev_hash break chain ok:false');
assertOk(
  prevHashBreakResult.problems.some(p => p.includes('record 1') && p.includes('prev_hash break')),
  'FR-10 prev_hash break reported at record 1'
);

// FR-10: malformed record (missing record_hash) — verifyChain reports malformed
const malformedLines = readFileSync(new URL('./fixtures/chain.malformed.jsonl', import.meta.url), 'utf8')
  .split('\n').filter(l => l.trim());
const malformedRecords = malformedLines.map(l => JSON.parse(l));
const malformedResult = verifyChain(malformedRecords);
assertOk(malformedResult.ok === false, 'FR-10 malformed chain ok:false');
assertOk(
  malformedResult.problems.some(p => p.includes('malformed')),
  'FR-10 malformed problem reported'
);

// FR-10: CLI exits 1 on malformed chain
const cliMalformed = spawnSync(process.execPath, ['bin/verify.mjs', '--log', 'test/fixtures/chain.malformed.jsonl']);
assertOk(cliMalformed.status === 1, 'FR-10 CLI exits 1 on malformed chain');
assertOk(cliMalformed.stdout.toString().includes('chain: BROKEN'), 'FR-10 CLI prints chain: BROKEN for malformed');

if (failed > 0) {
  console.error(`\n${failed} assertion(s) failed, ${passed} passed`);
  process.exit(1);
} else {
  console.log(`\nAll ${passed} assertions passed`);
}
