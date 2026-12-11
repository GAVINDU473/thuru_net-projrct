# ThurNet V2.3 — crop suggestions and flexible greenhouse layout

This cumulative V2.0–V2.3 update targets GitHub commit ed2a64d0063b4a16c7a512e0af3a67cb4f742562. Apply it to the project root, where `main.py` and `agrivoice-ui` are located. Commit/back up your current work and stop the servers before updating. Back up your SQLite database. Do not overwrite your `.env` or database. Run `git apply --check` first; if it fails, do not force it, reconcile with your current branch.

- Search the crop catalog in both greenhouse creation forms. Additional crop-name suggestions are not validated crop profiles. Custom crop automation remains blocked until suitable profiles are implemented and reviewed. Built-in profiles are reference estimates.
- Open Management → 2D Greenhouse Map or AI Vision, then Edit layout. Add/remove/name zones, choose Bed/Pot/Row/Tower/Other, select row and column (8×8 max), optionally assign one of the six configured camera slots. Save to SQLite. New greenhouses start with no zones; legacy scans remain in the database. Removing a zone hides it from the current map, not from historical records. Camera URLs and physical greenhouse assignment remain server-side in `.env`; a photo-only zone can accept manual uploads.
- Automatic scans only target configured camera slots of the physical greenhouse. Existing scheduler setup is still required. Map positions are configured by the user; not inferred from camera images.
- Developer credit in login, onboarding, and workspace footer.
- Expanded Git ignore rules. An already tracked secret must be removed from the index separately and rotated; ignore rules do not erase history.

Tests: Python compilation and JSX syntax checks passed. Offline tests exercised layout persistence, duplicate map position rejection, greenhouse data separation and camera assignments with mocked ownership and Modbus. No actual browser build, camera, PLC or live AI test was performed for V2.3. The GitHub base file hashes were verified; cumulative patch applicability was checked against a reconstructed base. Full integration tests are still required.
