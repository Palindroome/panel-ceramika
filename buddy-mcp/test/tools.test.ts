import assert from "node:assert/strict";
import { before, test } from "node:test";
import { call, member, OWNER, publishSample, S } from "./setup.ts";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { app } from "../src/app.ts";
import { TASKS } from "../src/instructions.ts";
import type { Viewer } from "../src/types.ts";

const PUBLIC = ["check_workshops", "get_instructions", "get_page", "search_knowledge"];
const MEMBER = ["estimate_firing_cost", "get_my_bill", "get_my_workshops", "get_my_works"];

async function connect(studio: string, token?: string, mode: "auto" | "legacy" = "auto") {
  const client = new Client({ name: "test", version: "1" }, { versionNegotiation: { mode } });
  await client.connect(new StreamableHTTPClientTransport(new URL(`http://localhost/mcp/${studio}`), {
    fetch: (input, init) => app(new Request(input, init)),
    requestInit: token ? { headers: { authorization: `Bearer ${token}` } } : {},
  }));
  return client;
}
async function use(client: Client, name: string, args: Record<string, unknown> = {}) {
  const result = await client.callTool({ name, arguments: args });
  const text = (result.content as { text: string }[])[0].text;
  return { isError: !!result.isError, text, get data() { return JSON.parse(text); } };
}
const names = async (client: Client) => (await client.listTools()).tools.map((t) => t.name).sort();

before(async () => {
  await publishSample();
});

test("guests see public tools only, members of the studio see all, in both protocol generations", async () => {
  for (const mode of ["auto", "legacy"] as const) {
    assert.deepEqual(await names(await connect(S, undefined, mode)), PUBLIC);
    assert.deepEqual(await names(await connect(S, "demo-celina", mode)), [...PUBLIC, ...MEMBER].sort());
  }
  assert.deepEqual(await names(await connect(S, OWNER)), PUBLIC, "the owner has no works or bill of their own");
});

test("a guest can't call a member tool by name", async () => {
  const guest = await connect(S);
  for (const name of MEMBER) {
    const outcome = await use(guest, name, { kg: 1, stage: 1 }).catch((e: Error) => ({ isError: true, text: e.message }));
    assert.ok(outcome.isError, name);
    assert.doesNotMatch(outcome.text, /amount|title/);
  }
});

test("wrong tokens and other studios are refused, not treated as guests", async () => {
  const status = async (studio: string, authorization?: string) => (await app(new Request(`http://localhost/mcp/${studio}`, { method: "POST", body: "{}", headers: authorization ? { authorization } : {} }))).status;
  assert.equal(await status(S, "Bearer nope"), 401);
  assert.equal(await status(S, "Bearer constructor"), 401);
  assert.equal(await status(S, "Basic abc"), 401);
  assert.equal(await status(S, "Bearer demo-anna"), 403);
  assert.equal(await status("nieznana"), 404);
});

test("members get only their own records, even when they ask with someone else's id", async () => {
  const text = async (studio: string, token: string) => {
    const client = await connect(studio, token);
    const all = await Promise.all(["get_my_works", "get_my_bill", "get_my_workshops"].map((n) => use(client, n, { czlonek_id: "bartek", member: "celina", studio: "dwa-wypaly" })));
    return all.map((r) => r.text).join();
  };
  const [anna, bartek, celina] = await Promise.all([text("dwa-wypaly", "demo-anna"), text("dwa-wypaly", "demo-bartek"), text(S, "demo-celina")]);
  assert.match(anna, /Kubek w paski/);
  assert.doesNotMatch(anna, /Talerz obiadowy|Czajnik zielony|Raku/);
  assert.match(bartek, /Talerz obiadowy/);
  assert.doesNotMatch(bartek, /Kubek w paski|Miska|Szkliwienie krok|Czajnik/);
  assert.match(celina, /Czajnik zielony/);
  assert.doesNotMatch(celina, /Kubek w paski|Talerz|Szkliwienie krok/);
});

test("works say what is ready to collect", async () => {
  const { data } = await use(await connect("dwa-wypaly", "demo-anna"), "get_my_works");
  assert.deepEqual(data.works.map((w: { title: string; ready_for_pickup: boolean }) => [w.title, w.ready_for_pickup]), [["Kubek w paski", true], ["Miska na owoce", false], ["Wazon wysoki", false]]);
});

test("the bill adds up to amounts worked out by hand", async () => {
  const { data } = await use(await connect("dwa-wypaly", "demo-anna"), "get_my_bill");
  // clay 0.6×12 + 2×12, firings 0.5×15 + 1.2×20, celadon 1.2 kg × 120 g / 100 ml × 12 zł
  assert.equal(data.to_pay, 7.2 + 24 + 7.5 + 24 + 17.28);
  assert.equal(data.paid_total, 36);
});

