"use client";

import { useEffect, useState } from "react";
import { Download, ExternalLink, FileText, PowerOff, RotateCcw, Unplug } from "lucide-react";
import { PageHeader } from "@/components/app-shell";
import { BezpiecznyLink } from "@/components/bezpieczny-link";
import { BuddyChat } from "@/components/buddy-chat";
import { usePotwierdz } from "@/components/potwierdz";
import { PustyStan } from "@/components/pusty-stan";
import { StatusBadge } from "@/components/status-badge";
import { useToast } from "@/components/toast";
import { SkeletonTabeli } from "@/components/wczytywanie";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import type { DocStatus, StudioBuddy, StudioDoc } from "@/lib/buddy-api";
import { getStudio, importStudio, saveSettings, sendChat, setDocsStatus, setDocText } from "@/lib/buddy-client";

const tabs: { status: DocStatus; label: string; empty: string }[] = [
  { status: "draft", label: "Do sprawdzenia", empty: "Nie ma stron do sprawdzenia." },
  { status: "approved", label: "Zatwierdzone", empty: "Buddy nie ma jeszcze z czego odpowiadać. Zatwierdź pierwszą stronę." },
  { status: "hidden", label: "Ukryte", empty: "Nie ma ukrytych stron." },
];
const types: Record<StudioDoc["type"], string> = { page: "strona", blog: "blog", offer: "oferta" };

type Section = "import" | "docs" | "dialog" | "settings";

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString("pl-PL", { day: "numeric", month: "short", year: "numeric" });
}

function ErrorText({ children }: { children?: string }) {
  return children ? <p role="alert" className="text-sm font-medium text-destructive">{children}</p> : null;
}

