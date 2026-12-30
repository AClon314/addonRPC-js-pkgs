import { describe, expect, test } from "bun:test";
import { runLayoutInteropDemo } from "./layout-addonrpc-demo.ts";

describe("3-package addonRPC × layer-layout × pipe-layout interop", () => {
  test("full interop lifecycle in strict direct mode", async () => {
    const summary = await runLayoutInteropDemo({ loopbackCodec: "direct", quiet: true });

    expect(summary.initialNodeTypes).toEqual([{ kind: "pipe", label: "Pipe Tiling" }]);
    expect(summary.stageLayerCountAfterAdd).toBeGreaterThanOrEqual(2);
    expect(summary.pipeStageSyncedLayerCount).toBe(summary.stageLayerCountAfterAdd);
    expect(summary.pipeCount).toBeGreaterThanOrEqual(1);
    expect(summary.pipeFlowAfterToggle).toBe("tabs");
    expect(summary.strictFreezeCaught).toBe(true);
    expect(summary.remoteAuditSummary).toEqual({
      observedCount: 1,
      lastMethod: "recordLayoutMilestone",
    });
    expect(summary.nodeTypesAfterPipeUnmount).toEqual([]);
    expect(summary.nodeTypesAfterPipeRemount).toEqual([{ kind: "pipe", label: "Pipe Tiling" }]);
    expect(summary.sealedBlockedMount).toBe(true);
    expect(summary.wildcardEvents.some((e) => e.source === "layer.stage" && e.event === "changed")).toBe(
      true,
    );
    expect(summary.wildcardEvents.some((e) => e.source === "pipe.layout" && e.event === "changed")).toBe(
      true,
    );
    expect(summary.traceCount).toBeGreaterThan(10);
  });

  test("full interop lifecycle in strict json loopback mode (dual-mode parity)", async () => {
    const summary = await runLayoutInteropDemo({ loopbackCodec: "json", quiet: true });

    expect(summary.initialNodeTypes).toEqual([{ kind: "pipe", label: "Pipe Tiling" }]);
    expect(summary.pipeStageSyncedLayerCount).toBe(summary.stageLayerCountAfterAdd);
    expect(summary.pipeFlowAfterToggle).toBe("tabs");
    expect(summary.strictFreezeCaught).toBe(true);
    expect(summary.remoteAuditSummary).toEqual({
      observedCount: 1,
      lastMethod: "recordLayoutMilestone",
    });
    expect(summary.nodeTypesAfterPipeUnmount).toEqual([]);
    expect(summary.nodeTypesAfterPipeRemount).toEqual([{ kind: "pipe", label: "Pipe Tiling" }]);
    expect(summary.sealedBlockedMount).toBe(true);
  });

  test("tree-shaking: core main entries do not pull in ./rpc plugin code", async () => {
    const layerMain = await Bun.build({
      entrypoints: [new URL("../packages/layer-layout/src/index.ts", import.meta.url).pathname],
      minify: true,
      target: "browser",
    });
    expect(layerMain.success).toBe(true);
    const layerText = await layerMain.outputs[0]!.text();
    expect(layerText).not.toContain("layer.stage@1");
    expect(layerText).not.toContain("addonrpc.v1");

    const pipeMain = await Bun.build({
      entrypoints: [
        new URL("../packages/pipe-layout/packages/core/src/index.ts", import.meta.url).pathname,
      ],
      minify: true,
      target: "browser",
    });
    expect(pipeMain.success).toBe(true);
    const pipeText = await pipeMain.outputs[0]!.text();
    expect(pipeText).not.toContain("pipe.layout@1");
    expect(pipeText).not.toContain("addonrpc.v1");
  });
});
