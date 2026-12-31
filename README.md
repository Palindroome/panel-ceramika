# Panel Ceramika — prototyp

Prototyp aplikacji dla pracowni ceramicznych i ich członków, zbudowany na podstawie
`../PANEL-CERAMIKA-SPEC.md`. Next.js (App Router) + Tailwind 4 + shadcn/ui.

Bez logowania: na ekranie głównym wybiera się typ konta. Dane są testowe (`src/lib/data.ts`),
zmiany w interfejsie (statusy wypałów, zadania, lajki) żyją tylko w pamięci strony.

## Uruchomienie

```bash
npm install
npm run dev
```

Aplikacja: http://localhost:3000

### Testowe ekrany Buddy'ego

```bash
npm run dev:buddy     # /buddy-test (członek) i /buddy-test/pracownia (właściciel)
npm run build:buddy   # to samo jako eksport do out-buddy/
npm run test:e2e      # testy Playwright, z udawanym serwerem Buddy'ego
```

Osobę wybiera się w pasku na górze i zostaje ona ta sama na wszystkich ekranach. Zwykłe strony panelu
(`/czlonek`, `/pracownia`) też działają, na zmyślonych danych tylko do odczytu, więc można na nich sprawdzić
odpowiedzi Buddy'ego. Wszystko podaje lokalny serwer z `buddy-mcp/` (domyślnie `http://127.0.0.1:8787`, zmienna
`NEXT_PUBLIC_BUDDY_URL`), a prawdziwa baza nie jest używana. Kod tego trybu jest w `src/demo/` i w plikach
`*.demo.tsx`; zwykły `npm run build` go nie zawiera.

## Ekrany

- `/` — wybór typu konta
- `/pracownia` — pulpit, wypały, abonenci, magazyn, biblioteka szkliw, treści pracowni
- `/czlonek` — moje prace, kursy, warsztaty, wiki, buddy, galeria i outlet
