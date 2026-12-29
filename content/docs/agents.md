## Choose what should do the work

Start with a request in [Assistant](/assistant). Add structure when you need a repeatable role, a shared method or a result you can track over time.

- **Main Agent.** Enter a display name in **Agent name** during [setup](/setup). Your main agent uses that name in [Assistant](/assistant). It interprets requests, chooses available tools and coordinates follow-up work. You can change the name or model without creating another agent.
- **Specialist agent.** An [agent](/agents) has instructions, a model profile and assigned capabilities. Use one for a recurring job with a narrow brief. A reviewer who checks supplied copy generally needs no access to messages or files.
- **Persona.** A [persona](/persona) packages reusable expertise, judgment, examples and style. It helps define how an agent approaches a task. The runtime still determines which actions the agent may take.
- **Workflow.** A [workflow](/workflows) connects tasks, inputs and agents into a repeatable process. Each execution has its own [run record](/runs).

## Give a specialist a testable brief

Consider a team that prepares release notes. A vague instruction such as “improve this” makes it difficult to tell whether the reviewer succeeded. Try this brief with a short fictional draft.

```text
Review the draft against the supplied change list.
Return three sections called Supported, Unsupported and Questions.
Quote the change that supports each accepted claim.
If the list is silent, ask a question. Do not publish the draft.
```

1. Open [Agents](/agents), create a reviewer and choose a working [model profile](/docs/models).
2. Put the review criteria in its instructions. Leave external actions unassigned.
3. Use the reviewer in a [small workflow](/docs/workflows). Supply a draft with one invented claim that the change list never mentions.
4. Inspect the output. The reviewer should flag the invented claim and preserve the supported ones. Fix the brief before adding another agent or tool.

## Reuse a persona across tasks

When several agents need the same editorial conventions, create a persona from examples you have permission to use. Review the extracted material, remove private details, correct unsupported claims and approve the version before publishing. Published personas can be invoked by a conversation mention such as `@release-editor` when that slug exists.

Keep the reusable style in the persona and the task's acceptance criteria in the agent or workflow. A style change can then be reviewed independently of who is allowed to publish. See the [Persona Factory lifecycle](https://github.com/knivore/open-agency/blob/main/docs/persona-factory.md).

## Track an outcome or react to a trigger

A [goal](/goals) tracks an outcome across attempts. “Prepare release notes with every claim linked to a change” is a goal. The workflow run and reviewed draft are evidence toward that goal. Check the linked evidence before marking work complete.

An [operator](/operators) evaluates a timer or an event against configured resources. Use one when the release review should begin on a recurring signal. First run the workflow manually. Then limit the operator to the intended resources and keep dispatch review enabled while you verify the trigger. An event can arrive more than once.

For occasional work, a single conversation is easier to inspect. For recurring work, document who can change the workflow and who reviews external [actions](/docs/permissions).
