## Choose the right record

A conversation, a saved preference and a completed task answer different questions. Suppose your main agent helped prepare a report last week.

- **What did I ask for?** Open the original [conversation](/assistant). Its messages preserve the exchange, tool calls and results.
- **What should your main agent remember next time?** A durable memory can record a fact, preference, decision, commitment or summary that is useful beyond this exchange.
- **Was the report delivered?** Check the [run](/runs) and its delivery receipt. A remembered plan is insufficient evidence of delivery.
- **Is the project complete?** Check the [goal](/goals), linked executions and acceptance evidence. A conversation summary may omit unfinished work.

## Understand what reaches the model

A prompt has a finite context window. Open Agency can combine recent messages with selected durable records and compact summaries. A summary preserves useful details in fewer tokens, but can lose a qualifier or outdated exception. Return to the original source when a date, amount or promise matters.

Retrieval uses the record's scope and relevance. An embedding model can help find similar content even when the wording changes. Matching a topic does not guarantee the retrieved claim is current. For live facts such as room occupancy, request a new sensor reading and check its timestamp.

## Set a boundary for shared memory

Use the smallest audience that needs the information.

- A **conversation** can hold context for a single thread.
- A **user** preference can follow one person across tasks.
- A **workflow** decision can help other agents working on the same process.
- A **workspace** convention can apply across related workflows. Review who shares that workspace first.
- **Global** records have deployment-wide implications. Reserve them for genuinely shared guidance.

Native workflow shared memory is opt-in. Check both the workflow settings and its agents' memory scope when investigating unexpected recall. Temporary reasoning during a run does not automatically become a durable record. A saved run summary can outlive that run.

## Investigate a recalled fact

1. In [Assistant](/assistant), try a harmless preference such as “For this project, use dates like 14 March.” Ask what preference your main agent understood.
2. In [Memory operations](/operations/memory), look for a corresponding record if your account has access. Check the scope and source. An acknowledgment alone cannot establish that the preference was saved.
3. Open [Agency Graph](/memory-graph) and narrow the focus to **Memory**. Follow the links to the source document, conversation or run when available.
4. If two records disagree, compare their dates and sources. Correct the underlying record with the appropriate owner. Ask again in a fresh conversation within the intended scope.

Agency Graph is a read-only view of relationships. If its projection is unavailable, the view may fall back to execution events. An empty graph alone cannot establish that a record was deleted.

## Plan for retention

Treat conversations, durable memories, tool receipts and backups as distinct copies. Revoking a tool limits future access. Previously recorded output may remain in history. Keep credentials out of messages and review what a [model provider](/docs/models) receives before sharing private material.

For implementation details, see [memory storage and retrieval](https://github.com/knivore/open-agency/blob/main/docs/memory.md) and the [Agency Graph user guide](https://github.com/knivore/open-agency-fe/blob/main/docs/agency-graph-user-guide.md).