test("firing costs use the member's own studio's price list", async () => {
  const anna = await connect("dwa-wypaly", "demo-anna");
  const celina = await connect(S, "demo-celina");
  assert.equal((await use(anna, "estimate_firing_cost", { kg: 2, stage: 1 })).data.total, 30);
  assert.equal((await use(celina, "estimate_firing_cost", { kg: 2, stage: 1 })).data.total, 22);
  const glazed = (await use(anna, "estimate_firing_cost", { kg: 2, stage: 2, express: true, glazes: ["celadon", "Tenmoku", "Celadon"] })).data;
  assert.deepEqual([glazed.firing, glazed.glazes.length, glazed.total], [60, 2, 60 + 28.8 + 14]);
  for (const glaze of ["Stare szkliwo", "Miętowe"]) {
    const bad = await use(anna, "estimate_firing_cost", { kg: 2, stage: 2, glazes: [glaze] });
    assert.ok(bad.isError);
    assert.match(bad.text, /Dostępne: Celadon, Tenmoku/);
  }
  assert.ok((await use(anna, "estimate_firing_cost", { kg: -1, stage: 1 })).isError);
});

test("past courses are never offered and are marked when their page is read", async () => {
  const guest = await connect(S);
  const { data } = await use(guest, "check_workshops");
  const ids = data.offers.map((o: { id: string }) => o.id);
  assert.ok(ids.includes("kurs-marzec"));
  assert.ok(!ids.includes("kurs-wrzesien"));
  assert.equal(data.as_of, "2026-12-15");
  assert.match((await use(guest, "get_page", { id: "kurs-wrzesien" })).data.note, /minął/);
  assert.match((await use(guest, "search_knowledge", { query: "intensywny kurs toczenia trzy dni" })).data.results.find((r: { id: string }) => r.id === "kurs-wrzesien").note, /minął/);
});

test("search finds the right page for everyday Polish questions", async () => {
  const guest = await connect(S);
  for (const [query, id] of [["godziny otwarcia", "kontakt"], ["własna glina", "zasady"], ["ile czasu na odbiór pracy", "zasady"], ["jak nakładać szkliwo", "jak-szkliwic"], ["bon voucher prezent", "voucher"]]) {
    assert.equal((await use(guest, "search_knowledge", { query })).data.results[0]?.id, id, query);
  }
  assert.deepEqual((await use(guest, "search_knowledge", { query: "parking helikopter" })).data.results, []);
});

test("only approved pages are visible, and edits replace the imported text", async () => {
  const guest = await connect(S);
  const set = (status: string) => call("PATCH", "/api/studio/docs", { token: OWNER, body: { ids: ["kontakt", "voucher"], status } });
  for (const status of ["draft", "hidden"]) {
    await set(status);
    assert.ok((await use(guest, "get_page", { id: "kontakt" })).isError);
    assert.doesNotMatch((await use(guest, "search_knowledge", { query: "godziny otwarcia telefon" })).text, /12:00/);
    assert.doesNotMatch((await use(guest, "check_workshops")).text, /Voucher/);
  }
  await set("approved");
  await call("PATCH", "/api/studio/docs/kontakt", { token: OWNER, body: { text: "Otwarte codziennie od 9:00." } });
  assert.equal((await use(guest, "get_page", { id: "kontakt" })).data.text, "Otwarte codziennie od 9:00.");
  await call("PATCH", "/api/studio/docs/kontakt", { token: OWNER, body: { text: null } });
  assert.match((await use(guest, "get_page", { id: "kontakt" })).data.text, /12:00/);
});

test("switching a tool or Buddy off removes it for everyone", async () => {
  await call("PUT", "/api/studio/settings", { token: OWNER, body: { enabled: true, tools: { get_my_bill: false, get_page: false } } });
  assert.deepEqual(await names(await connect(S, "demo-celina")), [...PUBLIC, ...MEMBER].filter((n) => n !== "get_my_bill" && n !== "get_page").sort());
  await call("PUT", "/api/studio/settings", { token: OWNER, body: { enabled: false, tools: {} } });
  const { availableTools } = await import("../src/tools.ts");
  assert.deepEqual(availableTools({ studioId: S, viewer: member }), []);
  await call("PUT", "/api/studio/settings", { token: OWNER, body: { enabled: true, tools: {} } });
});

test("every guide has steps and points to a panel screen", async () => {
  const guest = await connect(S);
  for (const task of TASKS) {
    const { data } = await use(guest, "get_instructions", { task });
    assert.ok(data.steps.length > 0 && data.url.startsWith("/"), task);
  }
});

test("a member of another studio is refused by the tools themselves", async () => {
  const { availableTools, TOOLS } = await import("../src/tools.ts");
  const stranger: Viewer = { ...member, studioId: "dwa-wypaly" };
  assert.deepEqual(availableTools({ studioId: S, viewer: stranger }).map((t) => t.name).sort(), PUBLIC);
  for (const t of TOOLS.filter((x) => x.membersOnly)) assert.throws(() => t.run({ studioId: S, viewer: stranger }, { kg: 1, stage: 1, glazes: [] } as never), /zalogowanych/);
});
