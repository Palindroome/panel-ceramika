# buddy-mcp

Local backend for Buddy: an MCP server with read-only tools, the loop that lets a language model use them, and the API behind the studio's "Buddy" page. It runs on made-up members and never contacts the live database.

```
/buddy-test ──> /api/buddy/chat ──> language model (any OpenAI-compatible endpoint)
                      │ MCP
Hugo, others ──> /mcp/<studio> ──> tools ──> approved pages + made-up panel data
/buddy-test/pracownia ──> /api/studio (import, approve, settings)
```

## Run

Needs Node 22.18 or newer.

```bash
cd buddy-mcp && npm ci
npm run fetch-site -- dwa-wypaly   # once; saves the public site to data/ (git-ignored)
npm start                          # http://127.0.0.1:8787
cd .. && npm run dev:buddy         # http://localhost:3000/buddy-test/
```

Import and approve pages on `/buddy-test/pracownia/` first: Buddy only uses approved ones. "Pracownia Przykładowa" has a small made-up site, so it works without downloading anything.

## Language model

| Variable | Default |
|---|---|
| `LLM_BASE_URL` | `http://127.0.0.1:8000/v1` |
| `LLM_MODEL` | `buddy-llm` |
| `LLM_API_KEY` | none |
| `LLM_EXTRA_BODY` | `{"chat_template_kwargs":{"enable_thinking":true}}` (vLLM; use `{}` for hosted APIs) |

The model has to support tool calling.

## Rules the code keeps

- Tools only read. For changes, `get_instructions` returns the steps the member takes in the panel. The backend only saves a member's conversations, which stay private to them, and passes unanswered questions to the studio.
- Who is asking comes from the token, never from the model or the request body. Guests don't see member tools at all.
- Amounts come from `src/lib/rachunek.ts`, the same code as the bill page.
- Website text belongs to the studio. Keep it in `data/` and get the studio's consent before using it publicly.
- The demo tokens are not secret. The server listens on 127.0.0.1 only; add real sign-in before exposing it.

To connect the real panel, replace `readPanel` in `src/panel.ts`, the token check in `src/app.ts` and the JSON files in `src/store.ts`.

## Demo panel

`/rest/v1/<table>` answers the panel's own database queries with the same made-up data Buddy uses, so its answers can be compared with the real screens. It is read-only, supports only the query forms the panel needs, and shows members their own rows and owners their whole studio.

## Checks

```bash
npm run typecheck
npm test
npm run eval -- --show   # 27 Polish questions to the configured model, on made-up data
```
