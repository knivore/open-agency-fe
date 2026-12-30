## Check a plain answer

In **Basic** or **Intermediate**, open [Voice](/assistant). To type in Basic, choose **Voice options** and **Type a message**.

In **Advanced**, open [Workspace](/workspace). Select the desk in the **Executive Work Room** and choose **Start voice**, or use the corner microphone. Allow microphone access. When you see **Standby**, say “Hey” followed by your main agent’s name. Select the agent’s name to type.

Workspace remembers hands-free voice for this account in this browser. It resumes wake-name standby when you return and pauses when the tab is hidden. To stop listening and automatic standby, select the agent’s name and choose **Turn voice off** in the chat header. If you choose **Always listen without a wake word**, start that mode manually on each fresh Workspace visit.

Start a fresh conversation and paste this example.

> A shipment contains 12 boxes. Three were returned. How many remain? Give the answer and one line of reasoning. Use no tools.

Expect nine boxes. Follow up with “Two more were returned. How many now?” The expected answer is seven. This checks whether the model is reachable and whether the second turn can use earlier context.

## Ask for evidence

If you have [installed the Device Gateway module](/docs/modules), grant only its device inventory tool. Ask “Which devices are paired? Use Device Gateway and report only the devices returned.”

Inspect the tool call and result. A working gateway with no devices should report an empty inventory. An unavailable tool means the model has no evidence about the devices. Check the account and grants before accepting an answer.

## Control a task

Use **Stop** if the task is heading in the wrong direction. Inspect any completed actions before retrying. Stopping a turn cannot undo work already sent to an external service.

For a repeated task, [save a workflow](/docs/workflows). For a fact you need in a later conversation, learn [which memory layer retains it](/docs/memory).
