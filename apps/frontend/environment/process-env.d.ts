declare global {
  namespace NodeJS {
    interface ProcessEnv {
      /** `"true"` or `"false"`, inlined into client code by `next.config.ts` from the server's `ENABLE_MOCKS`. */
      readonly ENABLE_MOCKS?: string;
    }
  }
}
