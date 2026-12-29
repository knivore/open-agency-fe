const { simulateDay } = require('./dist');
const { performance } = require('node:perf_hooks');
const assert = require('node:assert/strict');
for (const people of [30, 300, 1000]) {
  const routes = Array.from({ length: Math.ceil(people / 10) }, (_, i) => {
    const out = Array.from(
      { length: 18 + 2 * (i % 8) },
      (_, step) =>
        Math.floor(i / 8) + '/' + (step < 5 ? 'hall' : i) + '/' + step
    );
    return { id: String(i), activity: 'Study', out, back: [...out].reverse() };
  });
  const times = [];
  let result;
  for (let run = 0; run < 4; run++) {
    const start = performance.now();
    result = simulateDay(routes, {
      people,
      visits: 3,
      interval: 0,
      samples: 0,
    });
    if (run) times.push(performance.now() - start);
    assert.equal(result.returned, people);
    assert.equal(result.visits, people * 3);
    assert.equal(result.frames.length, 0);
  }
  console.log({
    people,
    levels: Math.ceil(routes.length / 8),
    medianMs: Math.round(times.sort((a, b) => a - b)[1]),
    peak: result.peak,
    returned: result.returned,
  });
}
