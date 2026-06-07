// FR-8: CLI wrapper — all filesystem I/O here; core stays pure (FR-2)
// FR-10: JSON parse errors caught and forwarded as malformed sentinels
import { readFileSync } from 'fs';
import { verifyChain } from '../src/verify.mjs';

const args = process.argv.slice(2);
const logIdx = args.indexOf('--log');
if (logIdx === -1 || !args[logIdx + 1]) {
  console.error('Usage: node bin/verify.mjs --log <file>');
  process.exit(1);
}

const logFile = args[logIdx + 1];
const lines = readFileSync(logFile, 'utf8').split('\n').filter(l => l.trim());
const records = lines.map(line => {
  try {
    return JSON.parse(line);
  } catch (e) {
    return { __malformed__: true, __reason__: 'not valid JSON' };
  }
});

const { ok, problems } = verifyChain(records);
console.log(ok ? 'chain: OK' : 'chain: BROKEN');
for (const p of problems) console.log(p);
process.exit(ok ? 0 : 1);
