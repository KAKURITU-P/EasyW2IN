# Vendored third-party code

## @noble/ed25519 2.3.0

- Upstream: <https://github.com/paulmillr/noble-ed25519>
- Package: `@noble/ed25519@2.3.0`
- Vendored file: `noble-ed25519.js`
- Source of this file: jsDelivr ESM bundle
  (`https://cdn.jsdelivr.net/npm/@noble/ed25519@2.3.0/+esm`), which bundles the
  package's `index.js`.
- License: MIT (`noble-ed25519.LICENSE.txt`), Copyright (c) 2019 Paul Miller.
- SHA-256 of `noble-ed25519.js`:
  `bc279e60b0aedf03a536a24888657999bb070e652f36316fb5a08b4e6396e2a2`
- SHA-256 of `noble-ed25519.LICENSE.txt`:
  `394c2e6e5552e5dba202bee6390b9d6aa2754d657f5b9869e83b3d265a315501`

Why vendored: EasyW2IN must work offline and in a browser without a build step
or a CDN. Web Crypto Ed25519 support is not available in every target WebView,
so the implementation is fixed and shipped with the app.

How used: `src/lib/ed25519.js` re-exports the signing, verification, public-key
and random-key helpers. SHA-512 is provided by `crypto.subtle` in the bundle's
default configuration.

Update procedure: change the version and source together, recompute the
SHA-256 values, keep the upstream license, run the RFC 8032 tests, and record
the change in the commit message.
