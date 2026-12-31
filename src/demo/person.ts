import { useSyncExternalStore } from "react";
import { DEMO_OWNERS, DEMO_VIEWERS } from "@/lib/buddy-api";

/** Who the tester is on every demo screen. */
export type Person = { role: "member" | "guest" | "owner"; token: string | null; id: string | null; label: string; studio: string | null };

export const PEOPLE: Person[] = [
  ...DEMO_VIEWERS.map((v): Person => ({ ...v, role: v.token ? "member" : "guest" })),
  ...DEMO_OWNERS.map((o): Person => ({ ...o, role: "owner", label: `Właściciel, ${o.label}`, studio: null })),
];

const KEY = "buddy-demo-osoba";

export function currentPerson(): Person {
  const label = localStorage.getItem(KEY);
  return PEOPLE.find((p) => p.label === label) ?? PEOPLE[0];
}

function fits({ role }: Person, path: string) {
  const ownerPage = path.startsWith("/pracownia/") || path.startsWith("/buddy-test/pracownia/");
  if (role === "owner") return ownerPage;
  return path === "/buddy-test/" || (role === "member" && path.startsWith("/czlonek/"));
}

/** Loads the page anew, so nothing of the previous person (answers in flight, loaded records) is left behind. */
export function switchPerson(person: Person) {
  localStorage.setItem(KEY, person.label);
  if (fits(person, location.pathname)) location.reload();
  else location.assign(person.role === "owner" ? "/buddy-test/pracownia/" : "/buddy-test/");
}

function onOtherTab(callback: () => void) {
  // The choice is shared by all tabs; a tab still showing the previous person would mix their data.
  const reload = (e: StorageEvent) => { if (e.key === KEY) location.reload(); };
  window.addEventListener("storage", reload);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener("storage", reload);
    window.removeEventListener("storage", callback);
  };
}

/** null only while the static HTML is being hydrated. */
export function usePerson(): Person | null {
  return useSyncExternalStore(onOtherTab, currentPerson, () => null);
}
