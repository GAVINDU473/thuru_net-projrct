# ThuruNet • Windows research edition

Run on one trusted Windows x64 PC for research and demonstration. This is a loopback application with its own SQLite workspace. It is not an internet deployment. No PLC, actuator, physical camera, external database, cloud sync or local pickle model is enabled by this launcher.

## Quick start

1. Install Python 3.12 x64 with the Windows py launcher. Extract the ZIP fully into a short, writable folder outside your working repository. Avoid synced folders. Do not run the scripts inside the ZIP.
2. The ZIP includes the React build. For a source checkout only, install Node 24 and run BUILD_RESEARCH.bat before setup.
3. Double-click SETUP_RESEARCH.bat once. Internet access is needed for Python packages. Wait for “Release smoke checks passed”. The temporary smoke account is deleted.
4. Run START_RESEARCH.bat, leave the console open, then visit http://127.0.0.1:8767 in Chrome or Edge. Health check at /healthz. Stop with Ctrl+C. If the port is busy, run .\START_RESEARCH.bat --port 8768 from PowerShell and use that port instead.
5. Create a new local account with an eight-character or longer unique password. Add a greenhouse, e.g. Strawberry. PLC offline is expected here. Sessions expire on server restart. Existing production accounts and records stay in the original installation.
6. Visit Reports → Research Analytics. Scroll to Voice recognition study and Sensor health. Management → Digital Twin is simulated. Use Management → Voice AI for ordinary chat.

## Optional recognition

Start with a Browser language or typed input. Browser speech may contact its provider. Only use recordings with consent. The Gemini Auto mode requires the audio option. In PowerShell start the edition with .\START_RESEARCH.bat --audio after setting GEMINI_API_KEY and GEMINI_MODEL in the process or in a private .env beside the launcher. Use the model that worked in your earlier test. Never commit, share or package .env. The health flag checks configuration only. Review recordings before uploading. API charges and provider policies may apply. The release launcher keeps the general Gemini chat and disease services disabled. Automatic mixed transcription does not prove that the intent parser supports every phrase.

## Research procedure

- Use consented speakers. Give each a pseudonym, use the same fixed phrase list per language and record equal numbers of trials per engine. Counterbalance order. Note room, accent, browser version, device, model, test date and noise in a separate log. Each trial is a new utterance. Do not compare these results as identical waveform replays.
- Select Sinhala, English or Mixed and set the reference before speaking. Transcripts go only to the scorer in study mode. Export CSV before changing the tab, greenhouse or account. The export contains raw text. Store it privately and screen it before sharing.
- Exact match uses lowercase NFC, removes joiners and most punctuation, collapses whitespace and preserves decimals. WER uses whitespace tokens. CER uses Unicode code points including normalized spaces. Both sum Levenshtein distances and divide by total reference length per group. Insertions can raise error above 100%. Recorded failures count as empty transcripts. Discarded clips and pre-recording failures are excluded. Report technical failures separately. Trial labels are selected manually. These are transcription measures, not intent or actuation accuracy.
- Temperature screening compares the last stored sample with the median of the prior eight complete readings. A jump exceeds max(2 °C, 3 × 1.4826 × MAD). Nine equal values trigger inspection. History can be stale or irregularly spaced. Crop advice needs online readings and a matched reference profile. These are screening rules. Validate thresholds locally.
- Network maintenance displays a simple next-operation non-acknowledgement estimate (failures + 1) / 10 over the previous eight operations. Rolling Brier score averages squared probability errors on later operations. A 30% inspection prompt is exploratory. It is not a prediction of mechanical lifetime. Keep synthetic and field results separate. A trained maintenance model requires labeled equipment failures.
- Compare field forecasts against persistence on later, held-out sessions. Do not claim real energy savings from the Digital Twin or speech accuracy from text fixtures.

## Data and recovery

Run BACKUP_RESEARCH.bat to create an integrity-checked database snapshot in %LOCALAPPDATA%\ThuruNetResearch\backups. Backups contain private records. The database backup excludes recordings, CSV exports, camera files and secrets. To recover, stop the app, preserve the current data folder separately and copy the chosen snapshot into a clean %LOCALAPPDATA%\ThuruNetResearch folder as thurunet_production.db. Keep old SQLite journal, WAL and SHM files away from the restored database. Never overwrite your production database.

## Repeat checks from a source checkout

Run npm ci inside frontend and build with VITE_API_BASE_URL=same-origin. Use Python 3.12 with deploy/requirements.txt. Run these from the project root.

    python -m unittest discover -s tests
    python -m unittest discover -s research
    python -m unittest hybrid.test_sync hybrid.test_pilot
    python -m research.voice_check
    node --test "frontend/src/components/*.test.mjs"
    python deploy/local.py --smoke
    python deploy/package_release.py

The ZIP is a runtime bundle. Source and research fixtures remain on the release branch. Test the Windows launcher and microphone on the target machine. Keep this edition on loopback. Public hosting requires a separate environment and review of authentication, access controls, HTTPS, storage, backup, data consent and network isolation.
