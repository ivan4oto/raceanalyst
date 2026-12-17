# RaceAnalyst

RaceAnalyst analyzes one GPX, FIT, TCX or JSON run at a time in the browser. The opening Chamonix run is simulated. Drop a file anywhere or choose **Upload file**. Use **How it works** for the assumptions behind the numbers.

## Run locally

Use Node.js 22.12 or later and npm.

```sh
npm ci
npm run dev -- --host 127.0.0.1
```

- `npm test` runs the analysis tests, including the 100 km late-sprint case.
- `npm run build` type-checks and writes the static app to `dist/`. Serve at the root of a web origin.
- `node tests/check.mjs` runs the UI checks against the local Vite server on port 5173 with Chrome installed. It exercises uploads, file drops, linked map and graph cursors, altitude controls, all analysis views, and missing-data states. Screenshots go to the temporary directory.

RaceAnalyst keeps one copy of your last successfully imported file in this browser’s IndexedDB and reopens it on refresh. This includes any location and sensor data in the file. **Clear activity** removes that copy and returns to the sample. The original file on disk stays untouched. Private browsing, storage restrictions or clearing site data can prevent restoration.

[OpenTopoMap](https://opentopomap.org/) receives tile requests that reveal the viewed area. The FIT decoder loads on the first FIT import. After the relevant code is loaded the graphs and analytics can run without map tiles.

## Activity files

The file picker and drop zone both accept `.gpx`, `.fit`, `.tcx` and `.json` files. Use an activity export with a series of recorded samples. A workout plan or summary with no track samples cannot be plotted.

JSON imports expect a top-level `stream` array with at least two points in recording order. Each entry needs numeric `point.lat` and `point.lng` in degrees. Optional `time` uses Unix seconds and `elevation` uses metres. Missing timestamps or elevations limit the available analyses as with GPX. The file name supplies the title if `name` is absent.

```json
{
  "stream": [
    { "point": { "lat": 45.1, "lng": 6.2 }, "time": 1700000000, "elevation": 420 },
    { "point": { "lat": 45.101, "lng": 6.2 }, "time": 1700000040, "elevation": 423 }
  ]
}
```

- **Sensors** on the chart lets you inspect cadence, power, device speed, temperature, step length, ground contact time and vertical oscillation when present. The speed graph uses the device readings, while pace uses local distance and moving time. The Summary view shows first-half and second-half averages, the whole-run average and peak. Its text compares power or cadence when at least 80% of the interval weight in each half has readings.
- **Laps** shows original watch intervals. Select a lap to move the chart and map to its midpoint. Recorded totals take precedence, with estimates from track samples for missing fields. The GAP, climb and descent tables include cadence and power when available.
- **Distance** uses a monotonic cumulative device counter where possible, then GPS, then integrated speed for indoor recordings. Missing GPS sections are omitted from the map. A treadmill activity with no GPS retains the charts and slider.
- **Timing** uses track timestamps for elapsed time. Paired FIT timer stops and starts count even when brief. With device distance we also detect intervals of 45 seconds or longer with at most 1 m of progress. Overlapping rests count once. We join nearby device-distance rests up to 90 seconds apart if the gap shows little progress and no sustained movement. GPS must stay within 15 m of the original stop during the gap and the following rest. Without GPS, the counter can advance at most 5 m across the group. Joined gaps count as stopped time. The device timer total is shown separately and can differ from computed moving time.
- **Cadence** is intended for running. Some devices report stride cycles. The app doubles values for running recordings whose 90th percentile of positive cadence samples is at most 115. This heuristic can misclassify unusually low step rates. Device power and energy are displayed as recorded, with no attempt to infer them from pace.

## Calculation modules

All analysis code lives under `src/analysis`. The inputs use metres, seconds, decimal degrees and beats per minute. Displayed pace uses minutes and seconds per kilometre. Terrain classifications use horizontal distance.

| Module         | Responsibility                                                                                                                                                                                                                                                  |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `import.ts`    | Dispatch by file extension. Only FIT requires the binary decoder.                                                                                                                                                                                               |
| `fit.ts`       | Read records, laps, session totals and timer events using [Garmin’s FIT JavaScript SDK](https://github.com/garmin/fit-javascript-sdk). Prefer native enhanced measurements and support named running-power developer fields.                                    |
| `tcx.ts`       | Read Training Center XML by local name across namespace prefixes. Handle laps, track groups, counter resets and activity extensions.                                                                                                                            |
| `device.ts`    | Normalize sensor units and validate watch samples.                                                                                                                                                                                                              |
| `sensors.ts`   | Compare native samples using moving-time weights (distance if untimed) and locate recorded laps on the route.                                                                                                                                                   |
| `jsonTrack.ts` | Validate JSON stream coordinates and map timestamps and elevations into track samples.                                                                                                                                                                          |
| `gpx.ts`       | Read GPX tracks, route points and common heart-rate extensions by XML local name.                                                                                                                                                                               |
| `route.ts`     | Filter isolated GPS jumps, smooth dense locations, interpolate missing readings, preserve track breaks, and resample each track segment at intervals up to 20 m. Median and triangular filters reduce elevation noise.                                          |
| `stops.ts`     | Detect stationary clusters lasting at least 45 seconds. The bounding diagonal is at most 20 m and net displacement at most 10 m. Trim entry and exit around the time-weighted centre. A pause supported by only two readings needs displacement of at most 3 m. |
| `gap.ts`       | Create the GAP calculator and provide the optional altitude correction.                                                                                                                                                                                         |
| `re3.ts`, `metabolic.ts` | Infer gait and estimate gross metabolic power with RE3 and LCDA. |
| `gapShared.ts` | Define the calculator interface, grade bounds and altitude-adjusted section timing.                                                                                                                                                                             |
| `gradientSegments.ts` | Group smoothed local grades into steady slopes within each kilometre and track part.                                                                                                                                                                     |
| `customGap.ts` | Calculate equivalent flat distance for each slope and combine it with moving time.                                                                                                                                                                              |
| `sections.ts`  | Sum partial and whole sections within exact distance limits. Compute splits, gain, loss, signed vertical speed, and time-weighted HR. Untimed tracks use distance weights for available HR.                                                                     |
| `hills.ts`     | Detect climbs and descents with separate entry points. Require 15 m vertical change, 100 m length and 3% mean grade. An 8 m reversal or 200 m without 2 m of further progress ends an effort. Compare vertical speed over equal-distance halves.                |
| `summary.ts`   | Compare equal-distance halves with the Theil–Sen slope across ten distance blocks. Compare matching terrain using the smaller distance covered in each half as the weight.                                                                                      |
| `index.ts`     | Assemble analysis results for the UI.                                                                                                                                                                                                                           |

A sustained pacing verdict requires agreement beyond 2% between half-to-half pace change and the median pairwise slope scaled to half the route. Terrain comparisons use grades below −3%, within ±3%, and above 3%. Each category needs at least 100 m and 2% of the course in each half. When the shared distance exceeds 15% of the route, the weighted terrain comparison must agree on direction. These thresholds are heuristics. The summary uses moving pace when elevations are unavailable.

## Grade-adjusted pace

GAP uses `GAP = p / C(g)` on a steady grade, where `C(g) = 1 + 2.666667g + 14.814815g²`, `p` is moving pace and `g` is rise divided by horizontal distance, capped at ±0.45. For example, 5:30/km on a 20% descent (`g = −0.20`) gives 5:12/km before altitude adjustment.

### Mixed terrain

GAP groups successive smoothed samples (up to 20 m each) within each kilometre. A new slope starts when the local grade differs from the current distance-weighted mean by at least 3 percentage points or changes direction. Kilometre boundaries and track breaks always end a slope.

To reduce the effect of elevation noise, merge runs shorter than 30 m with adjacent runs, favouring the same direction and then the smallest grade difference. A whole track part or partial kilometre shorter than 30 m stays intact. The final pass combines similar neighbours and ignores minor reversals when either slope is below 0.5% in magnitude and the difference is under 3 percentage points. These thresholds are tunable heuristics.

For each resulting slope, multiply the distance in the requested range by the cost of the slope’s mean grade. With distances in metres and moving time in seconds, the result in seconds per kilometre is

`GAP = 1000 × moving seconds / Σ(distance × C(grade))`

For example, 300 m at 10% followed by 700 m at 30% contributes `300 × C(0.10) + 700 × C(0.30)` equivalent flat metres. The same slopes are used for the whole route, splits, laps, chart windows and terrain comparisons. Only the overlapping distance and time count in each range. Optional altitude correction scales each sample's moving time before summation.

## Hybrid metabolic power

Select **Metabolic** on the chart to see estimated gross metabolic power over the same local 120 m window as pace. Select **Metabolic** under Performance analysis to compare halves and kilometre splits. The activity totals, selected segments, terrain groups, climbs, descents and laps also show the hybrid estimate. The chart marks running in orange and walking in blue. Entering body weight also enables estimated gross energy in kcal for the included moving intervals (joules divided by 4,184). Watch power, GAP, altitude adjustment and the pacing verdict remain independent.

Leave **Body weight** blank to see W/kg. Enter the runner's mass in kilograms to see watts. The weight stays in memory for the open activity and clears on refresh, import or **Clear activity**.

The corrected Running Energy Expenditure Estimation (RE3, 2026) equation uses moving speed `v` in m/s, signed grade `G` as a decimal (0.10 for a 10% climb) and mass `m` in kg.

```text
F(G) = 1 − 1.133^(1 − 1.056^(100G + 43))
P_met = m × (4.43 + 1.51v + 0.37v² + 30.43vG × F(G))
```

For walking, the LCDA equation uses grade in percentage points `g = 100G`. A 10% incline uses `g = 10`.

```text
F(g) = 1 − 1.05^(1 − 1.1^(g + 32))
P_met = m × (1.44 + 1.94v^0.43 + 0.24v⁴ + 0.34vg × F(g))
```

Both equations use the mean grade of each consolidated GAP slope, before GAP’s grade cap, and the actual moving speed of each local section. Sections spanning a kilometre boundary use the corresponding slope on each side. Gait is estimated once for the route so a selection preserves the surrounding gait decisions.

Gait detection is an app heuristic. On level ground and descents, the initial walking threshold is 2 m/s. Uphill, subtract 0.3 m/s per 10 percentage points of grade. When cadence is available, add `(145 − steps per minute) / 60` m/s, limited to ±0.3 m/s. The threshold has a 1 m/s minimum. Each track part starts in walking mode below this threshold and running mode otherwise. Invalid intervals reset detection. Switching requires 10 consecutive seconds more than 0.1 m/s beyond the threshold, backdated to the start of the change. Speeds of 2.5 m/s or higher switch immediately to running to avoid extrapolating the walking model’s fourth-power term. Fast hiking and slow running can be misclassified.

For example, running at 3 m/s on level ground gives 12.29 W/kg, or 860.3 W at 70 kg. The app evaluates each smoothed track section before averaging. Each section contributes its W/kg multiplied by the moving seconds inside the requested range. Dividing by the included seconds gives the mean W/kg. Mass scales this mean before rounding.

Hybrid power needs elevation and timestamps. The app excludes detected stops, zero-time intervals and speeds above 12 m/s. This speed threshold reduces the effect of GPS jumps on the speed terms. A range with no valid sections has no estimate.

## Models and limits

- Rocks, footing, hiking and braking can change descent effort even at the same grade.
- The optional sea-level estimate applies a 3.3% speed loss per 1,000 m, based on the speed adjustment in [Effects of Acute Altitude, Speed and Surface on Biomechanical Loading in Distance Running](https://pmc.ncbi.nlm.nih.gov/articles/PMC12788364/). The app limits the correction to 0–3,000 m. Individual response and acclimatization vary.
- GPS noise, barometric drift and sparse samples affect grade and VAM. Missing timestamps disable time-based analysis. Gaps between separate track segments are excluded from distance and elapsed time. The 120 m local chart window narrows at track boundaries. The slider replays distance at a constant rate.

## Map data

Imported tracks use © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), SRTM and [OpenTopoMap](https://opentopomap.org/) map styling (CC BY-SA). The sample map uses six [Mapzen Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) accessed on 2026-12-16. Europe terrain data produced using Copernicus data and information funded by the European Union – EU-DEM layers. See [terrain attribution](https://github.com/tilezen/joerd/blob/master/docs/attribution.md). Sample labels, roads, water and route are illustrative.
