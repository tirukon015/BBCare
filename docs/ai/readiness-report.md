# BBCare AI readiness report

Date: 2026-11-02. Scope: why the customer chat does not generate answers, what was verified, and what remains before customer-facing AI can be switched on. Written from the application code and the development database. The production server was not reachable from the session that wrote this, so every server-side statement below is marked as such.

## 1. The request path

```
Customer chat (SupportChat) -> POST /api/public/support/sessions/{id}/messages
  -> handleCustomerMessage (apps/web/src/modules/support/service.ts)
     -> retrieval: searchKnowledge (published chunks, lexical) + routerEvidence (verified flows)
     -> aiState(locale): ai.flags ai_answers.{locale} AND a configured provider
     -> generateGroundedAnswer (packages/ai): buildMessages -> provider.generate -> validateAnswer
        -> FlaskAiProvider: POST {BBCARE_FLASK_AI_URL}/api/chat, Bearer token, format json
           -> Flask gateway (infra/flask-ai-service/app.py): auth, concurrency, model allow-list
              -> Ollama /api/chat (127.0.0.1:11434), model qwen2.5:7b
     -> answer stored with citations, or "articles" / "no_answer" fallback
```

## 2. Findings, in order of the questions asked

1. **Why customer-facing AI is disabled.** Two independent gates are off by design. `ai.flags` rows `ai_answers.en` and `ai_answers.ms` are false (owner rule: no activation before router evaluation and approval). The default `BBCARE_AI_PROVIDER` is `mock`, which production refuses. With either gate off the chat runs in search mode and shows "The AI model is not switched on yet".
2. **Production AI configuration.** Not verifiable from here. For the live path the host needs `BBCARE_AI_PROVIDER=flask`, `BBCARE_FLASK_AI_URL` (private address of the gateway; `http://127.0.0.1:5001` on the host, `http://host.docker.internal:5001` from the compose stack), `BBCARE_FLASK_AI_TOKEN` (same value as the gateway's `AI_GATEWAY_BEARER_TOKEN`), `BBCARE_FLASK_AI_MODEL=qwen2.5:7b`. The admin AI page now shows what the gateway reports (Ollama status, installed models) so this can be confirmed without shell access.
3. **Gateway to Ollama.** The gateway code is correct for the contract: it authenticates with constant-time comparison, forwards `messages`, `format: "json"`, `temperature` and `num_predict`, and maps Ollama failures to 502/504 instead of fake answers. Verified locally by running the real gateway code against a stand-in Ollama (see section 3). Whether the production gateway can reach the production Ollama was not verified.
4. **Qwen 2.5 7B loaded and generating.** Not verified. No model can be downloaded or run from this environment. The one command that proves it is `pnpm --filter @bbcare/ai gateway-check` run on the BBCare host with the gateway variables set; it reports the model name and latency of a real generation.
5. **Retrieval returning relevant approved documents.** In the development database retrieval has nothing to return: 0 published knowledge chunks, 0 verified flows, 0 embeddings. Every question therefore abstains before the model is called (`MIN_EVIDENCE = 1`). This is the most likely reason production "cannot generate answers" even once the flags and provider are set, unless the production database holds approved content that the development seed does not.
6. **Chat API processing of generated answers.** Correct and now more tolerant: `validateAnswer` accepts JSON wrapped in a Markdown code fence, `"true"` as a string and a single string where a list is expected, which small local models produce. Citations must still match evidence refs and sentences with invented URLs, versions, prices or stock claims are removed.
7. **Errors hidden behind the fallback.** They were. A gateway failure returned `{ kind: "unavailable" }` with the reason discarded, the customer saw "here are matching guides", and nothing was recorded. Now each retrieval run records `ai_outcome` and `ai_reason` (migration 0009), the server logs an error with the reason, and the admin AI page lists outcomes for the last 7 days ("skipped: flag_off", "skipped: no_evidence", "unavailable: AI service returned HTTP 502", and so on).

## 3. What was verified locally

- The real gateway (`infra/flask-ai-service/app.py`) was started in this container against a stand-in Ollama that returns a fixed synthetic JSON answer. `pnpm --filter @bbcare/ai gateway-check` passed 10 of 10 checks: private URL and token enforced, health reachable, unauthenticated request rejected with 401, chat response shape recognised, grounded JSON validated, evidence cited, no URLs, abstention without evidence and without a gateway call.
- The request the gateway forwarded to the stand-in matched the Ollama chat API: `model qwen2.5:7b`, `format json`, `options {temperature 0.1, num_predict 800}`, a system message and a user message carrying the SUPPORT CONTEXT and EVIDENCE blocks.
- The mock provider end-to-end path (chat UI, API, validation, citations) is covered by the existing tests.

**This does not prove that Qwen generates good answers.** The stand-in returns canned text. Model quality is checked only by the evaluation set and the gateway check on the real server.

## 4. Knowledge coverage (development seed; production unknown)

| Item | State |
|---|---|
| Approved manuals per router | None approved. Six manufacturer sources are registered (TP-Link Archer AX20 guide chapter and release notes, TP-Link EasyMesh FAQs 3925 and 4368, Maxis EasyMesh pages for Kaon AR2140 and Huawei LG-8245-X6), all `pending`, `unverified`, with no document held in BBCare and no extracted text. EX510, EX230V, EX820V and EB431V have no source of their own. |
| Mesh categories with verified instructions | None. Twelve flows exist as drafts: mesh_pairing for AX20, EX2, EX5, EX8, HUA, KAO; mesh_wired_backhaul for AX20 and EX2; mesh_unstable for HUA; recovery_failed for KAO; two AP flows for AX20. EB431V has no flow. No flow covers mesh_no_internet, mesh_node_offline, mesh_weak_signal, mesh_drops, mesh_setup, mesh_restart_retry or mesh_roaming. AX20 mesh_pairing and EX2 wired backhaul are marked `conflicting`. |
| English and Malay | English steps exist for all 47 draft steps. All 47 Malay steps are the `[PERLU TERJEMAHAN]` placeholder; the publish guard blocks publishing until they are translated. |
| Chunked and indexed | 0 published articles, 0 chunks. Chunking happens on publish. |
| Embeddings | 0. `ai_embeddings` is off and search is lexical (Postgres full text). Embeddings need the flag, a real provider with `/api/embed`, and the worker job. |
| Retrieval evidence | None returnable. Lexical search and verified-flow retrieval both return empty. |
| Customer history for training | 0 historical imports staged, 0 training examples. The import tool scrubs personal data and promotes to an unverified source only; nothing is approved. |
| Model training | None has occurred. `ai.models` holds one candidate row for the mock. Fine-tuning is a separate future task. |

## 5. The five test questions

Run against the local build with the test database (one synthetic verified fixture flow for EX230V mesh pairing, mock provider, flags on for the run only). The result table is in `docs/ai/question-tests.md`. Summary: with evidence the pipeline answers with citations; without evidence it abstains and offers the verified-guide link or human support. No real model was involved.

## 6. Remaining work before activation

1. Server: set the four `BBCARE_FLASK_AI_*` variables, restart, run `gateway-check`, read the admin AI page (gateway and Ollama status, installed models).
2. Content: hold and approve at least the six registered sources (upload the documents), translate the 47 Malay placeholders, verify and publish the mesh flows, add flows for the four most asked problems (no internet, node offline, weak signal, drops) and for EB431V.
3. Evaluation: run the evaluation set against the real gateway and record the run in `ai.eval_runs`; register `qwen2.5:7b` as a chat model and move it to active after approval.
4. Owner approval: turn on `ai_answers.en` and `ai_answers.ms` from the admin AI page (typed confirmation, audited).
