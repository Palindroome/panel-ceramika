import { expect, test as base, type Page, type Route } from "@playwright/test";
import type { BuddySession, ChatRequest, ChatResponse, DocsStatusRequest, DocTextRequest, SettingsRequest, StudioBuddy, StudioDoc } from "../../src/lib/buddy-api";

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

const ORIGINAL = "Oryginalny tekst strony.";
function doc(id: string, title: string, status: StudioDoc["status"]): StudioDoc {
  return { id, title, status, type: "page", url: `https://dwawypaly.example/${id}`, modified: "2026-03-01T00:00:00Z", text: ORIGINAL, edited: false };
}

/** A small stateful stand-in for the studio side of the backend. */
async function mockStudio(page: Page) {
  const state: StudioBuddy = {
    studio: { id: "dwa-wypaly", name: "Dwa Wypały", website: "https://dwawypaly.example" },
    fetchedAt: "2026-05-01T10:00:00Z",
    importedAt: null,
    enabled: true,
    tools: [
      { name: "szukaj", label: "Szukanie w stronach", description: "Szuka w zatwierdzonych stronach.", membersOnly: false, enabled: true },
      { name: "prace", label: "Moje prace", description: "Pokazuje członkowi jego prace.", membersOnly: true, enabled: true },
    ],
    docs: [],
    questions: [{ id: 1, author: "Anna", text: "Czy wypalacie raku?", createdAt: "2026-05-04T10:00:00Z" }],
  };
  const writes: { method: string; path: string; token: string | null; body: unknown }[] = [];
  await page.route(/127\.0\.0\.1:8787\/api\/studio/, (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const method = request.method();
    if (method !== "GET") {
      const body = request.postDataJSON();
      writes.push({ method, path, token: tokenOf(route), body });
      if (path === "/api/studio/import") {
        state.importedAt = "2026-05-05T10:00:00Z";
        state.docs = [doc("a", "Cennik", "draft"), doc("b", "Kontakt", "draft"), doc("c", "Stary wpis", "draft"), doc("d", "Godziny", "approved")];
      } else if (path === "/api/studio/docs") {
        const { ids, status } = body as DocsStatusRequest;
        for (const d of state.docs) if (ids.includes(d.id)) d.status = status;
      } else if (path === "/api/studio/settings") {
        const { enabled, tools } = body as SettingsRequest;
        state.enabled = enabled;
        for (const t of state.tools) t.enabled = tools[t.name];
      } else {
        const { text } = body as DocTextRequest;
        const d = state.docs.find(({ id }) => path === `/api/studio/docs/${id}`)!;
        Object.assign(d, { text: text ?? ORIGINAL, edited: text !== null });
      }
    }
    return reply(route, state);
  });
  return writes;
}

