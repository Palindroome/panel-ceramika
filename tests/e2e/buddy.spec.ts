import { expect, test as base, type Page, type Route } from "@playwright/test";
import type { BuddySession, ChatRequest, ChatResponse } from "../../src/lib/buddy-api";

const API = "http://127.0.0.1:8787";

/** Every test fails if the page so much as tries to reach the live database. */
const test = base.extend<{ noLiveDatabase: void }>({
  noLiveDatabase: [async ({ context }, use) => {
    const attempts: string[] = [];
    await context.route(/supabase\.co/, (route) => { attempts.push(route.request().url()); return route.abort(); });
    await context.routeWebSocket(/supabase\.co/, (ws) => { attempts.push(ws.url()); });
    await use();
    expect(attempts).toEqual([]);
  }, { auto: true }],
});

const tokenOf = (route: Route) => route.request().headers().authorization?.replace("Bearer ", "") ?? null;
const reply = (route: Route, json: unknown, status = 200) => route.fulfill({ status, json, headers: { "access-control-allow-origin": "*" } });
const answer = (text: string, more: Partial<ChatResponse> = {}): ChatResponse => ({ text, sources: [], forwarded: false, ...more });

type ChatCall = { token: string | null; body: ChatRequest };

/** Mocks the member side. `onChat` returns the answer, or an error message for a 503. */
async function mockBuddy(page: Page, onChat: (call: ChatCall) => ChatResponse | string | Promise<ChatResponse | string> = () => answer("ok"), enabled = true) {
  const calls: ChatCall[] = [];
  const saved: BuddySession["questions"] = [];
  await page.route(`${API}/api/buddy/session?*`, (route) => {
    const token = tokenOf(route);
    const session: BuddySession = {
      studio: { id: "dwa-wypaly", name: "Dwa Wypały" },
      viewer: token ? { name: token === "demo-anna" ? "Anna Testowa" : "Bartek Testowy" } : null,
      enabled,
      questions: token === "demo-anna" ? saved : [],
    };
    return reply(route, session);
  });
  await page.route(`${API}/api/buddy/chat`, async (route) => {
    const call = { token: tokenOf(route), body: route.request().postDataJSON() as ChatRequest };
    calls.push(call);
    const result = await onChat(call);
    if (typeof result === "string") return reply(route, { error: result }, 503);
    if (result.forwarded) saved.unshift({ id: saved.length + 1, text: call.body.message, createdAt: "2026-05-04T10:00:00Z" });
    return reply(route, result);
  });
  return calls;
}

const input = (page: Page) => page.getByRole("textbox", { name: "Pytanie do Buddy'ego" });
const chat = (page: Page) => page.getByRole("log");
async function askBuddy(page: Page, question: string) {
  await input(page).fill(question);
  await input(page).press("Enter");
}
async function choose(page: Page, label: string, option: string) {
  await page.getByRole("combobox", { name: label }).click();
  await page.getByRole("option", { name: option }).click();
}

/** A promise that the test settles itself, to hold an answer back. */
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => { resolve = r; });
  return { promise, resolve };
}

async function expectNoHorizontalScroll(page: Page) {
  for (const width of [320, 375, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `overflow at ${width}px`).toBeLessThanOrEqual(0);
  }
}

