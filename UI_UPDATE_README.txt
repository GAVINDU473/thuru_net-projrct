THURNET V2.1 — FRONTEND UI PATCH

1. Stop the running frontend (Ctrl+C in the Vite terminal).
2. Back up your existing project folder or the four changed files.
3. Extract this ZIP. Copy its agrivoice-ui folder INTO your current ThurNet_V2_Update folder, allowing Windows to merge folders and replace the four files. Do not delete the existing agrivoice-ui folder.
4. Start again using START_WINDOWS.bat (stop old backend too before running both servers), or run npm run dev from agrivoice-ui if the backend is already running.
5. Open http://localhost:5173 and refresh with Ctrl+F5. If already logged in, sign out to see the new login.

Changes: redesigned responsive login/register, English and Sinhala only, icon-only light/dark switch, saved language/theme, password visibility, clearer navigation and compact non-dashboard header.
The same preferences are available in onboarding, main header and settings. Existing authentication, API endpoints and backend/database/firmware are unchanged. No new npm dependencies.

Limitations: existing translated labels follow the selected language; legacy English-only component labels and server messages have not all been translated. Full browser build/visual and hardware tests have not been performed. JSX syntax checks passed.
