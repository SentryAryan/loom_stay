// node --import ./scripts/register-ts-resolver.mjs --test scripts/sanity-write.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";

import { createSanityWriter, requireWriteToken } from "../src/features/stays/server/sanity-write.ts";

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

test("a missing write token fails closed with a clear code and no network call", async () => {
  assert.throws(() => requireWriteToken({}), (e) => e.status === 503 && e.message === "write_not_configured");
  let called = false;
  const writer = createSanityWriter({ fetch: async () => { called = true; return json({}); } });
  const saved = process.env.SANITY_WRITE_TOKEN;
  delete process.env.SANITY_WRITE_TOKEN;
  try {
    await assert.rejects(() => writer.mutate([{ delete: { id: "x" } }]), (e) => e.status === 503 && e.message === "write_not_configured");
  } finally {
    if (saved !== undefined) process.env.SANITY_WRITE_TOKEN = saved;
  }
  assert.equal(called, false);
});

test("a mutation is one transaction to the mutate endpoint with the bearer token", async () => {
  const seen = [];
  const writer = createSanityWriter({ token: "tok", fetch: async (url, init) => { seen.push([url, init]); return json({ results: [{ id: "a" }] }); } });
  await writer.mutate([{ createOrReplace: { _id: "a", _type: "property" } }, { delete: { id: "drafts.a" } }]);
  const [url, init] = seen[0];
  assert.match(url, /^https:\/\/vxnms1ub\.api\.sanity\.io\/v[\d-]+\/data\/mutate\/production\?returnIds=true&returnDocuments=true$/);
  assert.equal(init.method, "POST");
  assert.equal(init.headers.Authorization, "Bearer tok");
  assert.deepEqual(JSON.parse(init.body).mutations.length, 2);
});

test("queries run in the raw perspective with params in the body", async () => {
  const seen = [];
  const writer = createSanityWriter({ token: "tok", fetch: async (url, init) => { seen.push([url, JSON.parse(init.body)]); return json({ result: [1] }); } });
  assert.deepEqual(await writer.query("*[_id == $id]", { id: "a" }), [1]);
  assert.match(seen[0][0], /\/data\/query\/production\?perspective=raw$/);
  assert.deepEqual(seen[0][1], { query: "*[_id == $id]", params: { id: "a" } });
});

test("failures are short codes that carry neither the token nor Sanity's body", async () => {
  const bad = createSanityWriter({ token: "super-secret", fetch: async () => json({ error: { description: "super-secret leaked" } }, 403) });
  await assert.rejects(() => bad.mutate([{ delete: { id: "a" } }]), (e) => e.status === 502 && e.message === "unavailable" && !/secret/.test(String(e.stack)));
  const down = createSanityWriter({ token: "t", fetch: async () => { throw new Error("socket"); } });
  await assert.rejects(() => down.query("*"), (e) => e.status === 502 && e.message === "unavailable");
  const odd = createSanityWriter({ token: "t", fetch: async () => json({ nope: true }) });
  await assert.rejects(() => odd.query("*"), (e) => e.status === 502);
  await assert.rejects(() => odd.mutate([{ delete: { id: "a" } }]), (e) => e.status === 502);
});

test("an image upload sends raw bytes with their type and returns the asset id", async () => {
  const seen = [];
  const writer = createSanityWriter({ token: "tok", fetch: async (url, init) => { seen.push([url, init]); return json({ document: { _id: "image-abc-10x10-jpg" } }); } });
  const id = await writer.uploadImage(new Uint8Array([1, 2, 3]), "image/jpeg", "stay photo.jpg");
  assert.equal(id, "image-abc-10x10-jpg");
  assert.match(seen[0][0], /\/assets\/images\/production\?filename=stay%20photo\.jpg$/);
  assert.equal(seen[0][1].headers["Content-Type"], "image/jpeg");
  const wrong = createSanityWriter({ token: "t", fetch: async () => json({ document: { _id: "file-abc-pdf" } }) });
  await assert.rejects(() => wrong.uploadImage(new Uint8Array(1), "image/png", "x.png"), (e) => e.status === 502);
});

test("Agent Actions generate with noWrite and the facts as a constant; the claim check asks for JSON", async () => {
  const seen = [];
  const writer = createSanityWriter({ token: "tok", fetch: async (url, init) => { seen.push([url, JSON.parse(init.body)]); return json({ summary: "s", claims: [] }); } });
  const actions = writer.copyActions();
  await actions.generate({ documentId: "drafts.property-a", instruction: "write", facts: { title: "T" } });
  await actions.claimCheck({ instruction: "check", facts: { title: "T" }, copy: { summary: "s" } });
  assert.match(seen[0][0], /\/vX\/agent\/action\/generate\/production$/);
  assert.equal(seen[0][1].noWrite, true);
  assert.deepEqual(seen[0][1].targetDocument, { operation: "edit", _id: "drafts.property-a" });
  assert.equal(seen[0][1].instructionParams.facts.value, JSON.stringify({ title: "T" }));
  assert.match(seen[1][0], /\/vX\/agent\/action\/prompt\/production$/);
  assert.equal(seen[1][1].format, "json");
});

test("a 409 from Sanity (stale revision, or an id that exists) is a conflict, and revisions come back by id", async () => {
  const stale = createSanityWriter({ token: "t", fetch: async () => json({ error: "x" }, 409) });
  await assert.rejects(() => stale.mutate([{ patch: { id: "a", ifRevisionID: "r1", set: { x: 1 } } }]), (e) => e.status === 409 && e.message === "conflict");
  const ok = createSanityWriter({ token: "t", fetch: async () => json({ results: [{ id: "a", document: { _id: "a", _rev: "r2" } }, { id: "b" }] }) });
  assert.deepEqual(await ok.mutate([{ create: { _id: "a", _type: "property" } }]), { revisions: { a: "r2" } });
});
