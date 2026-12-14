/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_APP_VARIANT?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
