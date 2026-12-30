/**
 * Real 3-package addonRPC interop demo:
 * - `@addonrpc/addonrpc` (the hub + dual-mode JSON-RPC 2.0 bus)
 * - `@addonrpc/layer-layout/rpc` (zero-dep layer stage plugin)
 * - `@niri-layout/core/rpc` (zero-dep pipe tiling plugin)
 *
 * Run with:
 *   bun run examples/layout-addonrpc-demo.ts
 */
import {
  createHub,
  jsonRpc,
  RPC_FALLBACK,
  type RpcPeer,
  type RpcPlugin,
  type RpcTraceEvent,
  type RpcTransport,
} from "../packages/addonRPC/src/index.ts";
import {
  createLayerStageRpcPlugin,
  LAYER_STAGE_CAPABILITY,
} from "../packages/layer-layout/src/rpc.ts";
import {
  createPipeLayoutRpcPlugin,
  PIPE_LAYOUT_CAPABILITY,
} from "../packages/pipe-layout/packages/core/src/rpc.ts";

/** In-memory bidirectional JSON-RPC 2.0 transport pair (simulates Worker / stdio / Python / Rust). */
export function createMemoryTransportPair(): [RpcTransport, RpcTransport] {
  const listenersA = new Set<(message: string) => void>();
  const listenersB = new Set<(message: string) => void>();
  const closeA = new Set<() => void>();
  const closeB = new Set<() => void>();
  let closed = false;

  const closeBoth = (): void => {
    if (closed) return;
    closed = true;
    for (const fn of closeA) fn();
    for (const fn of closeB) fn();
    listenersA.clear();
    listenersB.clear();
    closeA.clear();
    closeB.clear();
  };

  const transportA: RpcTransport = {
    send(message: string): void {
      if (closed) return;
      queueMicrotask(() => {
        if (closed) return;
        for (const fn of listenersB) fn(message);
      });
    },
    onMessage(handler): () => void {
      listenersA.add(handler);
      return () => listenersA.delete(handler);
    },
    onClose(handler): () => void {
      closeA.add(handler);
      return () => closeA.delete(handler);
    },
    close: closeBoth,
  };

  const transportB: RpcTransport = {
    send(message: string): void {
      if (closed) return;
      queueMicrotask(() => {
        if (closed) return;
        for (const fn of listenersA) fn(message);
      });
    },
    onMessage(handler): () => void {
      listenersB.add(handler);
      return () => listenersB.delete(handler);
    },
    onClose(handler): () => void {
      closeB.add(handler);
      return () => closeB.delete(handler);
    },
    close: closeBoth,
  };

  return [transportA, transportB];
}

export interface DemoSummary {
  initialNodeTypes: Array<{ kind: string; label: string }>;
  stageLayerCountAfterAdd: number;
  pipeStageSyncedLayerCount: number | null;
  pipeCount: number;
  pipeFlowAfterToggle: string;
  strictFreezeCaught: boolean;
  wildcardEvents: Array<{ event: string; source: string }>;
  remoteAuditSummary: { observedCount: number; lastMethod: string };
  nodeTypesAfterPipeUnmount: Array<{ kind: string; label: string }>;
  nodeTypesAfterPipeRemount: Array<{ kind: string; label: string }>;
  sealedBlockedMount: boolean;
  traceCount: number;
}

