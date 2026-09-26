/// <reference types="vite/client" />

import type { NoxBridge } from "./config/types";

declare global {
  interface Window {
    nox?: NoxBridge;
  }
}

export {};
