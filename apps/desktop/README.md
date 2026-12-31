# CKMOS Desktop App (`apps/desktop`)

Online-first **Tauri v2** desktop client wrapping the CKMOS Next.js web application per [ADR-006](../../docs/adr/006-desktop-online-first.md).

## Security & Design
- **Least privilege:** `src-tauri/capabilities/default.json` grants `core:default` only — **no** local filesystem (`fs:*`), shell (`shell:*`), or process (`process:*`) access.
- **Explicit CSP:** Configured in `src-tauri/tauri.conf.json` (never `null`).
- **Online-first:** No unencrypted local student/staff database.
- **Launcher splash (`dist/index.html`):** Editorial Tech Wrapped connection launcher that lets each campus point the desktop app to their university HTTPS URL (or `http://localhost:3000` in dev) with quick links to Admin, Faculty/HOD, Student login portals, and public ID card verification.

## Windows Prerequisites (to compile the native `.exe` / `.msi` / `.dmg`)
Rust (`cargo` / `rustc`) is required to compile the native Tauri binary:

```powershell
# 1. Install Rust via winget (or https://rustup.rs)
winget install Rustlang.Rustup

# 2. Verify WebView2 (preinstalled on Windows 11) + Visual Studio C++ Build Tools
# 3. Install Tauri CLI
cargo install tauri-cli --version "^2"
```

## Run & Build Locally
```powershell
# Start web + API first (in repo root)
pnpm dev

# In a second terminal, launch the native desktop window
cd apps/desktop
cargo tauri dev

# Build production installer (.msi / .exe on Windows, .dmg on macOS, .AppImage/.deb on Linux)
cargo tauri build
```

> Before building a dedicated university installer, add your university icons in `src-tauri/icons/` (`cargo tauri icon <path-to-512x512.png>`) and set `defaultUrl` in `dist/index.html` (or update `frontendDist` to your HTTPS portal).

## Config & Security Smoke Tests
```bash
pnpm --filter @ckmos/desktop test
```
