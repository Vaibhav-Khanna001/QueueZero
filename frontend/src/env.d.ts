interface ImportMetaEnv {
  /** Base URL of the QueueZero API, e.g. http://localhost:3000/api */
  readonly VITE_API_URL: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