test.describe("member", () => {
  test("answers as plain text with a link for each source", async ({ page }) => {
    await mockBuddy(page, () => answer("Pierwsza linia\n<b>druga</b>", {
      sources: [{ title: "Godziny otwarcia", url: "https://dwawypaly.example/godziny" }, { title: "Moje prace", url: "/czlonek" }],
    }));
    await page.goto("/buddy-test/");
    await expect(page.getByRole("heading", { level: 1, name: "Buddy pracowni" })).toBeVisible();
    await expect(chat(page)).toContainText("Cześć Anna!");
    await expect(page.getByText("Buddy to asystent AI")).toBeVisible();
    await askBuddy(page, "Kiedy otwarte?");

    await expect(chat(page).getByText("<b>druga</b>")).toHaveText("Pierwsza linia\n<b>druga</b>", { useInnerText: true });
    const external = chat(page).getByRole("link", { name: "Godziny otwarcia" });
    await expect(external).toHaveAttribute("href", "https://dwawypaly.example/godziny");
    await expect(external).toHaveAttribute("target", "_blank");
    await expect(external).toHaveAttribute("rel", "noopener");
    const internal = chat(page).getByRole("link", { name: "Moje prace" });
    await expect(internal).toHaveAttribute("href", /^\/czlonek\/?$/);
    await expect(internal).not.toHaveAttribute("target");
  });

  test("shows unsafe source addresses as text only", async ({ page }) => {
    const urls = ["javascript:alert(1)", "http://example.com", "//example.com", "/\\example.com", "/\t/example.com", "data:text/html,x", "HTTPS:example.com", ""];
    await mockBuddy(page, () => answer("Odpowiedź", { sources: urls.map((url, i) => ({ title: `Adres ${i}`, url })) }));
    await page.goto("/buddy-test/");
    await askBuddy(page, "Pytanie");
    await expect(chat(page).getByText(/Źródło: Adres/)).toHaveCount(urls.length);
    await expect(chat(page).getByRole("link")).toHaveCount(0);
  });

  test("marks a forwarded question and refreshes the saved ones", async ({ page }) => {
    await mockBuddy(page, () => answer("Nie wiem, przekazuję.", { forwarded: true }));
    await page.goto("/buddy-test/");
    await expect(page.getByText("Jeszcze nic nie pytałaś.")).toBeVisible();
    await askBuddy(page, "Czy wypalacie raku?");
    await expect(chat(page).getByText("Przekazano pracowni")).toBeVisible();
    await expect(page.getByText("Czeka na odpowiedź pracowni.")).toBeVisible();
    await expect(page.getByText("Czy wypalacie raku?")).toHaveCount(2);
  });

  test("waits, reports an error and retries without the failed turn in the history", async ({ page }) => {
    const first = deferred<string>();
    const results: (ChatResponse | Promise<string>)[] = [answer("Odpowiedź zero"), first.promise, answer("Teraz działa")];
    const calls = await mockBuddy(page, () => results.shift()!);
    await page.goto("/buddy-test/");
    await askBuddy(page, "Pytanie zero");
    await expect(chat(page)).toContainText("Odpowiedź zero");

    await askBuddy(page, "Pytanie trudne");
    await expect(chat(page).getByText("Buddy myśli…")).toBeVisible();
    await expect(input(page)).toBeDisabled();
    await expect(page.getByRole("button", { name: "Wyślij" })).toBeDisabled();

    first.resolve("Model nie odpowiada.");
    await expect(chat(page)).toContainText("Model nie odpowiada.");
    await expect(input(page)).toBeEnabled();
    await expect(input(page)).toBeFocused();
    await expect(chat(page).getByText("Pytanie trudne")).toBeVisible();

    await chat(page).getByRole("button", { name: "Spróbuj ponownie" }).click();
    await expect(chat(page)).toContainText("Teraz działa");
    await expect(chat(page)).not.toContainText("Model nie odpowiada.");
    await expect(chat(page).getByText("Pytanie trudne")).toHaveCount(1);
    const history = [{ role: "user", text: "Pytanie zero" }, { role: "assistant", text: "Odpowiedź zero" }];
    expect(calls.map((c) => c.body)).toEqual([
      { message: "Pytanie zero", history: [] },
      { message: "Pytanie trudne", history },
      { message: "Pytanie trudne", history },
    ]);
  });

  test("sends only the last six turns", async ({ page }) => {
    const calls = await mockBuddy(page, ({ body }) => answer(`Odpowiedź na ${body.message}`));
    await page.goto("/buddy-test/");
    for (const n of [1, 2, 3, 4, 5]) {
      await askBuddy(page, `P${n}`);
      await expect(chat(page)).toContainText(`Odpowiedź na P${n}`);
    }
    expect(calls[4].body.history.map((t) => t.text)).toEqual(["P2", "Odpowiedź na P2", "P3", "Odpowiedź na P3", "P4", "Odpowiedź na P4"]);
  });

  test("switching person clears the chat and ignores a late answer", async ({ page }) => {
    const late = deferred<ChatResponse>();
    const calls = await mockBuddy(page, ({ token }) => (token === "demo-anna" ? late.promise : answer("Dla Bartka")));
    await page.goto("/buddy-test/");
    await askBuddy(page, "Sekret Anny");
    await expect(chat(page).getByText("Buddy myśli…")).toBeVisible();

    await choose(page, "Jesteś jako", "Bartek, Dwa Wypały");
    await expect(chat(page)).toContainText("Cześć Bartek!");
    const delivered = page.waitForResponse(`${API}/api/buddy/chat`);
    late.resolve(answer("Tajna odpowiedź dla Anny", { forwarded: true }));
    await (await delivered).finished();
    await askBuddy(page, "Pytanie Bartka");
    await expect(chat(page)).toContainText("Dla Bartka");
    await expect(page.locator("body")).not.toContainText("Tajna odpowiedź dla Anny");
    await expect(page.locator("body")).not.toContainText("Sekret Anny");
    expect(calls[1]).toEqual({ token: "demo-bartek", body: { message: "Pytanie Bartka", history: [] } });
  });

  test("a guest names the studio and has no saved questions", async ({ page }) => {
    const calls = await mockBuddy(page);
    await page.goto("/buddy-test/");
    await choose(page, "Jesteś jako", "Gość, Dwa Wypały");
    await expect(page.getByText("Pytania gości nie są zapisywane.")).toBeVisible();
    await askBuddy(page, "Cennik?");
    await expect(chat(page).getByText("ok", { exact: true })).toBeVisible();
    expect(calls).toEqual([{ token: null, body: { message: "Cennik?", history: [], studio: "dwa-wypaly" } }]);
  });

  test("says when the backend is not running, and recovers", async ({ page }) => {
    await page.route(`${API}/**`, (route) => route.abort());
    await page.goto("/buddy-test/");
    await expect(page.getByText("Buddy jest niedostępny")).toBeVisible();
    await expect(page.getByText("Sprawdź, czy jest uruchomiony.")).toBeVisible();
    await page.unroute(`${API}/**`);
    await mockBuddy(page);
    await page.getByRole("button", { name: "Spróbuj ponownie" }).click();
    await expect(chat(page)).toBeVisible();
  });

  test("says when the studio switched Buddy off", async ({ page }) => {
    await mockBuddy(page, undefined, false);
    await page.goto("/buddy-test/");
    await expect(page.getByText("Buddy jest wyłączony")).toBeVisible();
    await expect(input(page)).toHaveCount(0);
  });

  test("fits the screen", async ({ page }) => {
    await mockBuddy(page, () => answer(`Adres: https://dwawypaly.example/${"bardzo-dlugi-".repeat(12)}`, {
      forwarded: true,
      sources: [{ title: "Regulamin korzystania z pracowni otwartej i zasady wypału prac własnych", url: "https://dwawypaly.example/regulamin" }],
    }));
    await page.goto("/buddy-test/");
    await askBuddy(page, "x".repeat(200));
    await expect(chat(page).getByText("Przekazano pracowni")).toBeVisible();
    await expectNoHorizontalScroll(page);
  });
});

