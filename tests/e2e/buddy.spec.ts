import { expect } from "@playwright/test";
import type { Conversation } from "../../src/lib/buddy-api";
import { answer, API, askBuddy, chat, choosePerson, expectNoHorizontalScroll, input, mockBuddy, ndjson, reply, streamChat, test } from "./mocks";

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

test.describe("progress", () => {
  test("shows thinking and tools live, then folds them away above the answer", async ({ page }) => {
    await mockBuddy(page);
    const stream = await streamChat(page);
    await page.goto("/buddy-test/");
    await askBuddy(page, "Co z moim kubkiem?");
    const steps = chat(page).getByRole("group", { name: "Kroki Buddy'ego" });
    const status = page.getByRole("status");
    await expect(chat(page).getByText("Buddy myśli…")).toBeVisible();
    await expect(input(page)).toBeDisabled();

    const response = await stream.request(0);
    response.send({ type: "thinking", text: "Sprawdzę " });
    await expect(steps).toHaveText("Sprawdzę");
    response.send({ type: "thinking", text: "<b>prace</b>." });
    await expect(steps).toHaveText("Sprawdzę <b>prace</b>.");
    await expect(status).toHaveText("Buddy myśli");
    response.send({ type: "tool", id: "1", label: "Prace członka", detail: "kubek" });
    await expect(steps).toContainText("Sprawdzam: Prace członka (kubek)");
    await expect(steps.getByLabel("w toku")).toBeVisible();
    await expect(status).toHaveText("Sprawdzam: Prace członka");
    response.send({ type: "tool_done", id: "1", ok: true });
    await expect(steps.getByLabel("gotowe")).toBeVisible();
    response.send({ type: "tool", id: "2", label: "Cennik", detail: null });
    response.send({ type: "tool_done", id: "2", ok: false });
    await expect(steps.getByLabel("nie udało się")).toBeVisible();
    response.send({ type: "thinking", text: "Kubek czeka." });
    await expect(steps).toContainText("Kubek czeka.");

    response.send({ type: "answer", conversationId: "r1", ...answer("Kubek jest gotowy.") });
    await expect(chat(page)).toContainText("Kubek jest gotowy.");
    await expect(steps).toBeHidden();
    await expect(status).toHaveText("");
    const disclosure = chat(page).getByText("Tok myślenia (4 kroki)");
    await disclosure.press("Enter");
    await expect(steps).toBeVisible();
    await expect(steps).toContainText("Kubek czeka.");
  });

  test("puts together lines and characters split between chunks, also without a final newline", async ({ page }) => {
    await mockBuddy(page);
    const stream = await streamChat(page);
    await page.goto("/buddy-test/");
    await askBuddy(page, "Pytanie");
    const response = await stream.request(0);
    const bytes = new TextEncoder().encode(ndjson({ type: "thinking", text: "Zażółć" }, { type: "answer", conversationId: "r1", ...answer("gęślą jaźń 🏺") }).trimEnd());
    for (const byte of bytes) {
      response.write(Uint8Array.of(byte));
      await new Promise((resolve) => setTimeout(resolve, 1)); // separate packets
    }
    response.end();
    await expect(chat(page).getByText("gęślą jaźń 🏺", { exact: true })).toBeVisible();
    await chat(page).getByText("Tok myślenia (1 krok)").click();
    await expect(chat(page).getByText("Zażółć", { exact: true })).toBeVisible();
  });

  test("does not pull a reader back down while thinking continues", async ({ page }) => {
    await mockBuddy(page);
    const stream = await streamChat(page);
    await page.goto("/buddy-test/");
    await askBuddy(page, "Pytanie");
    const steps = chat(page).getByRole("group", { name: "Kroki Buddy'ego" });
    const response = await stream.request(0);
    response.send({ type: "thinking", text: "linia\n".repeat(60) });
    const distance = () => steps.evaluate((e) => e.scrollHeight - e.scrollTop - e.clientHeight);
    await expect.poll(distance).toBeLessThan(2);
    await steps.evaluate((e) => new Promise((done) => { e.addEventListener("scroll", done, { once: true }); e.scrollTop = 0; }));
    response.send({ type: "thinking", text: `${"linia\n".repeat(20)}koniec` });
    await expect(steps).toContainText("koniec");
    expect(await steps.evaluate((e) => e.scrollTop)).toBe(0);

    response.send({ type: "answer", conversationId: "r1", ...answer("Gotowe.") });
    await chat(page).getByText("Tok myślenia (1 krok)").click();
    await expect(steps).toBeVisible();
    expect(await steps.evaluate((e) => e.scrollTop), "read from the first step").toBe(0);
  });

  test("stops on request and closes the connection", async ({ page }) => {
    await mockBuddy(page);
    const stream = await streamChat(page);
    await page.goto("/buddy-test/");
    await askBuddy(page, "Długie pytanie");
    const response = await stream.request(0);
    response.send({ type: "thinking", text: "Hm" });
    await expect(chat(page)).toContainText("Hm");
    await page.getByRole("button", { name: "Zatrzymaj" }).click();
    await response.closed;
    await expect(chat(page)).toContainText("Zatrzymano odpowiedź.");
    await expect(input(page)).toBeFocused();
    await expect(chat(page).getByRole("button", { name: "Spróbuj ponownie" })).toBeEnabled();
  });
});