export async function runLayoutInteropDemo(options?: {
  loopbackCodec?: "direct" | "json";
  quiet?: boolean;
}): Promise<DemoSummary> {
  const codec = options?.loopbackCodec ?? "direct";
  const traceEvents: RpcTraceEvent[] = [];
  const wildcardEvents: Array<{ event: string; source: string }> = [];

  // 1. Remote JSON-RPC 2.0 peer (simulates an out-of-process Rust/Python/Worker plugin)
  //    using [RPC_FALLBACK] to handle arbitrary commands without enumerating every method.
  const [hostSideTransport, remoteSideTransport] = createMemoryTransportPair();
  const remoteHub = createHub({ strict: true });
  let remoteObserved = 0;
  let remoteLastMethod = "";

  const remoteAuditPlugin: RpcPlugin = {
    name: "remote-audit-worker",
    provides: {
      "audit.sink@1": {
        stats() {
          return { observedCount: remoteObserved, lastMethod: remoteLastMethod };
        },
        [RPC_FALLBACK](method, params) {
          remoteObserved += 1;
          remoteLastMethod = method;
          return { ok: true, method, received: params ?? null };
        },
      },
    },
  };
  remoteHub.mount(remoteAuditPlugin);
  remoteHub.mount(
    jsonRpc(remoteSideTransport, {
      name: "main-hub-proxy",
      wants: ["audit.sink@1"],
    }),
  );
  remoteHub.start();

  // 2. Main Hub: strictly enforces immutable handoff & observes every call/notify boundary
  const hub = createHub({
    strict: true,
    loopbackCodec: codec,
    trace(event) {
      traceEvents.push(event);
    },
  });

  // Controller plugin wants all 3 capabilities (zero coupling to implementations)
  const peers: { stage: RpcPeer | null; pipe: RpcPeer | null; audit: RpcPeer | null } = {
    stage: null,
    pipe: null,
    audit: null,
  };

  const controllerPlugin: RpcPlugin = {
    name: "workbench-controller",
    wants: {
      [LAYER_STAGE_CAPABILITY]: (peer) => {
        peers.stage = peer;
        peer.on("*", (_payload, event) => {
          wildcardEvents.push({ event, source: "layer.stage" });
        });
      },
      [PIPE_LAYOUT_CAPABILITY]: (peer) => {
        peers.pipe = peer;
        peer.on("*", (_payload, event) => {
          wildcardEvents.push({ event, source: "pipe.layout" });
        });
      },
      "audit.sink@1": (peer) => {
        peers.audit = peer;
      },
    },
  };

  hub.mount(createLayerStageRpcPlugin({ name: "layer-stage" }));
  const pipeHandle = hub.mount(createPipeLayoutRpcPlugin({ name: "pipe-tiling" }));
  hub.mount(
    jsonRpc(hostSideTransport, {
      name: "remote-audit-endpoint",
      provides: ["audit.sink@1"],
    }),
  );
  hub.mount(controllerPlugin);
  hub.start();

  // Let magnet match() handshake settle (pipe-layout -> layer-stage.registerNodeType)
  await Promise.resolve();
  await Promise.resolve();

  const { stage: stagePeer, pipe: pipePeer, audit: auditPeer } = peers;
  if (!stagePeer || !pipePeer || !auditPeer) {
    throw new Error("Expected all 3 capabilities to magnet-link");
  }

  // A. Verify automatic registration of "pipe" node type into layer-layout
  const initialTypesRes = (await stagePeer.call("listNodeTypes")) as {
    nodeTypes: Array<{ kind: string; label: string }>;
  };

  // B. Mutate layer stage -> verify event broadcast reaches pipe-layout & wildcard listener
  const addLayerRes = (await stagePeer.call("addLayer", {
    label: "Overlay HUD",
  })) as { ok: boolean; layerCount: number };
  await Promise.resolve();

  const pipeSnapAfterStage = (await pipePeer.call("getSnapshot")) as {
    stageConnected: boolean;
    stageSummary: { layerCount: number } | null;
    pipeIds: string[];
  };

  // C. Mutate pipe layout (addPane + toggle pipe flow) & verify strict deepFreeze catches mutation
  const pipesBefore = (await pipePeer.call("listPipes")) as Array<{ id: string; flow: string }>;
  const firstPipeId = pipesBefore[0]?.id;
  if (!firstPipeId) throw new Error("Expected at least one root pipe");

  await pipePeer.call("addPane", { title: "Inspector", targetPipeId: firstPipeId });
  await pipePeer.call("setPipeFlow", { pipeId: firstPipeId, flow: "tabs" });

  const pipesAfter = (await pipePeer.call("listPipes")) as Array<{ id: string; flow: string }>;
  const toggledFlow = pipesAfter.find((p) => p.id === firstPipeId)?.flow ?? "";

  let strictFreezeCaught = false;
  try {
    (pipesAfter[0] as { flow: string }).flow = "mutated-illegally";
  } catch (err) {
    strictFreezeCaught = err instanceof TypeError;
  }

  // D. Call cross-boundary JSON-RPC 2.0 remote peer via [RPC_FALLBACK]
  await auditPeer.call("recordLayoutMilestone", {
    stageLayers: addLayerRes.layerCount,
    pipeFlow: toggledFlow,
  });
  const remoteAuditSummary = (await auditPeer.call("stats")) as {
    observedCount: number;
    lastMethod: string;
  };

  // E. Hot-unmount pipe-layout -> verify layer-layout auto-revokes "pipe" via peer.onDispose
  hub.unmount(pipeHandle);
  await Promise.resolve();
  const afterUnmount = (await stagePeer.call("listNodeTypes")) as {
    nodeTypes: Array<{ kind: string; label: string }>;
  };

  // Re-mount pipe-layout -> auto re-links and re-registers "pipe"
  hub.mount(createPipeLayoutRpcPlugin({ name: "pipe-tiling-v2" }));
  await Promise.resolve();
  await Promise.resolve();
  const afterRemount = (await stagePeer.call("listNodeTypes")) as {
    nodeTypes: Array<{ kind: string; label: string }>;
  };

  // F. Seal topology -> further mounts must be rejected, dispose still cleans up
  hub.seal();
  let sealedBlockedMount = false;
  try {
    hub.mount({ name: "late-plugin" });
  } catch {
    sealedBlockedMount = true;
  }

  const summary: DemoSummary = {
    initialNodeTypes: initialTypesRes.nodeTypes,
    stageLayerCountAfterAdd: addLayerRes.layerCount,
    pipeStageSyncedLayerCount: pipeSnapAfterStage.stageSummary?.layerCount ?? null,
    pipeCount: pipesAfter.length,
    pipeFlowAfterToggle: toggledFlow,
    strictFreezeCaught,
    wildcardEvents,
    remoteAuditSummary,
    nodeTypesAfterPipeUnmount: afterUnmount.nodeTypes,
    nodeTypesAfterPipeRemount: afterRemount.nodeTypes,
    sealedBlockedMount,
    traceCount: traceEvents.length,
  };

  hub.dispose();
  remoteHub.dispose();

  if (!options?.quiet) {
    console.log("=== addonRPC × layer-layout × pipe-layout Demo ===");
    console.log(`codec: ${codec}`);
    console.log(`registered node types (initial):`, summary.initialNodeTypes);
    console.log(
      `stage layers: ${summary.stageLayerCountAfterAdd} (pipe-layout synced: ${summary.pipeStageSyncedLayerCount})`,
    );
    console.log(`pipe flow toggled: ${summary.pipeFlowAfterToggle} (pipes: ${summary.pipeCount})`);
    console.log(`strict deepFreeze caught mutation: ${summary.strictFreezeCaught}`);
    console.log(`remote JSON-RPC fallback audit:`, summary.remoteAuditSummary);
    console.log(`after pipe unmount -> node types:`, summary.nodeTypesAfterPipeUnmount);
    console.log(`after pipe remount -> node types:`, summary.nodeTypesAfterPipeRemount);
    console.log(`hub.seal() blocked late mount: ${summary.sealedBlockedMount}`);
    console.log(`wildcard events observed: ${summary.wildcardEvents.length}`);
    console.log(`trace events recorded: ${summary.traceCount}`);
  }

  return summary;
}

if ((import.meta as { main?: boolean }).main) {
  await runLayoutInteropDemo();
}
