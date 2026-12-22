/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Set by vercel.json: the interface is hosted without a backend */
  readonly VITE_NO_BACKEND?: string;
}
