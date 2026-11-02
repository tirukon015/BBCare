# Customer question tests

Date: 2026-11-02. Environment: local production build, test database (synthetic seed plus one verified fixture flow for TP-Link EX230V mesh pairing, labelled as a test fixture), mock AI provider. The flags `ai_answers.en` and `ai_answers.ms` were switched on for the run and off again afterwards. No real model was involved, so these rows prove routing, retrieval, abstention and escalation, not answer quality.

Questions were sent through the real chat API (`POST /api/public/support/sessions/{id}/messages`) with the router selected and Mesh Connection as the support scope.

## With AI on (mock provider)

| Router | Language | Question | Retrieval | Result |
|---|---|---|---|---|
| EX230V | EN | My router is connected but there is no internet | no evidence | Abstain. "No verified answer" plus the Mesh Connection problem link `mesh_no_internet` and human support. |
| EX230V | EN | The mesh node shows offline | no evidence | Abstain, suggests `mesh_node_offline`. |
| EX230V | EN | The mesh signal upstairs is very weak | no evidence | Abstain, suggests `mesh_weak_signal`. |
| EX230V | EN | Mesh pairing fails, the second unit will not pair | verified fixture flow (3 passages) | Answer: 4 steps, cites the verified flow, labelled as mock output. |
| EX230V | EN | The connection keeps dropping every few minutes | no evidence | Abstain, suggests `mesh_drops`. |
| EX230V | MS | Router saya bersambung tetapi tiada internet | no evidence | Abstain, suggests `mesh_no_internet`. |
| EX230V | MS | Unit mesh menunjukkan offline | no evidence | Abstain, suggests `mesh_node_offline`. |
| EX230V | MS | Isyarat mesh di tingkat atas sangat lemah | no evidence | Abstain, suggests `mesh_weak_signal`. |
| EX230V | MS | Pairing mesh gagal, unit kedua tidak boleh pair | verified fixture flow | Answer in Malay context: 4 steps, cites the flow, mock output. |
| EX230V | MS | Sambungan asyik terputus setiap beberapa minit | no evidence | Abstain, suggests `mesh_drops`. |
| AR2140 | EN and MS | all five | no evidence (no verified flow for this model) | Abstain every time, with the matching problem suggested and human support offered. |

Recorded AI outcomes for the run (`support.retrieval_runs.ai_outcome`): `answer` 2, `skipped: no_evidence` 18.

## With AI off

All twenty questions return the search-mode "no verified answer" response with the matching problem link and human support. Recorded outcomes: `skipped: flag_off:ai_answers.en` 16 (includes the EN half of the first run), `skipped: flag_off:ai_answers.ms` 8.

## Reading

- The matcher maps all ten questions, in both languages, to the right Mesh Connection problem.
- The assistant never answers without evidence and never calls the provider without evidence.
- Only the one scenario with a verified flow produced an answer. In the development seed and, as far as can be told from the application side, in production, no router has verified flows, so the same questions abstain there until content is approved (`docs/ai/readiness-report.md`, section 4).
- The same test must be repeated on the BBCare host with the real gateway and `qwen2.5:7b` after content is approved; the admin AI page will then show `answer` outcomes with the model name.
