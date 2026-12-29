# World simulation

This is the headless TypeScript package used by the Observatory garden and campus editor. It uses only ES2022 and has no runtime dependencies. All coordinates are zero-based tiles and all elapsed times are milliseconds. The host owns the clock, participants, permissions, work priority, renderer and storage.

## Try the example

With the frontend dependencies installed, run `npm --prefix modules/observatory/world-sim run demo` from the frontend root. [The example](example.ts) starts two simulated visitors at different times, reserves separate places at one cafeteria and checks that both return to their entrances. It uses no network, accounts or assets.

## Reuse in a game

Copy this directory without tests or build output to a local package in the target project. With TypeScript 5.9 available, run `npm run build` there. Use the resulting CommonJS entry point and type declarations or import the TypeScript [entry point](index.ts) directly in a bundler. The package is marked private. Provide art, level data and a renderer separately.

1. Generate grounds with `generate(buildings, 'court')` or `'grove'`. Each building has a unique string ID and a non-negative integer desk count. Use `groundIssue` to validate imported or edited layouts before play. Recreate `createCrossings(grounds)` after a layout change. Call its result with two building IDs and elapsed travel time to sample a crossing.
2. Create one `createSchedule()` per world. Call it with monotonic time, idle IDs and connection state. Supply the local hour and weather to `dailyChoice`. The host must exclude workers, pending invitations and existing participants, and cancel a break as soon as a higher-priority event arrives.
3. Call `reserve` for each participant with a building ID, facility, active reservations and optional closed-object IDs. Include earlier reservations in the same group. Only commit after the entire group succeeds. A reservation holds a standing tile. Walkers can pass one another on a common path.
4. Set each stop’s stay with `sharedStay` using arrival times (departure plus `walkMs(stop.path)`) on the same clock. Call `visitFrame` with time since that visitor left the gate. Draw the returned point, show `activity` and animate the facility while `atStop`, then release it when `complete` or interrupted. The activity label is absent during both walking legs. Each edge takes `stepMs` (385 ms). For a gate crossing use `cross.duration(from, to)` on the sampler returned by `createCrossings`. The shared pause lasts ten seconds with up to 35 seconds for later arrivals.
5. Use `flipped` and `readSwitches` to persist changes for the current world. Store only the resulting IDs. `demand` scores aggregate room use for review. It does not authorize or apply edits.

The frontend [travel adapter](../live/floorTravel.ts) handles indoor navigation, handoffs, work interruption and landing checks. [Campus](../live/Campus.tsx) draws the outdoor state. [The garden scheduler](../live/gardenTrip.ts) checks availability and keeps home desks reserved. Agent identity, private conversations and saved workplace data stay outside the package.
