import { defineConfig } from "vitest/config";
export default defineConfig({ test: { include: ["tests/**/*.test.ts"], environment: "node", env: { APP_SECRET: "test-secret-test-secret-test-secret-1234", PUBLIC_URL: "http://localhost:4130", FEATURED_MEMORIAL: "", ELEVENLABS_API_KEY: "test" } } });
