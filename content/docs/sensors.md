## Choose one path per reading

Use **Device Gateway** when your client pushes structured readings. Use **Home Assistant Sensors** when Home Assistant already tracks an entity. Mapping both paths to the same sensor can duplicate an observation.

Clone [agency-modules](https://github.com/knivore/agency-modules) next to the backend. For a running base stack without other overrides, run this from the backend checkout.

```sh
docker compose -f docker-compose.yml -f ../agency-modules/docker-compose.gateway.yml -f ../agency-modules/docker-compose.sensors.yml up -d --no-deps backend
```

> If you already have overlays, include all of them in their original order before the two files above. Restore any manually attached Docker networks. Keep this configuration for future service recreations.

## Try Device Gateway without a camera

1. [Install Device Gateway](/docs/modules) and grant `room_status`. The optional `recent_events` permission allows history, while `list_devices` allows inventory.
2. In a Python 3.12 environment with `httpx` and `websockets>=12`, run `python agency-physical-devices-pack/examples/gateway_demo.py` from the modules checkout. Supply the temporary administrator key at the hidden prompt.
3. Ask JARVIS which room, device, motion, count and battery the gateway reports. Verify **Orchid XR**, **Cedar Lab**, simulated, three people, motion detected and 67% battery.
4. Press Enter in the client to unpair it. A current reading expires after two minutes. Historical events may be older.

## Map a Home Assistant sensor

Find the entity in Home Assistant and confirm its raw state. Use a numeric person counter for `people` and an on/off binary sensor for `motion` or `presence`. In [Profile](/profile), copy the **Backend User ID** of the administrator who will review the tools.

Pass a JSON object like this as `AGENCY_SENSOR_CONFIG` to Compose. Replace all three example values with your real owner, trusted HTTPS origin and entity IDs.

```json
{
  "owner": "OPEN_AGENCY_USER_ID",
  "url": "https://ha.example.org",
  "sensors": {
    "study_people": {"room": "Study", "kind": "people", "entity_id": "sensor.study_person_count"},
    "study_motion": {"room": "Study", "kind": "motion", "entity_id": "binary_sensor.study_motion"}
  }
}
```

Provide `AGENCY_SENSOR_TOKEN` separately using the operator's secret store. Use a dedicated Home Assistant account with limited access. Recreate the backend with the same overlays. Refresh [Module Manager](/module-manager), review **Home Assistant Sensors** and select only the readings you need.

## Verify a camera reading

For [Frigate](https://docs.frigate.video/integrations/home-assistant/), configure a shared MQTT broker and map the camera's person count and motion to Home Assistant. Review the camera's coverage with the people present. Keep recordings disabled for a live-only test.

Ask JARVIS “How many people did the study camera last report, was there motion, and when?” Compare the tool results with the Home Assistant states. Move across the frame, then leave the view. Motion can come from other objects, and a stationary person may still count. Never sum overlapping views.

Disconnect the feed and check availability. A stale or unknown reading cannot establish an empty room. The adapter reads on demand and returns the last Home Assistant update time. It does not provide a heartbeat or a notification subscription.

## Run the local Windows trial

The optional `deploy/local-camera` folder in `agency-modules` provides a separate Home Assistant, MQTT and Frigate configuration. Read its README before using the scripts. The adapter needs a trusted certificate, a read-only Home Assistant account and the two entity mappings. For this template use `sensor.study_people` and `binary_sensor.study_motion`. Preserve the extra `backend.yaml` overlay when recreating Open Agency.

From the configured modules checkout, run a synthetic control before opening any camera.

```powershell
./deploy/local-camera/Test-Feed.ps1 -Seconds 180
```

Ask JARVIS for both readings while the pattern is running. A moving pattern should produce motion with zero people. To run a separate live test with permission, the explicit `-UseCamera` switch selects the Windows device named **FHD WebCam**. It captures no audio. The script shuts down the test feed and Frigate at the end.

Compare the tool call times with the stream's active interval. A model that waits longer than the test window can report unavailable even if detection worked earlier. Check Home Assistant directly during the trial. Confirm the count rises above zero while a consenting person is in view before treating person detection as verified.
