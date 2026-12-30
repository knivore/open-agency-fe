# World simulation

This is the headless TypeScript package used by the Observatory garden, campus editor and Building studio. It uses only ES2022 and has no runtime dependencies. Garden coordinates are zero-based tiles and journey times are milliseconds. Workday routes use opaque tile keys and integer ticks. The host owns the clock, participants, permissions, work priority, renderer and storage.

## Replay a building day

In [Building studio](../studio/README.md), run Workday and choose **Export routes**. Build with `npm --prefix modules/observatory/world-sim run build`. From a Node host, pass the exported JSON to the package.

```js
const { simulateDay } = require('./modules/observatory/world-sim/dist')
const scenario = require('./observatory-day.json')
if (scenario.schema !== 'observatory.day.v1') throw Error('Unsupported scenario')
const result = simulateDay(scenario.routes, scenario.options)
console.log(result.visits, result.returned, result.waits)
```

Each route supplies a unique ID, activity, optional work flag and nonempty outward and return tile arrays. The host verifies adjacency and supplies reciprocal stairs. The last outward tile must start the return and the last return tile must be the origin. Builder names tiles by zero-based level and grid coordinates, such as `1/8,4`. The export includes geometry and generic work or break labels. Supply your own rendering assets.

Set `schedule` to `shift` for an eight-hour model. One virtual second equals one tile step. Four desk visits alternate with three breaks, with 30 seconds at each destination. The four lunch waves start at 12:00, 12:15, 12:30 and 12:45. Missing categories are skipped. The model samples trips from the entrance and back. It omits off-map work between trips. Playback skips quiet time. Use `shiftClock(times[i])` for the displayed clock. Route exports include optional catalog action keys and anonymous resource numbers to reproduce preferences and recent choices without retaining object labels or IDs.

`movement` counts tile entries, `traffic` counts occupied ticks and `queues` counts conflicting departure attempts. `byRoute` tracks confirmed visits, dwell ticks, delays due to another visitor at the destination, and requests redirected to another free stop. Choose alternatives with `chooseActivity` only after excluding unavailable people and contacts. The optional path resolver requires a lower bound in `distance`. The supplied grid adapter uses the four-direction grid distance. `suggestFurniture` accepts person-time and duration in the same units and prioritizes existing low-use alternatives.

In **Custom rounds**, the default for existing exports, one step takes one tick. A visitor holds the destination for the configured stay. Work rounds reuse the same desk. Break rounds rotate available destinations. If a category is absent, visitors use available routes. A first-in first-out queue reserves a complete excursion before departure. It prevents tile collisions and opposing swaps but does not model live rerouting. Visitors wait outside the map between trips. The cutoff counts only completed returns. For playback, use `times[i]` and `frames[i]` together. The samples omit intermediate ticks on long runs. Use zero samples for totals alone.

Run `npm --prefix modules/observatory/world-sim run benchmark` to measure three rounds for 30, 300 and 1,000 visitors on 1, 4 and 13 synthetic levels. The script checks visits and returns on every run and reports the median of three measured runs after warm-up. It measures route scheduling only. Rendering, path generation, API calls and network latency are outside these timings.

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