test.describe("problems", () => {
  test("reports an error event and retries the same question", async ({ page }) => {
    const results = ["Model nie odpowiada.", answer("Teraz działa")];
    const calls = await mockBuddy(page, () => results.shift()!);
    await page.goto("/buddy-test/");
    await askBuddy(page, "Pytanie trudne");
    await expect(chat(page)).toContainText("Model nie odpowiada.");
    await expect(input(page)).toBeFocused();
    await chat(page).getByRole("button", { name: "Spróbuj ponownie" }).click();
    await expect(chat(page)).toContainText("Teraz działa");
    await expect(chat(page)).not.toContainText("Model nie odpowiada.");
    await expect(chat(page).getByText("Pytanie trudne")).toHaveCount(1);
    expect(calls.map((c) => c.body)).toEqual(Array(2).fill({ message: "Pytanie trudne", conversationId: null }));
  });

  for (const [name, status, body, message] of [
    ["a refusal before the stream", 403, '{"error":"Buddy jest wyłączony przez pracownię."}', "Buddy jest wyłączony przez pracownię."],
    ["a stream without an answer", 200, '{"type":"thinking","text":"Hm"}\n', "Serwer Buddy'ego zwrócił błąd."],
    ["a broken line", 200, '{"type":"thin', "Serwer Buddy'ego zwrócił błąd."],
  ] as const) {
    test(`reports ${name}`, async ({ page }) => {
      await mockBuddy(page);
      await page.route(`${API}/api/buddy/chat`, (route) => route.fulfill({ status, body, headers: { "access-control-allow-origin": "*" } }));
      await page.goto("/buddy-test/");
      await askBuddy(page, "Pytanie");
      await expect(chat(page)).toContainText(message);
      await expect(input(page)).toBeEnabled();
    });
  }

  test("says when the backend is not running, and recovers", async ({ page }) => {
    await page.route(`${API}/api/**`, (route) => route.abort());
    await page.goto("/buddy-test/");
    await expect(page.getByText("Buddy jest niedostępny")).toBeVisible();
    await expect(page.getByText("Sprawdź, czy jest uruchomiony.")).toBeVisible();
    await page.unroute(`${API}/api/**`);
    await mockBuddy(page);
    await page.getByRole("button", { name: "Spróbuj ponownie" }).click();
    await expect(chat(page)).toBeVisible();
  });

  test("says when the studio switched Buddy off", async ({ page }) => {
    await mockBuddy(page, undefined, { enabled: false });
    await page.goto("/buddy-test/");
    await expect(page.getByText("Buddy jest wyłączony")).toBeVisible();
    await expect(input(page)).toHaveCount(0);
  });
});

