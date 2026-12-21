## Check a plain answer

Open [Assistant](/assistant) and start a fresh conversation. Paste this small example.

> A shipment contains 12 boxes. Three were returned. How many remain? Give the answer and one line of reasoning. Use no tools.

Expect nine boxes. Follow up with “Two more were returned. How many now?” The expected answer is seven. This checks whether the model is reachable and whether the second turn can use earlier context.

## Ask for evidence

If you have [installed Device Gateway](/docs/sensors), grant only its device inventory tool. Ask “Which devices are paired? Use Device Gateway and report only the devices returned.”

Inspect the tool call and result. A working gateway with no devices should report an empty inventory. An unavailable tool means the model has no evidence about the devices. Check the account and grants before accepting an answer.

## Control a task

Use **Stop** if the task is heading in the wrong direction. Inspect any completed actions before retrying. Stopping a turn cannot undo work already sent to an external service.

For a repeated task, [save a workflow](/docs/workflows). For a fact you need in a later conversation, learn [which memory layer retains it](/docs/memory).
