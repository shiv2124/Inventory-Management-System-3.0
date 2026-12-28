import { readFile, writeFile, unlink } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
// The existing integration suite clears its demo project on the emulator.
// Require an explicit isolated emulator endpoint to prevent accidental reuse.
const host = process.env.AUDIT_FIRESTORE_EMULATOR_HOST;
if (!/^(127\.0\.0\.1|localhost):\d+$/.test(host || '')) {
  throw new Error('Set AUDIT_FIRESTORE_EMULATOR_HOST to a dedicated local emulator. Its demo-pulsestore-rules data will be cleared.');
}
const root = fileURLToPath(new URL('../../', import.meta.url));
const temp = `tests/.firestore-audit-${randomUUID()}.mjs`;
const source = await readFile(new URL('../../tests/spark.test.mjs', import.meta.url), 'utf8');
const original = 'const invoke=(uid,data,kind)=>clients[uid].invoke(data,kind);';
if (!source.includes(original)) throw new Error('Integration test invocation changed; update the audit adapter.');
const instrumented = `import { measure } from '../tools/firestore-audit/sdk.mjs';\n${source.replace(original, "const invoke=(uid,data,kind)=>measure(uid+' '+data.action,()=>clients[uid].invoke(data,kind));")}`;
await writeFile(new URL(`../../${temp}`, import.meta.url), instrumented);
try {
  const child = spawn(process.execPath, ['--import', './tools/firestore-audit/register.mjs', '--test', temp], {
    cwd: root, stdio: 'inherit', env: { ...process.env, FIRESTORE_EMULATOR_HOST: host },
  });
  process.exitCode = await new Promise(resolve => child.on('exit', code => resolve(code ?? 1)));
} finally { await unlink(new URL(`../../${temp}`, import.meta.url)); }
