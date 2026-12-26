# ThuruNet | Research extension for TICT3153
## Can a local temperature trend improve five-minute heat warnings during network outages?

A grower may lose cloud access during a heat event. This study asks whether six recent measurements offer useful warning beyond simply using the current temperature. The proposed contribution is a reproducible evaluation in the ThuruNet testbed. Forecasting greenhouse conditions already has precedent. No claim of first invention is made.

## Run on Windows
From this directory with Python 3.11 or later, run:

    python -m unittest -v
    python forecast.py --out repeat01
    python forecast.py --csv measurements.csv --limit 30 --out field01

Use a fresh output folder each time. Copy measurements_template.csv to measurements.csv and enter genuine observations. The last command illustrates a test limit only. Obtain a documented crop, variety and growth-stage limit before using real observations. This offline analysis never calls a PLC, changes a set point or accesses credentials. It does not assess the existing crop recommendation model.

## Protocol to freeze before field collection
1. Record the software commit, testbed, sensor model, reference thermometer, location, units, calibration difference, uncertainty, sampling schedule, crop and chosen limit. Check clock drift. Keep the sensor position fixed and record shade and fan state separately. Use ordinary testbed observations without inducing stress.
2. Run a setup trial to check logging, then exclude it. Plan at least 12 separate evaluation days with one fixed two-hour window per day, spanning different weather. This is a practical pilot target, not a power calculation. Preselect dates and log all failures. Do not tune parameters after seeing evaluation outcomes.
3. Log one temperature each minute with an ISO timestamp such as 2026-12-26T08:00:00+05:30 and a session label such as D01. Retain the raw readings. If the clock is irregular, document preprocessing to minute bins using only past observations. Never interpolate through an outage. Split at gaps, report missing minutes and excluded segments under 11 samples. For inference aggregate segments by day first if days repeat. Ignore the automatic interval for dependent sessions.
4. Replay identical local logs on the test machine with and without Internet. Record runtime, successful forecasts and equality of predictions. The script reads files only. Testing live acquisition requires physically logging sensor availability separately. Never infer network failover from file replay.
5. For every eligible minute t, predict t+5. Persistence uses T(t). Linear trend fits a least-squares slope to t−5 through t and adds five slopes to T(t). The first five and last five minutes have no scored origin. No future sample enters either forecast.
6. Primary endpoint is session-average difference in mean absolute error, trend minus persistence, in degrees Celsius. H0 is zero mean difference. Negative favors trend. Report all sessions and paired bootstrap uncertainty (5,000 draws, seed 84). Overlapping windows are correlated. Discuss day dependence, small samples, sensor error and abrupt disturbances. If the interval includes zero, describe the comparison as inconclusive.
7. Secondary outcomes include RMSE, precision TP/(TP+FP) and recall TP/(TP+FN). Mark zero denominators undefined. A positive means temperature at t+5 reaches or exceeds the fixed limit. This includes ongoing heat and does not measure new event onset. Report false alerts and misses even when average error improves.

## Demonstration and limits
The included simulation combines sine waves, noise and abrupt jumps on alternating runs. At the illustrative 30 C limit, 12 runs generate 1,320 paired predictions. Mean session MAE falls from 0.814 to 0.686 C. Smooth artificial trends may favor extrapolation. The demo cannot establish real crop benefit, energy savings, hardware response or generalization across Sri Lanka. Keep field outputs separate. Retain a negative result if persistence wins.

## Other proposal objectives and evidence
| Objective | Paired experiment | Evidence to retain |
|---|---|---|
| Sinhala, Singlish and English rules | Prepare 15 equivalent intents per language. Test text, voice and blocks in counterbalanced order with consenting users. Score the intended sensor, comparison, threshold, device and action together. Include ambiguous commands requiring clarification. | Anonymous task IDs, exact match, completion time, rejected commands, errors by language. Use simulation only. |
| Modbus reliability | Compare primary-only with failover during the same scripted link interruptions in a simulator. Repeat each scenario 10 times. Include total loss, recovery, identity mismatch and uncertain write acknowledgement. | Timestamped event trace, median and p95 recovery, failure count, duplicate writes. Report unrecovered trials separately. |
| Plant recommendations | Check a fixed set of supported cultivar and growth-stage profiles against independently documented references. Include unsupported plants. | Source, range, model output, error and abstention rate. A catalogue match alone provides no validated growing limit. |
| Physical testbed | Compare sensor readings with a reference and record actual fan feedback independently of command logs. | Timestamped measurements, photos and limitations. Explicitly list any missing display, shade actuator or protocol support. |

Document deviations from the proposed Next.js/C# stack to React/Vite and FastAPI, plus any unimplemented hardware or QoS features. Obtain applicable university permissions before participant testing. Store no participant names or raw voice recordings in Git.

## Reading
Statistical Modelling of the Microclimate in a Naturally Ventilated Greenhouse, Biosystems Engineering (2005), https://www.sciencedirect.com/science/article/pii/S1537511005001625
Compare its use of environmental inputs with the single-sensor constraint here. Add related work on multilingual rules and outage recovery before making novelty claims.
