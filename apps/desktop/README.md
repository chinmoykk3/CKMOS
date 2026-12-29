# CKMOS Desktop Shell (`apps/desktop`)

Online-first **Tauri v2** shell wrapping the CKMOS Next.js web application per [ADR-006](../../docs/adr/006-desktop-online-first.md).

- Zero privileged local filesystem or shell permissions (`capabilities/default.json` grants `core:default` only).
- No unencrypted local student/staff database.
- Set `frontendDist` in `src-tauri/tauri.conf.json` to each university's HTTPS URL when packaging a dedicated desktop build (e.g., `https://erp.university.edu`).

## Prerequisites
- Rust toolchain (`rustup`)
- Windows: WebView2 Runtime (preinstalled on Windows 11) + Visual Studio Build Tools
- Tauri CLI: `cargo install tauri-cli` (or `@tauri-apps/cli`)

## Run locally
1. Start the web app (`pnpm dev`).
2. Run `cargo tauri dev` inside `apps/desktop`.
