# CKMOS Mobile App (`apps/mobile`)

Starter **Expo / React Native** shell styled with the Editorial Tech Wrapped token palette (`#F7F7F3` ivory, `#171918` ink, `#D0EBDD` mint, `#F1DE56` yellow).

## Scope
Focused on high-frequency student and faculty workflows:
- Home summary
- Weekly timetable (`GET /api/v1/staff/timetable`)
- Notices & push alerts (`GET /api/v1/notifications`)
- Fee status & approvals (next)

## Local setup (when ready to run on a simulator or phone)
```bash
cd apps/mobile
npm install expo react react-native expo-secure-store
npx expo start
```

> Auth requirement: use system-browser OIDC Authorization Code + PKCE with `expo-secure-store` for token persistence — never store secrets or unencrypted institutional records on device.
