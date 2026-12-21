## Connect a notification channel

Open [Integrations](/integrations) and select your provider. Follow its setup guide to connect one test account. Use the provider's connection check before trying delivery. The credential selects the sending account. The delivery target selects the chat, channel or recipient.

1. Choose a destination you control. Verify the recipient ID and sending account together.
2. Use a harmless test message with a recognizable phrase. Send it only after confirming the destination.
3. Verify the phrase arrives exactly once and inspect the delivery status. For a workflow, bind the verified destination before enabling a schedule.

If authentication succeeds but delivery fails, check channel membership, recipient permissions and provider-specific identifiers. See the [delivery guide](https://github.com/knivore/open-agency-fe/blob/main/docs/integration-delivery-targets.md).

## Pair a mobile workspace

The Android Workspace client belongs to the frontend checkout. For a Windows development device, follow the [mobile build and pairing guide](https://github.com/knivore/open-agency-fe/blob/main/mobile/README.md) and connect the intended phone over USB for the first pairing.

```powershell
.\mobile\wifi.ps1 install
```

Keep the computer and phone on a trusted network. Confirm the displayed computer, account and device before continuing. Pairing the Workspace app and [pairing a voice conversation](/docs/voice) grant different access.

## Disconnect deliberately

Remove a delivery binding before deleting its credential. Revoke an unused device from the owner workspace and verify that the old client cannot reconnect. If you lose a device, rotate any credentials stored on it and inspect recent activity.
