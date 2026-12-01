import swc from "unplugin-swc";
import { defineConfig } from "vitest/config";

// Nest's dependency injection needs decorator metadata, which swc emits.
export default defineConfig({
  plugins: [
    swc.vite({
      module: { type: "es6" },
      jsc: {
        target: "es2022",
        parser: { syntax: "typescript", decorators: true },
        transform: {
          legacyDecorator: true,
          decoratorMetadata: true,
          useDefineForClassFields: false,
        },
        keepClassNames: true,
      },
    }),
  ],
  test: { setupFiles: ["tests/setup.ts"] },
});
