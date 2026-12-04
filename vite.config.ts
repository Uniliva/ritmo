import { existsSync } from "node:fs";
import { defineConfig } from "vite";
import type { Plugin } from "vite";
import react from "@vitejs/plugin-react";

const repository = process.env.GITHUB_REPOSITORY?.split("/")[1];
const hasCustomDomain = existsSync(new URL("./CNAME", import.meta.url));
const base =
  !hasCustomDomain &&
  process.env.GITHUB_ACTIONS === "true" &&
  repository &&
  !repository.endsWith(".github.io")
    ? `/${repository}/`
    : "/";

/**
 * Content Security Policy do site publicado. Libera só o próprio site e os domínios
 * do Google usados no login (Identity Services), no Picker e na API do Drive.
 * Entra apenas no build: o servidor de desenvolvimento do Vite usa scripts inline.
 */
const CSP = [
  "default-src 'self'",
  "script-src 'self' https://accounts.google.com https://apis.google.com https://www.gstatic.com",
  "style-src 'self' 'unsafe-inline' https://accounts.google.com https://www.gstatic.com",
  "img-src 'self' data: blob: https://*.googleusercontent.com https://*.gstatic.com https://*.google.com",
  "font-src 'self' https://fonts.gstatic.com",
  "connect-src 'self' https://www.googleapis.com https://content.googleapis.com https://accounts.google.com https://oauth2.googleapis.com",
  "frame-src https://accounts.google.com https://docs.google.com https://drive.google.com https://content.googleapis.com",
  "worker-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");

function contentSecurityPolicy(): Plugin {
  return {
    name: "ritmo-csp",
    apply: "build",
    transformIndexHtml: () => [
      { tag: "meta", attrs: { "http-equiv": "Content-Security-Policy", content: CSP }, injectTo: "head-prepend" },
      { tag: "meta", attrs: { name: "referrer", content: "strict-origin-when-cross-origin" }, injectTo: "head-prepend" },
    ],
  };
}

export default defineConfig({
  base,
  plugins: [react(), contentSecurityPolicy()],
});