test.describe("conversations", () => {
  const old: Conversation = { id: "stara", title: "Ile kosztuje wypał?", messages: [{ role: "user", text: "Ile kosztuje wypał?" }, { role: "assistant", text: "15 zł za kilogram.", sources: [{ title: "Cennik", url: "/czlonek/rachunek" }], forwarded: false }] };

  test("continues one conversation, then starts a new one", async ({ page }) => {
    const calls = await mockBuddy(page, ({ body }) => answer(`Odpowiedź na: ${body.message}`));
    await page.goto("/buddy-test/");
    await expect(page.getByRole("button", { name: "Nowa rozmowa" })).toBeDisabled();
    for (const q of ["Pierwsze", "Drugie"]) {
      await askBuddy(page, q);
      await expect(chat(page)).toContainText(`Odpowiedź na: ${q}`);
    }
    await page.getByRole("button", { name: "Nowa rozmowa" }).click();
    await expect(chat(page)).not.toContainText("Pierwsze");
    await expect(input(page)).toBeFocused();
    await askBuddy(page, "Trzecie");
    await expect(chat(page)).toContainText("Odpowiedź na: Trzecie");
    expect(calls.map((c) => c.body)).toEqual([
      { message: "Pierwsze", conversationId: null },
      { message: "Drugie", conversationId: "r1" },
      { message: "Trzecie", conversationId: null },
    ]);
    await expect(page.getByRole("tab", { name: "Rozmowy (2)" })).toBeVisible();
  });

  test("reopens an earlier conversation and continues it", async ({ page }) => {
    const calls = await mockBuddy(page, () => answer("Także 15 zł."), { conversations: [old] });
    await page.goto("/buddy-test/");
    await page.getByRole("tab", { name: "Rozmowy (1)" }).click();
    await page.getByRole("button", { name: "Ile kosztuje wypał?" }).click();
    await expect(chat(page)).toContainText("15 zł za kilogram.");
    await expect(chat(page).getByRole("link", { name: "Cennik" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Ile kosztuje wypał?" })).toHaveAttribute("aria-current", "true");
    await askBuddy(page, "A szkliwny?");
    await expect(chat(page)).toContainText("Także 15 zł.");
    expect(calls[0].body).toEqual({ message: "A szkliwny?", conversationId: "stara" });
  });

  test("keeps the open conversation on another page and after a reload, separately for each person", async ({ page }) => {
    await mockBuddy(page, () => answer("Zapamiętane"));
    await page.goto("/buddy-test/");
    await askBuddy(page, "Pytanie Anny");
    await expect(chat(page)).toContainText("Zapamiętane");
    await page.getByRole("link", { name: "Moje prace" }).click();
    await expect(page.getByRole("heading", { name: "Moje prace w pracowni" })).toBeVisible();
    await page.getByRole("link", { name: "Buddy" }).click();
    await expect(chat(page)).toContainText("Zapamiętane");
    await page.reload();
    await expect(chat(page)).toContainText("Zapamiętane");
    await choosePerson(page, "Bartek, Dwa Wypały");
    await expect(chat(page)).toContainText("Cześć Bartek!");
    await expect(page.locator("body")).not.toContainText("Pytanie Anny");
    await choosePerson(page, "Anna, Dwa Wypały");
    await expect(chat(page)).toContainText("Zapamiętane");
  });

  test("starts over when the remembered conversation is gone", async ({ page }) => {
    await mockBuddy(page);
    await page.addInitScript(() => sessionStorage.setItem("buddy-rozmowa:anna", "usunieta"));
    await page.goto("/buddy-test/");
    await expect(chat(page)).toContainText("Cześć Anna!");
  });

  test("says when a conversation cannot be opened", async ({ page }) => {
    await mockBuddy(page, undefined, { conversations: [old] });
    await page.route(`${API}/api/buddy/conversations/*`, (route) => reply(route, { error: "Nie ma takiej rozmowy." }, 404));
    await page.goto("/buddy-test/");
    await page.getByRole("tab", { name: "Rozmowy (1)" }).click();
    await page.getByRole("button", { name: "Ile kosztuje wypał?" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "Nie ma takiej rozmowy." })).toBeVisible();
    await expect(chat(page)).toContainText("Cześć Anna!");
  });

  for (const [name, leave, greeting] of [
    ["a new conversation", "new", "Cześć Anna!"],
    ["an earlier conversation", "old", "15 zł za kilogram."],
    ["another person", "person", "Cześć Bartek!"],
  ] as const) {
    test(`${name} aborts and ignores an answer in flight`, async ({ page }) => {
      await mockBuddy(page, undefined, { conversations: [old] });
      const stream = await streamChat(page);
      await page.goto("/buddy-test/");
      await askBuddy(page, "Sekret Anny");
      const response = await stream.request(0);
      response.send({ type: "thinking", text: "Tajne myśli" });
      await expect(chat(page)).toContainText("Tajne myśli");
      if (leave === "new") await page.getByRole("button", { name: "Nowa rozmowa" }).click();
      if (leave === "old") {
        await page.getByRole("tab", { name: "Rozmowy (1)" }).click();
        await page.getByRole("button", { name: "Ile kosztuje wypał?" }).click();
      }
      if (leave === "person") await choosePerson(page, "Bartek, Dwa Wypały");
      await response.closed;
      await expect(chat(page)).toContainText(greeting);
      await expect(chat(page)).not.toContainText("Sekret Anny");
      await askBuddy(page, "Nowe pytanie");
      const next = await stream.request(1);
      next.send({ type: "answer", conversationId: "x", ...answer("Nowa odpowiedź") });
      await expect(chat(page)).toContainText("Nowa odpowiedź");
      await expect(page.locator("main")).not.toContainText("Tajne myśli");
    });
  }

  test("a guest sends at most twelve turns and has nothing saved", async ({ page }) => {
    const calls = await mockBuddy(page, ({ body }) => answer(`Odpowiedź na ${body.message}`));
    await page.goto("/buddy-test/");
    await choosePerson(page, "Gość, Dwa Wypały");
    await expect(page.getByText("Pytania i rozmowy gości nie są zapisywane.")).toBeVisible();
    for (const n of [1, 2, 3, 4, 5, 6, 7, 8]) {
      await askBuddy(page, `P${n}`);
      await expect(chat(page)).toContainText(`Odpowiedź na P${n}`);
    }
    expect(calls[0]).toEqual({ token: null, body: { message: "P1", history: [], studio: "dwa-wypaly" } });
    expect(calls[7].body.history?.map((t) => t.text)).toEqual([2, 3, 4, 5, 6, 7].flatMap((n) => [`P${n}`, `Odpowiedź na P${n}`]));
    await page.getByRole("button", { name: "Nowa rozmowa" }).click();
    await askBuddy(page, "Od nowa");
    await expect(chat(page)).toContainText("Odpowiedź na Od nowa");
    expect(calls[8].body.history).toEqual([]);
  });
});

test("lists all questions with their status and opens their conversation", async ({ page }) => {
  await mockBuddy(page, ({ body }) => answer(`Odpowiedź na: ${body.message}`, { forwarded: body.message.includes("raku") }));
  await page.goto("/buddy-test/");
  await expect(page.getByText("Tu pojawią się wszystkie Twoje pytania.")).toBeVisible();
  await askBuddy(page, "Ile trwa wypał?");
  await expect(page.getByRole("tab", { name: "Moje pytania (1)" })).toBeVisible();
  await page.getByRole("button", { name: "Nowa rozmowa" }).click();
  await askBuddy(page, "Czy wypalacie raku?");
  await expect(chat(page).getByText("Przekazano pracowni")).toBeVisible();

  const items = page.getByRole("tabpanel").getByRole("listitem");
  await expect(items).toHaveCount(2);
  await expect(items.nth(0)).toContainText("Czy wypalacie raku?przekazano pracowni");
  await expect(items.nth(1)).toContainText("Ile trwa wypał?odpowiedział Buddy");
  await items.nth(1).getByRole("button").click();
  await expect(chat(page)).toContainText("Odpowiedź na: Ile trwa wypał?");
  await expect(chat(page)).not.toContainText("raku");
});

test("fits the screen, with the chat first on phones", async ({ page }) => {
  await mockBuddy(page, () => answer(`Adres: https://dwawypaly.example/${"bardzo-dlugi-".repeat(12)}`, {
    forwarded: true,
    sources: [{ title: "Regulamin korzystania z pracowni otwartej i zasady wypału prac własnych", url: "https://dwawypaly.example/regulamin" }],
  }));
  await page.goto("/buddy-test/");
  await askBuddy(page, "x".repeat(200));
  await expect(chat(page).getByText("Przekazano pracowni")).toBeVisible();
  await expectNoHorizontalScroll(page);
  await page.setViewportSize({ width: 320, height: 800 });
  const [chatBox, listBox] = [await chat(page).boundingBox(), await page.getByRole("tablist").boundingBox()];
  expect(listBox!.y).toBeGreaterThan(chatBox!.y + chatBox!.height);
});

test("the real member page still answers by keyword and saves unknown questions", async ({ page }) => {
  const questions: { id: number; autor_id: string; tresc: string; status: string; odpowiedz: null }[] = [];
  await page.route(`${API}/rest/v1/pytania*`, (route) => {
    if (route.request().method() !== "POST") return reply(route, questions);
    questions.unshift({ id: questions.length + 1, odpowiedz: null, ...route.request().postDataJSON() });
    return reply(route, null, 201);
  });
  await page.goto("/czlonek/buddy/");
  await expect(chat(page)).toContainText("Cześć Anna!");
  await expect(page.getByText("asystent AI")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Nowa rozmowa" })).toHaveCount(0);

  await page.getByRole("button", { name: "Jakie są godziny otwarcia?" }).click();
  await expect(chat(page)).toContainText("Pracownia jest czynna 10-20.");
  await expect(chat(page)).toContainText("Źródło: Godziny otwarcia");
  await expect(chat(page).getByRole("link")).toHaveCount(0);

  await askBuddy(page, "Wypalacie raku?");
  await expect(chat(page).getByText("Przekazano pracowni")).toBeVisible();
  await expect(input(page)).toBeFocused();
  await expect(page.getByText("Czeka na odpowiedź pracowni.")).toBeVisible();
  expect(questions).toEqual([{ id: 1, autor_id: "anna", tresc: "Wypalacie raku?", status: "otwarte", odpowiedz: null }]);
});
