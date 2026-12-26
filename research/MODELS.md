# Five-minute forecast comparison

Open Reports → Research Analytics → Model comparison. The bundled benchmark uses synthetic.csv. It is separate from the linear trend replay. No training or device control occurs in the UI.

Run from the repository root in PowerShell. Use a separate environment to preserve the app dependencies.

    py -3.14 -m venv "$env:LOCALAPPDATA\ThuruModels"
    $python = "$env:LOCALAPPDATA\ThuruModels\Scripts\python.exe"
    & $python -m pip install -r research/requirements-models.txt
    & $python -m unittest discover -s research -v
    & $python research/compare_models.py --out "$env:TEMP\demo-models.json"
    & $python research/compare_models.py --csv research/measurements.csv --out "$env:TEMP\field-models.json"

Use a new output name each time. The last command requires actual data. Select the resulting JSON in Report JSON. Imported metrics are unverified. Keep field results private and retain the original CSV, code commit, environment versions and machine details for reproducibility.

Use session,timestamp,temp_c with one site, ISO timestamps containing timezone offsets and one-minute sampling. Use at least four disjoint sessions with 11 or more samples each. Keep observations from the same day together. Collect many independent days before drawing conclusions.

In time order, the first floor(0.75 × sessions) train the models. Remaining sessions are held out. Each window uses the six most recent temperatures to estimate temperature five minutes ahead. Persistence copies the last reading. The fitted linear model learns six coefficients and an intercept. Random forest averages 80 trees with at least three observations per leaf. Gradient boosting uses 80 sequential depth-two trees. Both use seed 84.

MAE and RMSE pool held-out windows, giving longer sessions more weight. R² can be negative and is undefined for constant targets. Timing is median batch inference over 11 runs after warmup. No feature extraction, training or communications time is included.

The demo has only three held-out synthetic sessions. Its ranking does not establish field performance. If tuning, use earlier sessions for rolling validation and collect a new untouched test set. Do not compare these metrics directly with the full-session trend replay.
