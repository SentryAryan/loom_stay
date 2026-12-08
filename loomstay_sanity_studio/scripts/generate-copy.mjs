// Writes each stay's summary, description and highlights with Sanity Agent Actions, using only that stay's own
// fields, and patches the dataset only when both checks pass (copy-check.mjs, then a model claim check).
// Usage: SANITY_WRITE_TOKEN=... node scripts/generate-copy.mjs [--dry-run] [--only <slug>] [--verify-only] [--force] [--max-calls 140]
// Output (git-ignored): scripts/out/backup-*.json, state.json (facts hash, pass/fail, call count), report.json
import {createClient} from '@sanity/client'
import {createHash} from 'node:crypto'
import {mkdirSync, readFileSync, writeFileSync, existsSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {checkCopy} from './copy-check.mjs'
import {FATAL_COPY_ERROR, STAY_FACTS_PROJECTION, generateCheckedCopy} from '../../src/features/stays/server/stay-copy.ts'

const args = process.argv.slice(2)
const flag = (n) => args.includes(`--${n}`)
const opt = (n) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : undefined)
const dryRun = flag('dry-run')
const verifyOnly = flag('verify-only')
const only = opt('only')
const maxCalls = Number(opt('max-calls') ?? 140)
const out = fileURLToPath(new URL('./out/', import.meta.url))
mkdirSync(out, {recursive: true})

const token = process.env.SANITY_WRITE_TOKEN
if (!token && !verifyOnly) {
  console.error('Set SANITY_WRITE_TOKEN (not needed for --verify-only, which reads published copy anonymously).')
  process.exit(1)
}
const client = createClient({projectId: 'vxnms1ub', dataset: 'production', apiVersion: 'vX', useCdn: false, token})

const FACTS = STAY_FACTS_PROJECTION

const statePath = out + 'state.json'
const state = existsSync(statePath) ? JSON.parse(readFileSync(statePath, 'utf8')) : {calls: 0, stays: {}}
const save = () => writeFileSync(statePath, JSON.stringify(state, null, 2))
let calls = 0
const call = async (fn) => {
  if (state.calls >= maxCalls) {
    // FATAL_COPY_ERROR makes generateCheckedCopy rethrow instead of recording a failed stay.
    const error = new Error(`Agent Action budget reached (${state.calls}/${maxCalls})`)
    error.name = FATAL_COPY_ERROR
    throw error
  }
  state.calls++
  calls++
  save()
  return fn()
}

const docs = await client.fetch(
  `*[_type == "property" && ($only == null || slug.current == $only)] | order(slug.current) {_id, "slug": slug.current, summary, description, highlights, ...${FACTS}}`,
  {only: only ?? null},
)
console.log(`${docs.length} stays, mode: ${verifyOnly ? 'verify-only' : dryRun ? 'dry-run' : 'write'}, calls used so far ${state.calls}/${maxCalls}`)

// Kept exactly as before: state.json hashes this shape, so a different one would regenerate every stay.
const factsOf = ({_id, slug, summary, description, highlights, ...f}) => f
const hashOf = (f) => createHash('sha256').update(JSON.stringify(f)).digest('hex').slice(0, 16)

if (!verifyOnly && !dryRun) {
  const file = `${out}backup-${new Date().toISOString().replace(/[:.]/g, '-')}.json`
  const all = await client.fetch(`*[_type == "property"]{_id, summary, description, highlights}`)
  writeFileSync(file, JSON.stringify(all, null, 2))
  console.log(`Backed up current copy of ${all.length} stays to ${file}`)
}

const report = []
for (const d of docs) {
  const facts = factsOf(d)
  const hash = hashOf(facts)
  const prev = state.stays[d.slug]
  if (verifyOnly) {
    const r = checkCopy(facts, d)
    report.push({slug: d.slug, status: r.ok ? 'pass' : 'fail', layer: 1, violations: r.violations})
    continue
  }
  if (prev?.passed && prev.hash === hash && !flag('force')) {
    report.push({slug: d.slug, status: 'skipped (already passed)', layer: null, violations: []})
    continue
  }
  let result
  try {
    const actions = {
      generate: ({documentId, instruction, facts: f}) =>
        call(() =>
          client.agent.action.generate({
            schemaId: '_.schemas.default',
            targetDocument: {operation: 'edit', _id: documentId},
            instruction,
            instructionParams: {facts: {type: 'constant', value: JSON.stringify(f)}},
            target: [{path: 'summary', operation: 'set'}, {path: 'description', operation: 'set'}, {path: 'highlights', operation: 'set'}],
            noWrite: true,
          }),
        ),
      claimCheck: ({instruction, facts: f, copy}) =>
        call(() =>
          client.agent.action.prompt({
            instruction,
            instructionParams: {facts: {type: 'constant', value: JSON.stringify(f)}, copy: {type: 'constant', value: JSON.stringify(copy)}},
            format: 'json',
          }),
        ),
    }
    result = await generateCheckedCopy({documentId: d._id, facts, actions})
  } catch (e) {
    if (e?.name === FATAL_COPY_ERROR) {
      save()
      writeFileSync(out + 'report.json', JSON.stringify(report, null, 2))
      console.error(e.message)
      process.exit(2)
    }
    throw e
  }
  if (result.passed && !dryRun) {
    await client.patch(d._id).set(result.copy).commit()
  }
  state.stays[d.slug] = {hash, passed: result.passed, violations: result.violations, copy: result.copy, written: result.passed && !dryRun}
  save()
  report.push({slug: d.slug, status: result.passed ? (dryRun ? 'pass (not written)' : 'pass, written') : 'FAIL', layer: result.layer, attempts: result.attempts, violations: result.violations})
  console.log(`${d.slug}: ${report.at(-1).status}${result.passed ? '' : ' - ' + result.violations.join(' | ')}`)
}

writeFileSync(out + 'report.json', JSON.stringify(report, null, 2))
const failed = report.filter((r) => r.status === 'FAIL' || r.status === 'fail')
console.log(`\n${report.length - failed.length}/${report.length} ok, ${failed.length} failed, ${calls} Agent Action calls this run (${state.calls}/${maxCalls} total)`)
for (const f of failed) console.log(`  ${f.slug}: ${f.violations.map((v) => (typeof v === 'string' ? v : `${v.rule}: ${v.text}`)).join(' | ')}`)
