import { expect, type Page } from "@playwright/test";
import type { DocsStatusRequest, DocTextRequest, SettingsRequest, StudioBuddy, StudioDoc } from "../../src/lib/buddy-api";
import { answer, API, askBuddy, chat, expectNoHorizontalScroll, mockBuddy, reply, test, tokenOf } from "./mocks";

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
  await page.route(new RegExp(`${API}/api/studio`), (route) => {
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

async function openAsOwner(page: Page) {
  await page.addInitScript(() => localStorage.setItem("buddy-demo-osoba", "Właściciel, Dwa Wypały"));
  await page.goto("/buddy-test/pracownia/");
}

test.describe("studio", () => {
  const tab = (page: Page, name: string) => page.getByRole("tab", { name });
  async function openImported(page: Page) {
    const writes = await mockStudio(page);
    await openAsOwner(page);
    await page.getByRole("button", { name: "Importuj" }).click();
    await expect(tab(page, "Do sprawdzenia (3)")).toBeVisible();
    writes.length = 0;
    return writes;
  }

  test("imports the website and shows where the texts come from", async ({ page }) => {
    const writes = await mockStudio(page);
    await openAsOwner(page);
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
    await page.getByRole("button", { name: "Nowa rozmowa" }).click();
    await expect(chat(page)).not.toContainText("Odpowiedź dla gościa");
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