function DocList({ docs, status, busy, onOpen, onStatus }: {
  docs: StudioDoc[];
  status: DocStatus;
  busy: boolean;
  onOpen: (doc: StudioDoc) => void;
  onStatus: (ids: string[], status: DocStatus) => Promise<void>;
}) {
  const [selected, setSelected] = useState<string[]>([]);
  const ids = docs.map((d) => d.id).filter((id) => selected.includes(id));

  async function change(next: DocStatus) {
    await onStatus(ids, next);
    setSelected([]);
  }

  return (
    <div className="space-y-3">
      <div className="flex min-h-7 flex-wrap items-center gap-x-4 gap-y-2">
        <Label>
          <Checkbox checked={ids.length === docs.length} onCheckedChange={(on) => setSelected(on ? docs.map((d) => d.id) : [])} />
          Zaznacz wszystkie
        </Label>
        {ids.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-muted-foreground">Zaznaczono: {ids.length}</span>
            {status !== "approved" && <Button size="sm" disabled={busy} onClick={() => change("approved")}>Zatwierdź</Button>}
            {status !== "hidden" && <Button size="sm" variant="outline" disabled={busy} onClick={() => change("hidden")}>Ukryj</Button>}
          </div>
        )}
      </div>
      <ul className="max-h-[36rem] divide-y overflow-y-auto rounded-lg border">
        {docs.map((d) => (
          <li key={d.id} className="flex gap-3 p-3">
            <Checkbox className="mt-0.5" aria-label={`Zaznacz: ${d.title}`} checked={selected.includes(d.id)} onCheckedChange={(on) => setSelected((s) => (on ? [...s, d.id] : s.filter((id) => id !== d.id)))} />
            <div className="min-w-0 flex-1 space-y-1">
              <button type="button" className="rounded-sm text-left font-medium wrap-anywhere outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50" onClick={() => onOpen(d)}>{d.title}</button>
              <p className="line-clamp-2 text-muted-foreground wrap-anywhere">{d.text}</p>
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <Badge variant="secondary">{types[d.type]}</Badge>
                {d.edited && <StatusBadge value="zaplanowane">zmieniona przez Ciebie</StatusBadge>}
                {d.modified && <span>{formatDate(d.modified)}</span>}
                <BezpiecznyLink href={d.url} className="inline-flex items-center gap-1 underline underline-offset-2">Źródło <ExternalLink className="size-3" /></BezpiecznyLink>
              </div>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function DocDialog({ doc, busy, error, onSave, onClose }: {
  doc: StudioDoc;
  busy: boolean;
  error?: string;
  /** null restores the imported text. */
  onSave: (text: string | null) => void;
  onClose: () => void;
}) {
  const [text, setText] = useState(doc.text);
  const { potwierdz, dialogPotwierdzenia } = usePotwierdz();
  const dirty = text !== doc.text;

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  async function close() {
    if (busy) return;
    if (dirty && !(await potwierdz({ tytul: "Odrzucić zmiany?", opis: "Zmiany w tekście nie są zapisane.", przycisk: "Odrzuć zmiany" }))) return;
    onClose();
  }
  async function restore() {
    if (await potwierdz({ tytul: "Przywrócić oryginał?", opis: "Twoja wersja tekstu zostanie usunięta.", przycisk: "Przywróć" })) onSave(null);
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open) close(); }}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="pr-8 leading-snug wrap-anywhere">{doc.title}</DialogTitle>
          <DialogDescription>
            Buddy odpowiada na podstawie tego tekstu. Zmiana nie wpływa na Twoją stronę.{" "}
            <BezpiecznyLink href={doc.url}>Otwórz źródło</BezpiecznyLink>
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-2">
          <Label htmlFor="buddy-tekst">Tekst strony</Label>
          <Textarea id="buddy-tekst" className="max-h-[45vh] min-h-48" value={text} onChange={(e) => setText(e.target.value)} />
          <ErrorText>{error}</ErrorText>
        </div>
        <DialogFooter>
          {doc.edited && <Button variant="ghost" className="sm:mr-auto" disabled={busy} onClick={restore}><RotateCcw /> Przywróć oryginał</Button>}
          <Button variant="outline" disabled={busy} onClick={close}>Anuluj</Button>
          <Button disabled={busy || !dirty || !text.trim()} onClick={() => onSave(text)}>Zapisz</Button>
        </DialogFooter>
        {/* Inside the dialog, so that closing the question does not close the editor. */}
        {dialogPotwierdzenia}
      </DialogContent>
    </Dialog>
  );
}

/** Zarządzanie Buddym przez właściciela pracowni. Token wskazuje pracownię. */
export function BuddyPanel({ token }: { token: string }) {
  const showToast = useToast();
  const [studio, setStudio] = useState<StudioBuddy | null>(null);
  const [loadError, setLoadError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState<Section | null>(null);
  const [error, setError] = useState<{ section: Section; message: string } | null>(null);
  const [previewKey, setPreviewKey] = useState(0);
  const [openId, setOpenId] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    getStudio(token).then(
      (s) => { if (current) setStudio(s); },
      (e: Error) => { if (current) setLoadError(e.message); },
    );
    return () => { current = false; };
  }, [token, attempt]);

  /** Every write returns the whole new state, so only one runs at a time. */
  async function run(section: Section, write: () => Promise<StudioBuddy>, done: string) {
    if (busy) return false;
    setBusy(section);
    setError(null);
    try {
      setStudio(await write());
      showToast(done);
      return true;
    } catch (e) {
      setError({ section, message: e instanceof Error ? e.message : "Coś poszło nie tak." });
      return false;
    } finally {
      setBusy(null);
    }
  }

  const header = <PageHeader title="Buddy" description="Buddy odpowiada członkom i gościom tylko na podstawie zatwierdzonych stron." />;

  if (!studio) {
    return (
      <>
        {header}
        <Card>
          {loadError ? (
            <PustyStan
              ikona={Unplug}
              tytul="Nie udało się wczytać ustawień Buddy'ego"
              opis={loadError}
              akcja={<Button size="sm" variant="outline" onClick={() => { setLoadError(""); setAttempt((n) => n + 1); }}>Spróbuj ponownie</Button>}
            />
          ) : <div className="px-5"><SkeletonTabeli /></div>}
        </Card>
      </>
    );
  }

  const errorIn = (section: Section) => (error?.section === section ? error.message : undefined);
  const openDoc = studio.docs.find((d) => d.id === openId);
  const toolStates = Object.fromEntries(studio.tools.map((t) => [t.name, t.enabled]));

  async function saveText(id: string, text: string | null) {
    if (await run("dialog", () => setDocText(token, id, text), text === null ? "Przywrócono oryginał" : "Zapisano")) setOpenId(null);
  }

  return (
    <>
      {header}
      <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>Strona pracowni</CardTitle>
            <CardDescription>Import wczytuje pobraną kopię strony. Nowe i zmienione strony trafiają do sprawdzenia, a Buddy używa ich dopiero po zatwierdzeniu.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap items-end justify-between gap-4">
            <dl className="grid gap-x-8 gap-y-3 sm:grid-cols-3">
              <div className="min-w-0"><dt className="text-xs text-muted-foreground">Adres</dt><dd className="wrap-anywhere"><BezpiecznyLink href={studio.studio.website} className="underline underline-offset-2">{studio.studio.website}</BezpiecznyLink></dd></div>
              <div><dt className="text-xs text-muted-foreground">Kopia pobrana</dt><dd>{studio.fetchedAt ? formatDate(studio.fetchedAt) : "jeszcze nie"}</dd></div>
              <div><dt className="text-xs text-muted-foreground">Ostatni import</dt><dd>{studio.importedAt ? formatDate(studio.importedAt) : "jeszcze nie"}</dd></div>
            </dl>
            <Button disabled={busy !== null} onClick={() => run("import", () => importStudio(token), "Zaimportowano strony")}><Download /> {busy === "import" ? "Importuję…" : "Importuj"}</Button>
            <ErrorText>{errorIn("import")}</ErrorText>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Strony</CardTitle>
            <CardDescription>Buddy korzysta wyłącznie z zatwierdzonych. Kliknij tytuł, aby przeczytać lub poprawić tekst.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <ErrorText>{errorIn("docs")}</ErrorText>
            {studio.docs.length === 0 ? <PustyStan ikona={FileText} tytul="Brak stron" opis="Zaimportuj stronę pracowni, aby Buddy miał z czego odpowiadać." /> : (
              <Tabs defaultValue="draft">
                <TabsList className="mb-2 max-w-full flex-wrap justify-start rounded-2xl group-data-horizontal/tabs:h-auto">
                  {tabs.map((t) => <TabsTrigger key={t.status} value={t.status} className="h-6.5 flex-none px-2.5">{t.label} ({studio.docs.filter((d) => d.status === t.status).length})</TabsTrigger>)}
                </TabsList>
                {tabs.map((t) => {
                  const docs = studio.docs.filter((d) => d.status === t.status);
                  return (
                    <TabsContent key={t.status} value={t.status}>
                      {docs.length === 0 ? <p className="py-6 text-muted-foreground">{t.empty}</p> : (
                        <DocList
                          docs={docs}
                          status={t.status}
                          busy={busy !== null}
                          onOpen={(d) => { setError(null); setOpenId(d.id); }}
                          onStatus={async (ids, status) => { await run("docs", () => setDocsStatus(token, ids, status), status === "approved" ? "Zatwierdzono" : "Ukryto"); }}
                        />
                      )}
                    </TabsContent>
                  );
                })}
              </Tabs>
            )}
          </CardContent>
        </Card>

        <div className="grid items-start gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Ustawienia</CardTitle>
              <CardDescription>Wyłączone narzędzie znika z odpowiedzi Buddy&apos;ego.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <ErrorText>{errorIn("settings")}</ErrorText>
              <div className="flex items-start justify-between gap-4 border-b pb-4">
                <div>
                  <Label htmlFor="buddy-wlaczony">Buddy włączony</Label>
                  <p className="mt-1 text-muted-foreground">Wyłączony Buddy nie odpowiada nikomu.</p>
                </div>
                <Switch id="buddy-wlaczony" readOnly={busy !== null} checked={studio.enabled} onCheckedChange={(enabled) => run("settings", () => saveSettings(token, { enabled, tools: toolStates }), "Zapisano")} />
              </div>
              {studio.tools.map((t) => (
                <div key={t.name} className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Label htmlFor={`narzedzie-${t.name}`}>{t.label}</Label>
                      {t.membersOnly && <Badge variant="secondary">tylko dla członków</Badge>}
                    </div>
                    <p id={`narzedzie-${t.name}-opis`} className="mt-1 text-muted-foreground">{t.description}</p>
                  </div>
                  <Switch
                    id={`narzedzie-${t.name}`}
                    aria-describedby={`narzedzie-${t.name}-opis`}
                    readOnly={busy !== null}
                    checked={t.enabled}
                    onCheckedChange={(on) => run("settings", () => saveSettings(token, { enabled: studio.enabled, tools: { ...toolStates, [t.name]: on } }), "Zapisano")}
                  />
                </div>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Pytania bez odpowiedzi ({studio.questions.length})</CardTitle>
              <CardDescription>Członkowie zapytali, a Buddy nie znalazł odpowiedzi w zatwierdzonych stronach.</CardDescription>
            </CardHeader>
            <CardContent className="max-h-96 space-y-3 overflow-y-auto">
              {studio.questions.length === 0 && <p className="text-muted-foreground">Brak pytań.</p>}
              {studio.questions.map((q) => (
                <div key={q.id} className="border-b pb-3 last:border-b-0">
                  <p className="font-medium wrap-anywhere">„{q.text}”</p>
                  <p className="text-xs text-muted-foreground">{q.author} · {formatDate(q.createdAt)}</p>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>

        <section aria-labelledby="buddy-podglad">
          <h2 id="buddy-podglad" className="font-medium">Podgląd rozmowy</h2>
          <p className="mt-1 mb-3 text-sm text-muted-foreground">Pytasz jako gość, więc Buddy nie zna danych członków i nie zapisuje pytań.</p>
          {studio.enabled ? (
            <BuddyChat
              key={previewKey}
              ai
              name={null}
              className="h-[32rem]"
              autoFocus={previewKey > 0}
              onNew={() => setPreviewKey((n) => n + 1)}
              ask={(message, { history, ...options }) => sendChat(null, { message, history, studio: studio.studio.id }, options)}
            />
          ) : (
            <Card><PustyStan ikona={PowerOff} tytul="Buddy jest wyłączony" opis="Włącz go w ustawieniach, aby wypróbować rozmowę." /></Card>
          )}
        </section>
      </div>

      {openDoc && <DocDialog key={openDoc.id} doc={openDoc} busy={busy !== null} error={errorIn("dialog")} onSave={(text) => saveText(openDoc.id, text)} onClose={() => setOpenId(null)} />}
    </>
  );
}
