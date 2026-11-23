/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_APP_TITLE: string
  readonly VITE_CF_DOMAIN: string
  readonly VITE_USER_POOL_ID: string
  readonly VITE_USER_POOL_CLIENT_ID: string
  readonly VITE_AWS_REGION: string
  readonly VITE_IDP_ENABLED: string
  readonly VITE_INSIGHTS_SUGGEST_FIX_ENABLED: string
  readonly VITE_DECODER_RING_LINKS_ENABLED: string
  readonly VITE_COGNITO_DOMAIN: string
  readonly VITE_COGNITO_REDIRECT_SIGN_IN: string
  // more env variables...
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