test.describe("studio", () => {
  const tab = (page: Page, name: string) => page.getByRole("tab", { name });
  async function openImported(page: Page) {
    const writes = await mockStudio(page);
    await page.goto("/buddy-test/pracownia/");
    await page.getByRole("button", { name: "Importuj" }).click();
    await expect(tab(page, "Do sprawdzenia (3)")).toBeVisible();
    writes.length = 0;
    return writes;
  }

  test("imports the website and shows where the texts come from", async ({ page }) => {
    const writes = await mockStudio(page);
    await page.goto("/buddy-test/pracownia/");
    await expect(page.getByRole("heading", { level: 1, name: "Buddy" })).toBeVisible();
    await expect(page.getByText("tylko na podstawie zatwierdzonych stron")).toBeVisible();
    await expect(page.getByText("Brak stron")).toBeVisible();
    await expect(page.getByText("jeszcze nie")).toHaveCount(1);
    await page.getByRole("button", { name: "Importuj" }).click();
    await expect(page.getByText("5 maj 2026")).toBeVisible();
    await expect(tab(page, "Zatwierdzone (1)")).toBeVisible();
    await expect(page.getByRole("link", { name: "Źródło" }).first()).toHaveAttribute("href", "https://dwawypaly.example/a");
    expect(writes).toEqual([{ method: "POST", path: "/api/studio/import", token: "demo-owner-dwa-wypaly", body: null }]);
    await expect(page.getByText("„Czy wypalacie raku?”")).toBeVisible();
  });

  test("approves several pages at once and hides one", async ({ page }) => {
    const writes = await openImported(page);
    await page.getByRole("checkbox", { name: "Zaznacz: Cennik" }).click();
    await expect(page.getByRole("checkbox", { name: "Zaznacz wszystkie" })).not.toBeChecked();
    await page.getByRole("checkbox", { name: "Zaznacz: Kontakt" }).click();
    await page.getByRole("button", { name: "Zatwierdź" }).click();
    await expect(tab(page, "Zatwierdzone (3)")).toBeVisible();
    await page.getByRole("checkbox", { name: "Zaznacz wszystkie" }).click();
    await page.getByRole("button", { name: "Ukryj" }).click();
    await expect(tab(page, "Do sprawdzenia (0)")).toBeVisible();
    await tab(page, "Ukryte (1)").click();
    await expect(page.getByRole("button", { name: "Stary wpis", exact: true })).toBeVisible();
    expect(writes.map((w) => w.body)).toEqual([{ ids: ["a", "b"], status: "approved" }, { ids: ["c"], status: "hidden" }]);
  });

  test("edits a text, guards unsaved changes and restores the original", async ({ page }) => {
    const writes = await openImported(page);
    const editor = page.getByRole("textbox", { name: "Tekst strony" });
    await page.getByRole("button", { name: "Cennik", exact: true }).click();
    await expect(editor).toHaveValue(ORIGINAL);
    await expect(page.getByRole("button", { name: "Przywróć oryginał" })).toHaveCount(0);

    await editor.fill("Moja wersja.");
    await page.keyboard.press("Escape");
    await expect(page.getByText("Odrzucić zmiany?")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByText("Odrzucić zmiany?")).toHaveCount(0);
    await expect(editor).toHaveValue("Moja wersja.");
    await page.getByRole("button", { name: "Zapisz" }).click();
    await expect(editor).toHaveCount(0);
    await expect(page.getByText("zmieniona przez Ciebie")).toBeVisible();

    await page.getByRole("button", { name: "Cennik", exact: true }).click();
    await editor.fill("Do kosza.");
    await page.getByRole("button", { name: "Anuluj" }).click();
    await page.getByRole("button", { name: "Odrzuć zmiany" }).click();
    await expect(editor).toHaveCount(0);

    await page.getByRole("button", { name: "Cennik", exact: true }).click();
    await expect(editor).toHaveValue("Moja wersja.");
    await page.getByRole("button", { name: "Przywróć oryginał" }).click();
    await page.getByRole("button", { name: "Przywróć", exact: true }).click();
    await expect(editor).toHaveCount(0);
    await expect(page.getByText("zmieniona przez Ciebie")).toHaveCount(0);
    expect(writes.map((w) => w.body)).toEqual([{ text: "Moja wersja." }, { text: null }]);
  });

  test("switches one tool, then Buddy as a whole", async ({ page }) => {
    const writes = await openImported(page);
    await expect(page.getByText("tylko dla członków")).toHaveCount(1);
    await page.getByRole("switch", { name: "Moje prace" }).click();
    await expect(page.getByRole("switch", { name: "Moje prace" })).not.toBeChecked();
    await page.getByRole("switch", { name: "Buddy włączony" }).press("Space");
    await expect(page.getByText("Buddy jest wyłączony")).toBeVisible();
    await expect(page.getByRole("switch", { name: "Buddy włączony" })).toBeFocused();
    expect(writes.map((w) => w.body)).toEqual([
      { enabled: true, tools: { szukaj: true, prace: false } },
      { enabled: false, tools: { szukaj: true, prace: false } },
    ]);
  });

  test("previews the chat as a guest", async ({ page }) => {
    await openImported(page);
    const calls = await mockBuddy(page, () => answer("Odpowiedź dla gościa"));
    await askBuddy(page, "Cennik?");
    await expect(chat(page)).toContainText("Odpowiedź dla gościa");
    expect(calls).toEqual([{ token: null, body: { message: "Cennik?", history: [], studio: "dwa-wypaly" } }]);
  });

  test("keeps the edited text when saving fails", async ({ page }) => {
    await openImported(page);
    await page.route(`${API}/api/studio/docs/a`, (route) => reply(route, { error: "Nie zapisano." }, 500));
    await page.getByRole("button", { name: "Cennik", exact: true }).click();
    await page.getByRole("textbox", { name: "Tekst strony" }).fill("Moja wersja.");
    await page.getByRole("button", { name: "Zapisz" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "Nie zapisano." })).toBeVisible();
    await expect(page.getByRole("textbox", { name: "Tekst strony" })).toHaveValue("Moja wersja.");
  });

  test("fits the screen, also with the editor open", async ({ page }) => {
    await openImported(page);
    await page.getByRole("checkbox", { name: "Zaznacz wszystkie" }).click();
    await expectNoHorizontalScroll(page);
    await page.getByRole("button", { name: "Cennik", exact: true }).click();
    await expectNoHorizontalScroll(page);
    await page.setViewportSize({ width: 320, height: 800 });
    const box = await page.getByRole("dialog").boundingBox();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(320);
  });
});
