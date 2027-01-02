## Check who can act

Before connecting a resource, decide who should read it, what the model may see and which changes require approval. These decisions are checked at different points.

1. **Account access.** A signed-in account has roles and access to particular records. The frontend session identifies the person using the app. An automation key identifies an account calling the backend.
2. **API scope.** A key limits which operations a client can request. An administrator-only endpoint can still reject a scoped key owned by a non-administrator.
3. **Tool visibility.** The Main Agent can discover authorized operations for the current request. Specialists use the tools assigned to their role. A personal module grant applies to the owner's Main Agent conversations.
4. **Action approval.** An available tool can still require a decision about a particular resource, recipient or action. Review the actual request before allowing it.

Voice and Workspace use the same permissions. Opening a page window, switching to Teams or following a Chat reference still requires access to the underlying record. Replay cannot approve an action. Review pending requests on their live cards.

## Grant one sensor reading

Suppose you want your main agent to answer whether a room has movement. A motion sensor can answer that question without exposing a camera feed or home controls.

1. Ask the operator to map only the motion entity for your account using the **Backend User ID** in [Profile](/profile).
2. As an active administrator, expand [Automation keys](/profile#automation-keys). Select `integrations:write`, clear the default `workflows:run` scope and create a dedicated key. This key can manage integrations. Treat it as privileged.
3. Follow [Install a module](/docs/modules). Review the source and select only the motion tool. Keep the Home Assistant credential on the backend.
4. Ask for a fresh reading and inspect the tool result. Check that the room and update time match the intended source.
5. Clear the grant and choose **Save permissions**. Ask for another fresh reading in a new conversation. The revoked operation should no longer be available.

Even a read-only result can expose sensitive information to the selected model and to people who can access its history. Use an authorized test space and consider how long observations should be retained.

## Review a request before approval

For a request to send a report, check the sender account, destination, message body and attachments. A familiar display name may point to the wrong channel. Compare the destination with the one verified in [Integrations](/integrations). If the request is ambiguous, decline and prepare a corrected action.

Use the [Main Agent monitor](/operations/main-agent-monitor) for pending reviews and the linked [run](/runs) for execution evidence. A request can be approved and still fail during delivery. If the result is unclear, check the destination before retrying.

## Revoke the right access

- Clear **a single tool grant** to remove just that operation. Disable the module to suspend the managed installation.
- Revoke **an automation key** in [Profile](/profile#automation-keys). Signing out of the console clears the tab's copy. Existing tool grants stay in place.
- Unpair **a device** using its gateway or companion controls. Check the pack's retention instructions before removing the whole module.
- Rotate **a service credential** at the service and update the backend connection. Review recent activity if it may have been exposed.

**Stop** requests cancellation of ongoing work. A message already delivered or a file already changed can require a separate corrective action. Check the last successful receipt before deciding how to recover.
