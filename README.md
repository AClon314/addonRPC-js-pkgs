# addonRPC-js-pkgs

Umbrella workspace aggregating the `addonRPC` JavaScript/TypeScript package ecosystem as Git submodules.

## Packages

| Submodule path | Upstream repo | Role / Roadmap |
| --- | --- | --- |
| `packages/addonRPC` | `AClon314/js-rpc` *(planned rename → `addonRPC`)* | Zero-dep dual-mode RPC & Magnet Model plugin hub (`@addonrpc/addonrpc`) |
| `packages/polyterm-js` | `AClon314/polyterm-js` | Zero-dep cross-runtime terminal surface, ANSI, image, input & Fresh/xterm adapters |
| `packages/niri-layout-js` | `AClon314/niri-layout` *(planned split → `pipe-layout` + `layer-layout`)* | Spatial scrolling tiled layout + stack layer manager |

## Setup

```bash
git submodule update --init --recursive
```
