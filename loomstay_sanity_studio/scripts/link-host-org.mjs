// Links a host document to the Clerk organization whose members manage its stays (or unlinks it).
// Usage: SANITY_WRITE_TOKEN=... node scripts/link-host-org.mjs <host-id> <org_id | --unlink> [--apply]
// Without --apply it only prints what it would change. Host ids look like host-<key>.
import {createClient} from '@sanity/client'

const [hostId, target] = process.argv.slice(2).filter((arg) => arg !== '--apply')
const apply = process.argv.includes('--apply')
const unlink = target === '--unlink'
const token = process.env.SANITY_WRITE_TOKEN

if (!hostId || !/^host-[A-Za-z0-9_-]+$/.test(hostId) || !target || (!unlink && !/^org_[A-Za-z0-9]+$/.test(target))) {
  console.error('Usage: node scripts/link-host-org.mjs <host-id> <org_id | --unlink> [--apply]')
  process.exit(1)
}
if (!token) {
  console.error('Set SANITY_WRITE_TOKEN.')
  process.exit(1)
}

const client = createClient({projectId: 'vxnms1ub', dataset: 'production', apiVersion: '2025-02-19', useCdn: false, token})

const host = await client.fetch('*[_type == "host" && _id == $id][0]{_id, name, clerkOrgId}', {id: hostId})
if (!host) {
  console.error(`No host document with id ${hostId}.`)
  process.exit(1)
}

const next = unlink ? null : target
console.log(`${host.name} (${host._id}): ${host.clerkOrgId ?? '(not linked)'} -> ${next ?? '(not linked)'}`)

if (!apply) {
  console.log('Dry run. Add --apply to write the change.')
} else {
  const patch = client.patch(host._id)
  await (next ? patch.set({clerkOrgId: next}) : patch.unset(['clerkOrgId'])).commit()
  console.log('Done.')
}
