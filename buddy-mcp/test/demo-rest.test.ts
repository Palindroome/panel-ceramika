import assert from "node:assert/strict";
import { before, test } from "node:test";
import { app, call, OWNER, publishSample } from "./setup.ts";

const get = (path: string, token?: string) => call("GET", `/rest/v1/${path}`, { token });
const ANNA = "demo-anna";

before(async () => {
  await publishSample();
});

test("shows a member their own rows only, whatever they filter by", async () => {
  assert.deepEqual((await get("prace?select=*&order=id.desc", ANNA)).data.map((r: { id: number }) => r.id), [3, 2, 1]);
  for (const table of ["prace", "wypaly", "oplaty", "zapisy_warsztaty"]) {
    for (const row of (await get(`${table}?select=*`, ANNA)).data) assert.equal(row.czlonek_id, "anna");
    assert.deepEqual((await get(`${table}?select=*&czlonek_id=eq.bartek`, ANNA)).data, []);
  }
  assert.deepEqual((await get("profile?select=*", ANNA)).data.map((r: { id: string }) => r.id), ["anna"]);
});

test("shows the owner the whole studio and nothing of another", async () => {
  const { data } = await get("prace?select=*,profile(imie)", "demo-owner-dwa-wypaly");
  assert.deepEqual([...new Set(data.map((r: { profile: { imie: string } }) => r.profile.imie))], ["Anna Testowa", "Bartek Testowy"]);
  assert.deepEqual((await get("prace?select=*", OWNER)).data.map((r: { czlonek_id: string }) => r.czlonek_id), ["celina"]);
});

test("keeps e-mail addresses of other members from members", async () => {
  assert.doesNotMatch(JSON.stringify((await get("profile_public?select=id,imie", ANNA)).data.filter((r: { id: string }) => r.id !== "anna")), /@/);
});

test("supports the query forms the panel uses", async () => {
  const object = await app(new Request("http://localhost/rest/v1/cennik?select=*&limit=1", { headers: { authorization: `Bearer ${ANNA}`, accept: "application/vnd.pgrst.object+json" } }));
  assert.equal(((await object.json()) as { biskwit_kg: number }).biskwit_kg, 15);
  const head = await app(new Request("http://localhost/rest/v1/wypaly?select=id&status=in.(%22do%20odbioru%22,rozliczone)", { method: "HEAD", headers: { authorization: `Bearer ${ANNA}`, prefer: "count=exact" } }));
  assert.equal(head.headers.get("content-range"), "0-1/2");
  assert.equal((await get("szkliwa_cennik?select=*&aktywne=eq.true", ANNA)).data.length, 2);
  assert.deepEqual((await get("galeria?select=*", ANNA)).data, []);
});

test("refuses writes, strangers and the panel's public key", async () => {
  for (const method of ["POST", "PATCH", "DELETE"]) assert.equal((await call(method, "/rest/v1/prace", { token: ANNA })).status, 403);
  assert.equal((await call("POST", "/rest/v1/rpc/zglos_zgubienie", { token: ANNA })).status, 403);
  assert.equal((await get("prace")).status, 401);
  assert.equal((await get("prace", "forged")).status, 401);
  assert.equal((await app(new Request("http://localhost/rest/v1/prace", { headers: { apikey: "k", authorization: "Bearer k" } }))).status, 401);
});
