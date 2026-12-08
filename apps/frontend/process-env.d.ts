// Deliberately not a module (no imports or exports), so this augments the global `NodeJS.ProcessEnv` directly
declare namespace NodeJS {
  interface ProcessEnv {
    /** `"true"` or `"false"`, inlined into client code by `next.config.ts` from the server's `ENABLE_MOCKS`. */
    readonly ENABLE_MOCKS?: string;
  }
}
