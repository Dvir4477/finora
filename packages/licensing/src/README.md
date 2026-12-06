# @finora/licensing (Phase 1.5)

Offline license check: the license key is a payload signed with Ed25519 by the server
(Phase 1.5, via the payment provider's webhook). The app verifies it with the public key
(VITE_LICENSE_PUBLIC_KEY) using WebCrypto. No server call after activation.
Payload: { email hash, plan: "standard" | "pro", majorVersion: 1, issuedAt }.
