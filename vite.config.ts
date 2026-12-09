/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// 离线单文件产物（scripts/build-share.mjs）不能带异步 chunk：data-URL 文档取不到兄弟文件，
// 因此这一步把 dynamic import 全部折进入口 chunk，再由 build-share.mjs 内联成一个 HTML。
// 本仓库没有 @types/node，用 globalThis 取 CLI 参数（vite 由 node 启动，运行期一定有）。
const cliArgs = (globalThis as unknown as { process?: { argv?: string[] } }).process?.argv ?? [];
const shareBuild = cliArgs.some((arg) => arg.includes(".tmp/share-build"));

export default defineConfig({
  plugins: [react()],
  build: shareBuild
    ? { cssCodeSplit: false, rollupOptions: { output: { inlineDynamicImports: true } } }
    : {
        // The app ships three + R3F + the Rapier wasm next to its own code, so a
        // single 6 MB chunk re-downloads every engine upgrade in full. Splitting
        // the vendors keeps the app chunk small and cacheable on its own.
        // three is one 1.08 MB vendor chunk and cannot be split usefully; rapier
        // is 4.3 MB but lazy, so it never sits on the critical path. Anything
        // eager above this number is a regression worth looking at.
        chunkSizeWarningLimit: 1200,
        rollupOptions: {
          output: {
            manualChunks: (id: string) => {
              if (id.includes("node_modules")) {
                if (id.includes("@dimforge")) return "rapier";
                if (id.includes("three")) return "three";
                if (id.includes("@react-three")) return "r3f";
                if (id.includes("react") || id.includes("scheduler")) return "react";
              }
              return undefined;
            },
          },
        },
      },
  server: {
    // Editor temp directories wedged the file watcher with EBUSY on this host.
    watch: { ignored: ["**/.*.tmpdir/**", "**/*.tmp"] }
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"]
  }
});
