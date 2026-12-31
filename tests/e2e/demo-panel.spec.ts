import { expect } from "@playwright/test";
import { API, chat, choosePerson, mockBuddy, test } from "./mocks";

test("Moje prace shows the works of the chosen person", async ({ page }) => {
  const other: string[] = [];
  page.on("request", (r) => { if (r.url().startsWith(API) && !r.url().includes("/rest/v1/")) other.push(r.url()); });
  await page.goto("/czlonek/");
  await expect(page.getByText("Kubek w paski").first()).toBeVisible();
  await expect(page.getByText("Dane panelu są zmyślone i tylko do odczytu.")).toBeVisible();
  await choosePerson(page, "Bartek, Dwa Wypały");
  await expect(page.getByText("Talerz obiadowy").first()).toBeVisible();
  await expect(page.getByText("Kubek w paski")).toHaveCount(0);
  await expect(page).toHaveURL(/\/czlonek\/$/);
  await page.reload();
  await expect(page.getByText("Talerz obiadowy").first()).toBeVisible();
  expect(other, "signing in needs no network").toEqual([]);
});

test("the choice is shared with other tabs", async ({ page, context }) => {
  await page.goto("/czlonek/");
  await expect(page.getByText("Kubek w paski").first()).toBeVisible();
  const second = await context.newPage();
  await second.goto("/cennik/");
  await choosePerson(second, "Gość, Dwa Wypały");
  await expect(page.getByRole("combobox", { name: "Jesteś jako" })).toContainText("Gość, Dwa Wypały");
  await expect(page.getByText("Kubek w paski")).toHaveCount(0);
});

test("an owner gets the studio pages and a Buddy item there", async ({ page }) => {
  await page.route(`${API}/api/studio`, (route) => route.abort());
  await mockBuddy(page);
  await page.goto("/buddy-test/");
  await expect(chat(page)).toBeVisible();
  await choosePerson(page, "Właściciel, Dwa Wypały");
  await expect(page).toHaveURL(/\/buddy-test\/pracownia\/$/);
  await expect(page.getByText("Właściciel testowy")).toBeVisible();
  await page.getByRole("link", { name: "Abonenci" }).click();
  await expect(page.getByRole("main").getByText("Bartek Testowy").first()).toBeVisible();
  await page.getByRole("link", { name: "Buddy" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Buddy" })).toBeVisible();
  await choosePerson(page, "Anna, Dwa Wypały");
  await expect(page).toHaveURL(/\/buddy-test\/$/);
  await expect(chat(page)).toContainText("Cześć Anna!");
});

test("signing out leaves a guest with Buddy", async ({ page }) => {
  await mockBuddy(page);
  await page.goto("/czlonek/");
  await page.getByRole("button", { name: "Wyloguj" }).click();
  await expect(page).toHaveURL(/\/buddy-test\/$/);
  await expect(page.getByRole("combobox", { name: "Jesteś jako" })).toContainText("Gość, Dwa Wypały");
  await expect(chat(page)).toContainText("Cześć! Jestem buddy");
  await expect(page.getByRole("navigation").getByRole("link")).toHaveCount(1);
});
