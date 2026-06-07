// FR-2: dependency-free ES module — no node-only APIs; runnable in Node and browser
// FR-5, FR-6, FR-7: hashRecordBody and verifyChain
// FR-10: malformed input detection
import { canonicalJson } from './canonical.mjs';
import { sha256hex } from './sha256.mjs';

const GENESIS_HASH = '0'.repeat(64);

// FR-5
export function hashRecordBody(record) {
  const b = Object.fromEntries(Object.entries(record).filter(([k]) => k !== 'record_hash'));
  return 'sha256:' + sha256hex(canonicalJson(b));
}

// FR-6, FR-7, FR-10
export function verifyChain(records) {
  const problems = [];
  let prevHash = GENESIS_HASH;
  for (let i = 0; i < records.length; i++) {
    const record = records[i];
    // FR-10: sentinel set by CLI for JSON parse failures
    if (record && typeof record === 'object' && record.__malformed__) {
      problems.push(`record ${i}: malformed (${record.__reason__})`);
      continue;
    }
    // FR-10: missing required fields
    if (!record || typeof record !== 'object' || !('record_hash' in record) || !('prev_hash' in record)) {
      const reason = !record || typeof record !== 'object'
        ? 'not an object'
        : !('record_hash' in record) ? 'missing record_hash' : 'missing prev_hash';
      problems.push(`record ${i}: malformed (${reason})`);
      continue;
    }
    const record_id = record.record_id ?? '?';
    if (record.prev_hash !== prevHash) {
      problems.push(`record ${i} (${record_id}): prev_hash break`);
    }
    if (hashRecordBody(record) !== record.record_hash) {
      problems.push(`record ${i} (${record_id}): record_hash mismatch`);
    }
    prevHash = record.record_hash;
  }
  return { ok: problems.length === 0, problems };
}
