# addonRPC-js-pkgs

Umbrella workspace aggregating the `addonRPC` JavaScript/TypeScript package ecosystem as Git submodules.

## Packages

| Submodule path | Upstream repo | Role |
| --- | --- | --- |
| `packages/addonRPC` | `AClon314/addonRPC` | Zero-dep dual-mode RPC & Magnet Model plugin hub (`@addonrpc/addonrpc`) |
| `packages/layer-layout` | `AClon314/layer-layout` | Zero-dep semi-infinite auto-expanding canvas & stacked layer layout engine (`@addonrpc/layer-layout`) |
| `packages/pipe-layout` | `AClon314/pipe-layout` | Spatial scrolling tiled pipe layout built on `@addonrpc/layer-layout` |
| `packages/polyterm-js` | `AClon314/polyterm-js` | Zero-dep cross-runtime terminal surface, ANSI, image, input & Fresh/xterm adapters |

## Setup

```bash
git submodule update --init --recursive
```

## Interop Example (`addonRPC` × `layer-layout` × `pipe-layout`)

Builtin packages compose via static subpath imports + tree-shaking (`@addonrpc/layer-layout` + `PIPE_NODE_SPEC`), while external/cross-boundary plugins connect through optional zero-dep `./rpc` subpaths (`@addonrpc/layer-layout/rpc` and `@niri-layout/core/rpc`):

```bash
bun run examples/layout-addonrpc-demo.ts
bun test examples/layout-addonrpc-demo.test.ts
```
