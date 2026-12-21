## Enable voice

Check that a text message works first. On [Assistant](/assistant), choose **Enable voice** over localhost or HTTPS. Grant microphone access, then say “Hey” followed by the main agent’s name. Verify that the transcript appears in the intended conversation. Use **Turn voice off** to end capture.

For the optional standalone [Voice companion](http://localhost:8000/voice-companion), use an invitation issued by the conversation owner when pairing is available. Treat the link like a password. Use a private HTTPS listener on another device. The [operator runbook](https://github.com/knivore/open-agency/blob/main/docs/runbook.md) covers the pairing endpoint and relay configuration. For the full workspace on Android, use [mobile setup](/docs/integrations).

## Check voice first

Allow microphone access for this session. Use headphones to prevent feedback. Start with a short spoken question and confirm both the transcript and answer. If wake assets are installed, select **Enable hands-free**, say “Hey JARVIS” and wait for the listening indicator before speaking.

If the transcript is correct but there is no sound, check output volume, the chosen voice and browser playback permissions. If there is no transcript, check microphone selection and the speech service first.

## Start a camera session

The optional live camera worker needs a supported local model and sufficient memory. On an installation with the worker enabled, select a configured model and **Start live camera**. Grant the requested permissions only when the people present agree. Ask the model to describe a harmless object, then change the object and verify the description changes.

End the session and check that capture stops. Hiding the tab also stops live capture. For a repeatable occupancy query, use [Home sensors](/docs/sensors). Conversational video and room telemetry have different permissions and lifetimes.
