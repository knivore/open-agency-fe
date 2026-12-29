## Define a small outcome

Build a repeatable editor for meeting notes. Use a fixed example first so you can tell whether an edit improves the workflow. You need a working model and a runnable agent in [Agents](/agents). The exercise needs no external tools or delivery credentials.

## Create the workflow

1. Open [Workflows](/workflows), choose **Create workflow**, name it **Meeting actions** and keep the Native runtime.
2. Open the workflow editor. Add a task named **Extract actions**, assign your working agent and use the instruction below. Make this task the entry point.
3. Set the expected output to one line per action with owner, task and due date. Save the changes. Check for missing agent, task or entry point warnings.

```text
Extract commitments from these notes.
Mina will review the draft on Friday. Leon will book the room.
Do not invent dates. Write "unscheduled" when no date is given.
```

## Run and inspect

Start a manual run. Open [Runs](/runs), select the execution and compare the task output with the original notes. Expect two actions, Friday for Mina and unscheduled for Leon. If the output contains invented dates, tighten the instructions and run the same example again.

## Add a review step

Add a second task that checks the proposed actions against the notes. Connect the first task to the second, make the first result available as context and verify the sequence in the run timeline. A visual connection alone is insufficient evidence that the second task received the intended text.

Move the example into a workflow input before reusing it. Keep scheduling and external delivery off until a manual run handles missing dates and empty input correctly. Check the destination and [delivery permissions](/docs/permissions) before sending results.
