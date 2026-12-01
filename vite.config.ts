import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * The deployed app is served under /sms/ on its host, so built asset URLs and
 * the router's basename carry that prefix. `vite dev` stays at the root, which
 * keeps local links (TELNYX_COMPLIANCE_APP_URL=http://localhost:5174) working.
 */
const DEPLOYED_BASE = '/sms/';

/**
 * Remote backends (QA, UAT) do not list localhost in their CORS origins. Under
 * `vite dev` only, an absolute VITE_API_BASE_URL is served through this origin:
 * the app sees just the pathname, and the dev server forwards it to the real
 * host. Builds and `vite preview` keep the literal .env value.
 */
const toDevProxyBase = (absoluteUrl?: string) => {
  if (!absoluteUrl) return null;
  try {
    const { origin, pathname } = new URL(absoluteUrl);
    const path = pathname.replace(/\/+$/, '');
    return path ? { origin, path } : null;
  } catch {
    return null;
  }
};

export default defineConfig(({ mode, command, isPreview }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  const api =
    command === 'serve' && !isPreview
      ? toDevProxyBase(env.VITE_API_BASE_URL)
      : null;

  return {
    base: command === 'build' || isPreview ? DEPLOYED_BASE : '/',
    plugins: [react()],
    server: {
      port: 5174,
      proxy: api
        ? {
            [api.path]: {
              target: api.origin,
              changeOrigin: true,
              secure: false,
            },
          }
        : undefined,
    },
    define: api
      ? { 'import.meta.env.VITE_API_BASE_URL': JSON.stringify(api.path) }
      : undefined,
  };
});
