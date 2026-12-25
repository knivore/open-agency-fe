# Isolated social personalities for the Open Agency Observatory

**Status** · Proposed implementation plan across `Open-Agency` (Python) and `Open-Agency-FE` (Next.js and Phaser). No runtime changes are part of this document.

**Decision** · Keep the existing professional agent intact. Give its character a separate, optional social actor. Only the signed-in user interface joins the two experiences. The social actor can decide to read, sit, invite a colleague or chat. It has no way to execute work, edit an agent, change its model or teach it anything.

**First release** · Two enabled catalog agents in one account, one published floor, a sofa and a table. One agent can remember a social preference, invite the other to sit and resume social life after an interruption. Start real work mid-conversation. The work request must start independently, with exactly the same professional model inputs and permissions as in a control run with Social off.

**Where to start** · Record the existing work behaviour with fake model clients. Then build a social profile and private chat using a separate service. Prove isolation before adding movement or peer conversations. Section 7 breaks this into reviewable changes.

[Isolation rules](#1-isolation-rules) · [Architecture](#2-architecture) · [Storage](#3-social-data-and-lifecycle) · [Contracts](#4-api-and-model-contracts) · [Autonomy](#5-idle-behaviour-and-interruption) · [Frontend](#6-frontend-implementation) · [Delivery](#7-delivery-sequence) · [Tests](#8-release-tests) · [Operations](#9-rollout-and-recovery)

## 1. Isolation rules

### What crosses the boundary

| Sender → receiver                | Allow                                                                                                | Exclude                                                                                                                                    |
| -------------------------------- | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Work → trusted server bridge     | Authenticated account, authorised catalog ID, immutable lifecycle reference, short-lived eligibility | Instructions, role text, backstory, model configuration, workflow data, execution payloads, approval reasons, memory and tools             |
| Bridge → social controller       | Opaque owner and actor references, permission, expiry, eligibility to act, bounded world options     | Work IDs, names, work credentials, prompts, messages, task summaries and reasons for being unavailable                                     |
| Social controller → social model | Independent social alias, traits, permitted social history, social-only memories and current choices | Eligibility history, user account details, private chat in a peer prompt, raw world documents or work context                              |
| Social → UI                      | Validated social state, actions and authorised social records                                        | Commands, executable markup, approval controls, workflow links and automatic navigation                                                    |
| Social → professional systems    | **Nothing**                                                                                          | Including summaries, embeddings, model feedback, personality scores, proposed tasks, steering, analytics used for learning, and tool calls |

The eligibility signal is a scheduling input. A pause may reveal that the character is unavailable. The model gets no explanation, no work summary and no event about the interruption. If even that timing signal is unacceptable, disable social inference for that character. No automatic “Send to Work”, prefilled work draft, shared clipboard feature or shared conversation ID. The user can independently start a fresh work request.

### What must remain true

1. **Professional behaviour is invariant.** Holding work inputs, clock, IDs and model fixtures fixed, changing social personality, memory, model output or availability cannot change professional prompts, history, retrieval, tool definitions, approvals, routing, stored results or future learning.
2. **Professional execution has no social dependency.** A work request never calls, locks, awaits or cancels through Social. Work can start with the office closed, a blocked path, an occupied seat, a stalled model or the entire social service missing.
3. **The social runtime has no professional capabilities.** Enforce this through separate processes, credentials, storage and network permissions. A prompt telling the model to behave is insufficient.
4. **The social experience is optional.** Default off globally and per actor. Existing local idle animations continue when disabled. Opening a dashboard, viewing a replay or adding an agent never opts anyone in.

**Scope of the guarantee.** These rules cover application-managed data and execution paths. They cannot prevent a human manually repeating text, a privileged host administrator reading both systems or a work agent explicitly given unrestricted access to the user's logged-in screen. For strict deployments, isolate browser profiles and file mounts, exclude the Social surface from screen capture, browser tools and session replay, and deny work tools access to social endpoints and credentials. If those controls cannot be enforced, disable Social there. Resource isolation is a separate release gate in section 9.

## 2. Architecture

### Why these boundaries fit the current code

| Existing code                                                                                                                                                   | Consequence for implementation                                                                                                                                                                                             |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Open-Agency/app/domain/agents.py`, `app/db/repositories/domain_sql.py`                                                                                         | Agent metadata, memory, graph settings and instructions travel with professional definitions. Never add social fields there, including under metadata. Preserve reviewed updates, imports, exports and workflow snapshots. |
| `Open-Agency/docs/memory.md`, `app/runtime/native/memory.py`, `app/services/memory.py`                                                                          | Work retrieval can span agents. An agent ID or an extra memory category in `memory_records` cannot isolate social data.                                                                                                    |
| `Open-Agency/app/services/` including `conversations/core.py`, `conversation_daily_summary.py`, `conversation_daily_learning.py` and `execution_run_summary.py` | Reusing work conversations or executions would expose records to downstream processing. Never create professional conversations, Persona invocations, runs or graph events for social activity.                            |
| [Live roster](../live/activity.ts), [placement](../live/placement.ts)                                                                                           | The UI combines catalog agents, the main profile, workflow-only definitions and event-derived people. A sprite ID, display name or bare agent ID cannot establish eligibility.                                             |
| [Office](../live/OfficeFloor.tsx), [simulation](../live/simulation.ts), [travel](../live/floorTravel.ts), [guardrails](../docs/guardrails.md)                   | Real work already takes priority over local breaks. Keep deterministic routing, collision checks and reservations. Phaser renders decisions and has no privileged API access.                                              |

### Target deployment

```text
 Open-Agency work API and database                    Professional LLM
            │                                              ▲
            ├──────── existing work execution ──────────────┘
            │ read-only eligibility
            ▼
 Open-Agency-FE trusted server bridge ─── scoped grant ───► Social API
            │                                                  │
            │ separate UI routes                               ├── Social database
            ▼                                                  └── Social worker → Social LLM
 Work inspector  |  Social inspector  |  Validated visual intentions
                                             │
                                     Floor planner → Phaser
```

**Open-Agency** · Add an independently deployed Python package `observatory_social/` in the backend repository. Give it its own FastAPI entry point, restricted settings, database session factory, migration history, worker and model adapter. Package only those dependencies into the service image. Keep it outside the work application's `ApiContext`, route auto-registration, workflow scheduler, tool registry and optional module execution environment. The work server must boot without installing the social package.

- `observatory_social/api/` authenticates grants, validates requests, enforces ownership and returns typed responses.
- `observatory_social/domain/` contains profiles, scopes, actions, memory rules and the state machine. Use closed schemas with bounded values and reject unknown fields.
- `observatory_social/storage/` owns repositories, job claims, revision checks and migrations. No cross-database joins, views, shared search indexes, shared cache or cross-domain foreign keys.
- `observatory_social/runtime/` contains the prompt builder, scheduler, conversation limits and reducer. Pass only the narrow social repositories, clock and inference client it needs.
- `observatory_social/inference/` uses an independently configured, stateless model endpoint. No work provider credentials, fallback chain, persistent threads, response cache, prompt logging, fine-tuning pipeline or tool definitions. Block provider-initiated tool calls even when the provider returns one unexpectedly.
- Use a dedicated database and non-owner service role. Revoke cross-access and keep migration credentials out of runtime containers. Give the worker network access only to its social database and approved inference endpoint. Deny access to work APIs, storage, filesystem, host integrations and secrets. Use separate backup targets and restricted telemetry.

**Open-Agency-FE** · Add a small server-only bridge and dedicated feature UI. The existing Work paths continue to use their own clients. The bridge can read a fixed eligibility projection and forward a validated social request to a fixed service origin. Never let a social response, browser-supplied path, model string or social message select a work endpoint or become part of a work request.

### Work-side eligibility and identity

1. In `Open-Agency/app/api/routes/observatory.py` add a read-only `GET /observatory/eligibility`, registered in `app/api/routes/__init__.py`. Use `app/api/identity.py` and existing access checks. Require a dedicated server-bridge credential on top of the active user identity, since the general Next.js proxy already asserts identity. Reject requests through that proxy. No caller-supplied user, agent, run, filter or social payload. Check per-resource access, including execution and workflow ownership as in `app/api/routes/executions.py`. Never expose another account's activity.
2. Read a narrow projection of enabled catalog identities and their lifecycle references. Use an immutable per-creation value. Verify that the catalog's creation timestamp plus ID survives edits and changes on every recreation in supported stores. Where uniqueness cannot be guaranteed, use a generated immutable instance ID in a dedicated identity mapping with creation/deletion lifecycle tests before enabling it. Never key social history on reusable catalog IDs alone.
3. Derive eligibility conservatively from authorised nonterminal work, assignments, pending approvals, both parties in handoffs and foreground turns. A missing attribution, stale snapshot or incomplete adapter means **unknown**, which blocks scheduling. Start with ordinary catalog agents for which coverage is proven. Exclude main-agent and voice identities until a reliable cross-worker signal exists. `app/services/conversation_turn_control.py` tracks process-local tasks, so one worker's idle state is insufficient. A frontend “Idle” badge does not grant permission.
4. Preserve provenance in [activity.ts](../live/activity.ts) before merging people by ID. Reject workflow-only, unverified, disabled, deleted, demo and ambiguous identities, including a workflow-local ID that collides with a catalog ID. Work inspection still functions. Never automatically promote an embedded agent.
5. The bridge maps the authorised account and instance to opaque, stable social references scoped to deployment, account and published office. Keep the catalog-to-actor association at the bridge. Display the existing portrait and name in the UI only. Use an independently chosen alias inside social prompts. A renamed agent retains its history. A recreated one starts clean.

**First-release scope** · Each account has a private social world shared across its own tabs and devices. Even if two users see the same catalog agent, neither person can see or influence the other's social memory. Multi-user social rooms would require a separate membership, visibility and deletion design.

## 3. Social data and lifecycle

All records below live only in the social database. Include the owner and office in every primary or unique lookup, child reference, queue claim and cursor. Apply database row policies as a second check, including tests under the actual service role. Never accept an owner from a client body.

| Proposed records                      | Essential fields and constraints                                                                                                                                                                                   |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `actors`, `profiles`                  | Actor reference, enabled, mode, alias, bounded traits, hobbies, memory setting, version, reset generation. Personality defaults come from social presets or explicit user edits. Never derive them from work text. |
| `actor_state`                         | Current activity, small numeric needs, cooldowns, next eligible time, revision. Simulated energy affects only idle choices.                                                                                        |
| `threads`, `participants`, `messages` | Distinguish private user chat from peer sessions. Store ordered messages, participant set, sender, expiry and idempotency key. One private thread cannot silently become a peer thread.                            |
| `memories`, `relationships`           | Actor, audience, allowed preference or observed interaction, source, expiry and peer reference where applicable. Unique directed relationship per pair. Keep private and peer recall separate.                     |
| `leases`, `jobs`, `reservations`      | Owner, actor, session epoch, expiry, claim version, expected revisions, option ID, bounded attempt count and budget debit. Unique active seat and actor claims.                                                    |
| `activity`, `budget_usage`            | Per-office sequence, decision type, outcome code, model alias, latency, usage and expiry. No raw prompts, hidden reasoning, provider payloads or transcript text in diagnostic records.                            |

**Memory policy**

- Start with memory off. With memory enabled, support user-confirmed private preferences and structured social observations such as “played together twice”. Use a small bounded lookup by actor, audience and recency. No generic vector search or free-form automatic learning in v1.
- Keep the first editor small. Provide a social alias, optional short description, validated interests, bounded curiosity, sociability and playfulness, activity mode and separate history and memory switches. Social settings can change how often Alex wants to read or invite Rin. None can change professional task assignment, priority, delegation, permission checks, learning or deadlines.
- For private chat, allow only that actor's profile, authorised private history and applicable social memories. For autonomous actions and peer conversations, use only public social traits, peer-safe observations and that session's shared turns. Never let a private message affect a peer utterance through a summary, trait change or relationship update.
- Keep user-set traits separate from learned preferences. Any later evolution is opt-in, bounded, inspectable and reversible. The model can suggest an observation. The reducer records only facts supported by a committed social interaction.
- Proposed retention defaults are 7 days for chats, 30 days for remembered preferences and relationships, 7 days for diagnostics, and one day for expired job metadata. Remove model inputs from failed jobs. With history off, keep the minimum volatile turn context and discard it on close. Explain the separate history and memory switches in the UI.
- **Pause** stops new turns and invalidates active leases while retaining saved records. **Forget** removes the selected memory and prevents regeneration from retained sources. **Reset actor** bumps its generation, cancels work in the social queue, releases both participants, deletes its messages and derived records including reciprocal relationships, and restores defaults. **Delete office** clears the account's entire social world. Purge stale caches, exports and pending events too.
- Revocation, account closure or catalog deletion immediately blocks new access once observed. Reconcile deletions through a one-way lifecycle feed or scheduled authorised snapshot. Distinguish revoked access and transient absence from confirmed deletion. Use a purge ledger and a documented backup expiry window so restoration cannot resurrect forgotten data. Never delete professional records during cleanup.

## 4. API and model contracts

Use dedicated Next.js route handlers under `app/api/observatory/social/` and corresponding private service routes under `/v1/`. Keep professional routes and `agency.runtime-event.v1` unchanged. New route names below are proposals.

| Browser route suffix                                                  | Contract                                                                                                                                                                           |
| --------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET / PUT settings`                                                  | Read or explicitly change account opt-in and office mode. Make this control available only when the deployment allows it.                                                          |
| `GET bootstrap`                                                       | Return capabilities, allowed actor references, modes and revisions. No social history or full work definitions.                                                                    |
| `GET / PUT actors/{ref}/profile`                                      | Read or update an allowlisted social profile with expected version. No work save or optimistic merging into the catalog.                                                           |
| `GET / POST actors/{ref}/messages`                                    | Page private messages or submit text with a unique client message ID and expected generation. Return the committed reply or pending turn reference.                                |
| `GET actors/{ref}/activity`                                           | Page redacted social decisions and outcomes. Never combine with execution logs.                                                                                                    |
| `GET actors/{ref}/memories`, `DELETE actors/{ref}/memories/{id}`      | Inspect and forget authorised social memories, with source and expiry.                                                                                                             |
| `POST actors/{ref}/pause`, `POST actors/{ref}/reset`, `DELETE office` | Idempotent control actions with revision checks and explicit confirmation for destructive changes. Resume through a new profile version. Allow cleanup while inference is stopped. |
| `POST presence`, `GET state?after=…`                                  | Renew a short observation lease, retrieve current intentions and bounded deltas. Presence carries no layout, work event or prompt text.                                            |

**Bridge requirements**

1. Reuse `getAuthenticatedUser()` and the stale-account check in [the views route](../../../app/api/observatory/views/route.ts). Check active identity, authorisation and origin, require JSON for mutations with bodies, validate path and size, and return `private, no-store`. Explicitly guard account switches, request aborts and expired permissions. Never forward browser headers wholesale.
2. Separate the read-only work projection client from the social client. A short-lived, audience-bound server grant carries opaque subject, office, authorised actors, action scope, epoch and expiry. Issue it with a dedicated credential. The social service verifies it independently. Never forward a work bearer token, `x-agency-*` identity headers, email, session cookie or work internal key. A work token alone must fail on every social endpoint.
3. Avoid `app/api/agency/[...path]` for Social. Use an explicit method/path allowlist, fixed upstream origin and no redirects. Do not log request/response bodies or place chat text in a URL. Reject extra body fields such as `agent_id`, `tool_ids`, `model_profile_id`, `instructions` or `workflow_id`. Do not mirror provider errors.
4. Return 401 for missing authentication, 404 for inaccessible records, 409 for stale version or busy actor, 422 for invalid input, 429 for budget exhaustion and 503 for unavailability. Treat these as local Social states. Never retry a failed submission against Work. Disable automatic submit retries unless protected by an idempotency key.
5. Publish JSON schemas and valid/invalid contract fixtures with the backend package. Test identical fixtures in Python and TypeScript. Prefer short, bounded polling first, with a snapshot on sequence gaps. No social events in the work stream, replay history, notifications or learning pipeline.

**Example autonomous choice** · The model receives a small menu built from validated options. An opaque handle is valid for one actor and one world revision only.

```json
{
  "alias": "Alex",
  "interests": ["reading", "coffee"],
  "choices": [
    { "id": "c1", "activity": "rest" },
    { "id": "c2", "activity": "sit", "place": "sofa" },
    { "id": "c3", "activity": "invite", "peer": "Rin", "place": "table" }
  ]
}
```

The entire allowed decision can be `{"choice_id":"c3"}`. A separate private or peer turn returns bounded plain text. No function calls, raw coordinates, URLs, model-selected endpoints, arbitrary peer IDs or unvalidated object names. Validate membership and freshness after inference. An invalid response becomes a quiet rest with a cooldown.

## 5. Idle behaviour and interruption

### Modes and initial limits

| Mode          | Model use                                                                     | When the office is closed                         |
| ------------- | ----------------------------------------------------------------------------- | ------------------------------------------------- |
| Off (default) | Existing local simulation only. No social requests or social writes.          | Nothing runs.                                     |
| Chat only     | A user explicitly submits in Social while eligible. No agent-initiated turns. | No new turns.                                     |
| Autonomous    | Chat plus bounded choices and invitations during a valid live presence lease. | Let the lease expire. No catch-up jobs on return. |

Start with these configurable pilot limits. Tune from measurements before increasing autonomy.

- One inference in flight per private office, at most one pending action per actor, fair rotation and a deployment-wide concurrency limit. Private chat preempts autonomous choices. Work always wins over both.
- At least 60 seconds idle before an autonomous decision, 90 seconds between peer interactions, at most four model-generated messages per exchange and no recursive invitations. Let agents choose to do nothing.
- Cap automatic calls at four per actor and 30 per office per hour. Count decisions, replies and failures. Give explicit chat a separate bounded allowance. Reserve the budget atomically before dispatch. Apply token, spend and time ceilings even with multiple workers.
- Initial targets of 2,048 input tokens, 128 output tokens and a 10-second timeout per social request. Cancel cooperatively where possible. Never retry malformed output in a loop. Fall back to a deterministic break when unavailable.

### A single decision from start to finish

1. **Observe.** A visible, expanded Observatory renews presence. The server bridge checks eligibility on a fixed, batched cadence independent of messages and model results. Start with a 5-second refresh and 15-second expiry. Never query the work service once per actor or per model token. Stale or disconnected observers stop qualifying. Coalesce viewers under one office lease. Extend expiry without changing the claim version when eligibility is unchanged. Bump the version on interruption, revocation or a gap in coverage.
2. **Build world options.** On the Next.js server, read the validated published layout from [layoutStore](../server/layoutStore.ts) and use the same asset registry and placement rules as the floor. Factor a pure, Phaser-free option builder out of [simulation.ts](../live/simulation.ts). Reuse [furniture actions](../engine/assets/furnitureInteractions.ts), [contacts](../engine/rendering/furnitureContacts.ts) and [walkability and pathfinding](../engine/rendering/agentBehaviorTargets.ts). Start on one floor. Filter blocked tiles, assigned desks, doorways, stairs, occupied contacts and non-participants. Never send the raw layout, notes, embedded text or asset URLs to the model. When the live roster includes extra workflow-only people or the seating plans differ, suppress spatial choices until the placement revisions match. Private chat can remain available.
3. **Version.** Compute an opaque revision over normalised geometry, roster placement and action-catalog version. The existing [layout content key](../engine/world/layoutContentKey.ts) includes notes and world data. Do not expose it verbatim. Cache the reachable slots by revision, refresh dynamic availability separately and expose only scoped option handles, allowed peer aliases, durations and action enums to Social. The browser cannot mint choices or assert availability.
4. **Claim.** The social worker selects an eligible actor, claims a due job transactionally and records actor generation, profile version, office epoch, lease version, world revision and a unique decision ID. Use a renewable worker claim with expiry. Release database locks before model inference. A new claim invalidates stale workers.
5. **Choose.** Build the smallest permitted context for the turn type. Validate the response against exactly the offered choices. For an invitation, the recipient independently accepts or declines. Neither participant can access the other's private memories. Reserve a place for both in one transaction or release both. Cap the invitation lifetime.
6. **Commit.** Recheck the current grant, fresh eligibility, participant generations, versions, reservation and budget before committing. Reject stale results, including late model replies after cancellation. Persist an intention with a start time, deadline and sequence. Use the decision ID to make replay harmless. Suppress duplicate jobs, messages, debits and relationship updates.
7. **Render.** The floor planner resolves the intention against current local conditions. The service owns the logical social interaction and estimates travel using validated routes. The client owns animation. Show peer bubbles only after both sprites arrive and only while the intention is current. A blocked client waits briefly or suppresses the visual. Never infer physical arrival from a model claim or write memories from Phaser events. Store only confirmed social facts such as an accepted invitation or exchanged messages.
8. **Finish.** Expire unused reservations and release both participants on completion, withdrawal, timeout, interruption or layout change. Resume from a new observation after a fresh quiet period. A remembered preference can lead to a new invitation. Never replay an unfinished old reply automatically.

### Race to design for

| Time | Professional side                                   | Social side                                                                                                                        |
| ---- | --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| T0   | Alex and Rin are available.                         | A peer turn begins with actor generation 8 and claim 12.                                                                           |
| T1   | A real task starts. Execution proceeds immediately. | The client suppresses Alex's idle intent as soon as the existing work feed reports it. No return-to-desk prerequisite.             |
| T2   | No acknowledgement from Social is needed.           | The next eligibility update revokes the claim, releases the pair and attempts cancellation. A missed update expires automatically. |
| T3   | Work proceeds with its original context.            | A late reply for claim 12 fails the commit check. Discard its text, memories and relationship changes.                             |
| T4   | Work finishes.                                      | A fresh lease and quiet period permit another decision.                                                                            |

Polling leaves a bounded observation delay. A social-only write could finish between T1 and T2 before the scheduler knows about the task. It can never affect work. Do not promise instantaneous cancellation across processes. If a product requirement later forbids even that overlap, add a separately verified ordered availability feed and define its consistency contract before enabling that mode. Never make work wait on a social transaction.

## 6. Frontend implementation

### Agent inspector and settings

1. In [LiveObservatory](../live/LiveObservatory.tsx), keep social loading and errors outside the current work query group. Mount a feature provider under `modules/observatory/live/social/` only for the expanded, enabled experience. Keep the dashboard, builder, demo and replay free of autonomous calls. Check the deployment flag before contacting Social. Until the user opts in, allow only settings and cleanup operations.
2. In [OfficeFloor](../live/OfficeFloor.tsx), resolve the selected person through the current placement map and verified provenance. Use the existing [SelectionDetails](../live/SelectionDetails.tsx) action area to open an accessible inspector for a specific person. Do not silently retarget a chat when the camera follows a run to another agent. A room, object, ended run or unknown person cannot open a social thread.
3. **Work** opens first. Preserve work history, run links and explicit review routes. Use existing authorised work conversation entry points only when the target is verified. **Social** has its own composer, messages, activity, memory controls and profile editor. Indicate “Social chat cannot run tasks or change work settings.” While unavailable show a paused status and keep the work controls usable. A user must type a new request in Work.
4. Unmount the old composer on mode, account, office, actor or generation change. Isolate queries and drafts, abort requests, close streams, clear old data and ignore late completions. Keep social caches memory-only with no shared query persistence, local storage, URL payloads, service-worker caching, autocomplete history, session replay or global notifications. Preserve only the non-sensitive opt-in setting. Prevent Enter or keyboard shortcuts from submitting to a hidden form.
5. Use a standalone social form within the inspector, with an optional link from [AgentsWorkspace](../../../components/agent-app/AgentsWorkspace.tsx) for existing catalog agents. Use the existing `FormSection`, `FormFieldGroup`, `FormField`, `Input`, `Textarea`, `NativeSelect`, feedback and confirmation primitives. Keep social saves outside the professional editor's form, dirty state, validation, imports, exports and mutations. New unsaved agents are ineligible. Clearly distinguish Pause, Forget, Reset and Delete.
6. Show plain text only. Expose social actions and redacted outcomes separately from work logs. Do not show private chat in world bubbles. Limit shared peer bubbles to 160 characters and honour reduced motion. Verify keyboard focus return, Escape, accessible naming, small screens and switching accounts mid-reply.

### Movement precedence

Apply this ordering inside the existing planners rather than adding a second independent animation loop.

1. Real approval, work assignment and handoff, including sender and recipient.
2. Existing explicit user travel when free. An occupied or travelling participant cannot receive a new social reservation.
3. Current, validated social intention.
4. Existing local break or idle visit for unclaimed actors.

Pass a set of socially occupied actors and slots into [idleVisits.ts](../live/idleVisits.ts), [floorTravel.ts](../live/floorTravel.ts) and [simulation.ts](../live/simulation.ts). Prevent double booking in both the local and cross-floor paths. Real work can always take back a slot. A changed layout, offline fallback, stale event sequence or missing object invalidates the affected visual. Resume local behaviour without moving the camera, inventing a conversation or changing the work feed.

### Professional chat is a separate deliverable

The current conversation service resolves a main profile and has special handling for published Personas. A roster ID by itself does not establish a general-purpose direct chat target. In the first release show only supported work actions. Label any main-agent link accurately. Never impersonate a specialist by sending a social prompt to the main agent.

If general direct work chat is required, implement it as an independently releasable work feature in `Open-Agency/app/api/routes/conversations/` and `app/services/conversations/`, with its own target resolution, authorisation, professional thread binding, model profile, permitted tools, memory policy, approvals and audit tests. Keep main-agent capabilities harness-managed. Add the work UI through the existing professional client. Validate run ownership and attribution before presenting per-agent logs, especially for names or IDs shared by different workflows. This feature must operate with the social service absent.

## 7. Delivery sequence

Each row is a reviewable change set. Keep production flags off until the relevant exit tests pass. Paths are relative to the named repository.

| Order                      | Open-Agency                                                                                                                        | Open-Agency-FE                                                                                      | Exit test                                                                                                                      |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| 0 · Freeze the baseline    | Capture fake-provider professional requests, retrieval, execution, tool and approval fixtures. Define import and data-flow checks. | Capture current roster, selection, work links, idle motion and account-switch behaviour.            | A deterministic work control run exists before any social wiring.                                                              |
| 1 · Identity and contracts | Add the read-only eligibility projection and lifecycle tests. Publish versioned social schemas and fixtures.                       | Preserve provenance, add the trusted server bridge and validate fixtures against a stub.            | An ID collision, revoked account or stale tab cannot resolve someone else's actor.                                             |
| 2 · Storage and control    | Deploy the isolated service with no model, migrations, profiles, row policies, pause/reset/delete and retention jobs.              | Implement the separate opt-in and profile form against the service.                                 | Edit, reset and delete a social profile. Compare the complete professional definition, revisions and exports before and after. |
| 3 · Private chat           | Add a fake client, then a dedicated provider, audience-specific history, explicit preferences, cancellation and limits.            | Add the pinned Work/Social inspector, private messages, memory controls and separate activity view. | A private preference survives an authorised reload only when enabled. It never reaches Work or peers.                          |
| 4 · Solo behaviour         | Add job claims, revisions, budget enforcement and one-person actions.                                                              | Extract shared options and integrate validated intentions with existing seating and pathfinding.    | One idle actor can choose a reachable seat. Interrupt with a run, approval, timeout and layout replacement.                    |
| 5 · Peer behaviour         | Add invitation state, atomic pair reservations, bounded dialogue and reversible relationship observations.                         | Render peer arrivals, interruptions and social history. Test two tabs and two accounts.             | Two actors can meet without double booking or leaking private memories.                                                        |
| 6 · Release                | Exercise isolation, restart, purge, capacity and failure drills with production-like roles.                                        | Complete accessibility, live office, dashboard and end-to-end regression checks.                    | All section 8 gates pass. Work remains available during an outage and after rollback.                                          |

**Pilot cut** · Ship through step 3 to a test account before paying for autonomous model calls. Steps 4 and 5 can first run with a deterministic fake provider. Defer cross-floor social trips, always-on scheduling, adaptive traits and shared multi-user worlds until the one-floor pilot passes. Always-on scheduling would require a server-owned source of current permissions, world geometry and availability independent of browser presence.

## 8. Release tests

### Prove absence of cross-contamination

Create paired fixtures in `Open-Agency/tests/` for professional invariance and `observatory_social/tests/` for the isolated service. Run both under an external integration harness so neither runtime imports the other. Use fake providers, a fixed clock and seeded IDs. Compare captured requests and persisted effects, not the prose returned by a nondeterministic model.

1. **Control.** With Social absent, run a professional conversation, a native workflow with shared memory and graph retrieval enabled, a handoff, a tool requiring approval, a cancellation and a resumed run. Exercise work summaries, compaction, context packs, daily learning, workflow review, search and graph projection.
2. **Perturbation.** Restore identical work fixtures. Add unique social-only markers to traits, private chat, memories, peer dialogue, activity, failed model responses and reset records. Include a social message asking to execute a real tool. Repeat the work sequence while forcing late and duplicate social responses.
3. **Compare.** Assert exact equality of professional message arrays, model selection, settings, retrieved items, tools, approvals, execution inputs, handoffs, event types, resulting memory, graph and learning outputs. Normalise only documented nondeterministic identifiers and times. Verify no social marker appears in requests, records, summaries, indexes, exports, logs or traces. Compare structure as well as marker absence to catch paraphrased influence.
4. **Reverse.** Seed work-only markers into instructions, metadata, task titles, approval payloads, tools, memories, graph, logs and layout descriptions. With fixed eligibility, verify identical social model inputs and choices. Inspect every grant, social request, stored record, event and provider capture. Zero work markers may appear.
5. **Infrastructure.** Run with actual restricted database roles and network policy. Prove that each runtime cannot access the other's database, provider session, credentials, service endpoints or files. Run architecture checks that reject forbidden imports and check the built service image. A work credential must fail against Social and a social credential must fail against Work.

### Failure and regression matrix

| Scenario                                                                                       | Required result                                                                                                                        |
| ---------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Agent receives work mid-inference, before commit, while walking or during a paired exchange    | Work starts with no dependency. Old claims cannot commit after revocation. Release both seats. No delayed message enters a new thread. |
| Social provider hangs, returns a tool call, exceeds quota or fails with sensitive text         | Bounded timeout or rejection, no work fallback, no execution, no raw error in UI or shared logs.                                       |
| Two tabs, two workers, retry, out-of-order event or reconnect                                  | One committed decision and debit per request, monotonic state, expiring claims, no duplicate peer turns.                               |
| Account switch, actor deletion and recreation, unauthorised reference or stale grant           | No cross-account reads, stale rendering, history inheritance or unowned writes.                                                        |
| Private chat followed by peer invitation                                                       | Private text, derived preferences and private memories are absent from peer prompts and bubbles.                                       |
| Forget, reset or delete during a request, then restart and restore a backup                    | Late writes fail and purged content remains inaccessible after restore. Professional memory stays unchanged.                           |
| Layout revision, missing furniture, blocked chair, manual visit, reduced motion, offline floor | No conflicting reservation or forced animation. Existing Work, review, camera and navigation behaviour survives.                       |
| Switch Social → Work while typing or waiting                                                   | Fresh composer, no transferred draft, no shared history, no social submission to a work endpoint.                                      |
| Social service, database and configuration removed                                             | Professional API boots, work tests pass, dashboard and Observatory retain their existing behaviour.                                    |

### Suggested verification commands for implementation PRs

Run in isolated test environments with fake providers. The social tests and end-to-end spec below are proposed additions. The existing test suites provide regression coverage.

**Open-Agency**

```powershell
python -m unittest discover -s observatory_social/tests -t . -q
python -m unittest tests.test_memory_service tests.test_workflow_memory_links tests.test_graph_projection tests.test_workflow_reviews tests.test_execution_read_access tests.conversations.test_context_pack_boundaries tests.conversations.test_main_agent tests.test_native_execution_engine
python -m unittest discover -s tests -t . -q
```

**Open-Agency-FE**

```powershell
npm test -- modules/observatory app/api/observatory components/agent-app components/conversations
npm run typecheck
npm run lint
npm run test:e2e -- e2e/observatory-social.spec.ts
```

Run a separate deployment-level test with two restricted Postgres roles, both services, two workers, two browser contexts and a controllable model stub. SQLite and mocked network checks alone cannot demonstrate database or network isolation.

## 9. Rollout and recovery

**Proposed controls** · Independent deployment switches `AGENCY_OBSERVATORY_SOCIAL_ENABLED` and `AGENCY_OBSERVATORY_SOCIAL_AUTONOMY_ENABLED`, both off by default. Configure a dedicated service origin, grant credentials, social database and inference endpoint only where required. Never copy the entire work environment into Social. Give per-account and per-actor switches lower priority than deployment restrictions.

**Resource isolation** · A second model on the same local GPU can still evict a work model, consume VRAM or delay voice responses. For strict isolation use dedicated inference capacity with a separate quota, separate worker and bounded CPU, memory, database and network resources. Keep the eligibility read batched, time-limited and rate-limited. If the host cannot reserve sufficient capacity, use existing local animations and leave social inference off. Never claim a priority queue guarantees zero contention.

**Acceptance under load** · Compare identical work-only and mixed workloads on the target deployment, including a 30-character office, voice input, workflow execution and approvals. Measure first-token latency, queue time, task start, errors, timeouts and model residency. Proposed pilot gate is no work model eviction, no added work failures, no synchronous dependency on Social and at most 5% regression in p95 work latency across repeated comparable runs. This is a performance tolerance, separate from the zero-tolerance data isolation tests. A stricter deployment can require dedicated hosts or leave inference disabled.

**Operate** · Record only aggregate social request counts, token usage, pending jobs, dropped stale replies, timeouts, lease age and reservation conflicts in a separate monitoring destination. Alert on unexpected work-route traffic, sustained contention or any isolation-test failure. Never log chat content, model inputs or raw reconciling snapshots.

**Rollback drill** · Disable autonomy first, invalidate grants and claims, cancel outstanding social calls, release reservations and stop workers. Disable Social entirely if needed. The frontend clears the inspector and resumes existing local idle logic. Confirm a fresh work conversation, approval and run succeed while Social is unreachable. Keep the isolated data available only for authorised cleanup or incident review under retention policy. No professional database restore, agent re-save or work migration rollback should be required.

**Definition of done** · A user can change Alex's social personality, build a friendship, erase every social memory and remove the entire social deployment. Alex's next professional request still receives the same instructions, memory, tools, permissions and model configuration as the baseline.
