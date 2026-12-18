# EasyW2IN

[日本語](README.ja.md) | [Portal](https://kakuritu-p.github.io/W2IN-Family/)

Create your own W2IN Input panel in a browser, without coding an app from scratch. EasyW2IN lets you design the UI visually, add behavior with chain programming, preview it, and export a `.w2in` package.

- **Good for**: Users and makers who want a custom W2IN Input panel without setting up a backend or writing a full app.
- **What you get**: Browser-based editor, local project storage, preview/sandbox, and `.w2in` export with optional browser-side signing.

## Get started

- **Use it**: <https://easy.w2in.workers.dev/>
- **Status**: Public site is available; the project is under active development. Releases may be held until representative approval.
- **Requirements**: A modern web browser
- **License**: Apache License 2.0

## Overview

EasyW2IN is a static web tool (Cloudflare Workers Static Assets). Project data is managed in the browser (IndexedDB). It can export W2IN packages (`.w2in`) and handle signing in the browser.

## Key features

- **Project management**: Multiple projects in IndexedDB and project file (`.ew2in`) import/export.
- **Designer**: Vertical/Horizontal/Grid/Free containers and components including Button, Label, Slider, Switch, Text, D-Pad, and Touchpad. (Joystick/Progress/Image can be loaded for compatibility but are not in the normal add palette.)
- **Chains**: Event-driven node editor for logic, variables, waits, and loops.
- **Preview**: Runs generated HTML/CSS/JS in a sandbox iframe with a mock W2IN SDK. Preview behavior does not guarantee real W2IN Runtime behavior.
- **Export**: Build output, icons, Ed25519 signing in browser, `.w2in` package output, and self-check.

## Compatibility

| Item | Details |
| --- | --- |
| W2IN reference spec | W2IN 1.0 (`spec-v1.0` / commit `e1abd50`) |
| Package format | `specVersion` 0.1 |
| Session protocol | `protocolVersion` 1 |
| W2IN SDK in generated packages | 0.1.0 (minimal implementation for this tool) |

## Usage

1. Open the web app and create a project.
2. Design the Input UI in Designer and add behavior with Chains.
3. Run Preview to check behavior in the sandbox.
4. Export a `.w2in` package (signing handled in browser as configured).

## Security and limitations

- **Preview is not runtime parity**: Preview uses a mock W2IN SDK; test exported packages in the actual W2IN runtime.
- **Under development**: UI/project format may change. Back up important projects.
- **Local/browser data**: Project data is stored in browser storage unless exported.
- **Verification scope**: Automated Playwright smoke checks and local static serving were used in development; see docs for details.

## Related projects

- [W2IN Family portal](https://kakuritu-p.github.io/W2IN-Family/)
- [W2In](https://github.com/KAKURITU-P/W2In)
- [W2In-Pads](https://github.com/KAKURITU-P/W2In-Pads)

## Documentation and development

- Development docs: [docs/](docs/)
- Deployment notes: [docs/13-cloudflare-deployment.md](docs/13-cloudflare-deployment.md)
- Moving projects and signing keys to the new URL: [docs/14-origin-migration.md](docs/14-origin-migration.md)
- Local test: `python -m http.server 8000` then open `http://localhost:8000/`

## License and notices

Apache License 2.0. See [LICENSE](LICENSE) and [NOTICE](NOTICE).