test("the real member page still answers by keyword and saves unknown questions", async ({ page }) => {
  const DB = "http://127.0.0.1:9";
  const user = { id: "u1", aud: "authenticated", role: "authenticated", email: "ola@example.com", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" };
  const session = { access_token: "x.y.z", refresh_token: "r", token_type: "bearer", expires_in: 360000, expires_at: 4102444800, user };
  await page.addInitScript((s) => localStorage.setItem("sb-127-auth-token", JSON.stringify(s)), session);
  const questions: { id: number; autor_id: string; tresc: string; status: string; odpowiedz: null }[] = [];
  await page.route(`${DB}/**`, (route) => {
    const request = route.request();
    const table = new URL(request.url()).pathname.split("/").at(-1);
    if (table === "profile") return reply(route, { id: "u1", imie: "Ola Testowa", rola: "czlonek", pracownia_id: "p1", abonament: "Open" });
    if (table === "tresci") return reply(route, [{ id: 1, typ: "faq", tytul: "Godziny otwarcia", opis: "Pracownia jest czynna 10-20.", body: "" }]);
    if (table === "pytania" && request.method() === "POST") {
      questions.unshift({ id: questions.length + 1, odpowiedz: null, ...request.postDataJSON() });
      return reply(route, null, 201);
    }
    return reply(route, table === "pytania" ? questions : []);
  });
  await page.goto("/czlonek/buddy/");
  await expect(chat(page)).toContainText("Cześć Ola!");
  await expect(page.getByText("asystent AI")).toHaveCount(0);

  await page.getByRole("button", { name: "Jakie są godziny otwarcia?" }).click();
  await expect(chat(page)).toContainText("Pracownia jest czynna 10-20.");
  await expect(chat(page)).toContainText("Źródło: Godziny otwarcia");
  await expect(chat(page).getByRole("link")).toHaveCount(0);

  await askBuddy(page, "Wypalacie raku?");
  await expect(chat(page).getByText("Przekazano pracowni")).toBeVisible();
  await expect(input(page)).toBeFocused();
  await expect(page.getByText("Czeka na odpowiedź pracowni.")).toBeVisible();
  expect(questions).toEqual([{ id: 1, autor_id: "u1", tresc: "Wypalacie raku?", status: "otwarte", odpowiedz: null }]);
});
