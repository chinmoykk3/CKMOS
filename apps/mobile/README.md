# CKMOS Mobile App (`apps/mobile`)

**Expo / React Native** mobile app for **students, faculty, and HODs**, styled with the Editorial Tech Wrapped token palette (`#F7F7F3` ivory, `#171918` ink, `#168344` green, `#D0EBDD` mint, `#F1DE56` yellow, `#E5E2D9` grey).

## Implemented Screens
- **`src/screens/LoginScreen.tsx`** — Separate **Student** and **Faculty / HOD** sign-in tabs hitting `POST /api/v1/auth/session` with a configurable API base URL (dev demo/password flow).
- **`src/screens/HomeScreen.tsx`** — Role-scoped home dashboard:
  - **Student:** profile summary, fee invoices formatted in integer-paise INR (`₹`), and **published-only** exam results.
  - **Faculty:** assigned subjects (`FacultyAssignment`) and recent attendance sessions.
  - **HOD:** department faculty assignments, attendance sessions, and inline **Approve / Reject** workflow approvals.
- **`src/screens/CampusScreen.tsx`** — Pocket **Campus Hub**:
  - **Digital ID Card** (`GET /api/v1/id-cards` with role color band, allotted ID, card number, department, validity date)
  - **Events & Calendar** (`GET /api/v1/events` + **one-click RSVP toggle**)
  - **LMS Assignments** (`GET /api/v1/assignments`)
  - **Library Loans** (`GET /api/v1/library/loans`, integer-paise fines)
  - **Placements** (`GET /api/v1/placements/drives`)
  - **My Grievances** (`GET /api/v1/grievances`)
- **`src/screens/TimetableScreen.tsx`** — Grouped weekly schedule (`GET /api/v1/staff/timetable`) with pull-to-refresh.
- **`src/screens/AlertsScreen.tsx`** — In-app notices (`GET /api/v1/notifications`) with unread badge and tap-to-mark-read.
- **`src/screens/AssistantScreen.tsx`** — Permission-filtered RAG Q&A assistant (`POST /api/v1/assistant/query`) with source citations.
- **`App.tsx`** — 5-tab bottom bar (`Home`, `Campus`, `Classes`, `Alerts`, `Ask`) plus top-right **`ROLE · ME`** button opening the **Profile / Sign out** view.

## Supporting Modules
- **`src/theme.ts`** — Editorial Tech Wrapped colors, day labels, and `BigInt` paise-to-INR Indian-grouping formatter (no floating-point money).
- **`src/storage.ts`** — Loads `expo-secure-store` dynamically (Keychain / Keystore) with a volatile in-memory fallback when running without native modules (never unencrypted `AsyncStorage`).
- **`src/api.ts`** — Typed REST client over `/api/v1`.
- **`src/format.test.mjs`** — Zero-dependency `node --test` check for INR paise formatting.

## Local Setup (Simulator or Physical Phone)
`expo` and `react-native` are intentionally kept out of the root workspace lockfile so API/web checks and Docker builds stay lean. When ready to run on a device or emulator:

```bash
cd apps/mobile
npm install expo react react-native expo-secure-store
npx expo start
```

### API Base URL on Devices
- **iOS Simulator:** `http://localhost:4000/api/v1`
- **Android Emulator:** `http://10.0.2.2:4000/api/v1`
- **Physical phone (same Wi-Fi):** `http://<YOUR_LAN_IP>:4000/api/v1` (enter this in the API Base URL field on `LoginScreen`).

## Production Auth Note
Before shipping to app stores, replace the dev `/auth/session` sign-in form with system-browser **OIDC Authorization Code + PKCE (`S256`)** via `expo-auth-session` against your Keycloak realm, persisting short-lived tokens strictly in `expo-secure-store`.

## Tests
```bash
pnpm --filter @ckmos/mobile test
```
