/**
 * Integração com o Google Drive.
 *
 * - Login com Google Identity Services (token client), escopo drive.file:
 *   o app só enxerga os arquivos que a pessoa escolher no Picker.
 * - O token de acesso fica só em memória (nunca em localStorage/IndexedDB).
 * - O Google Picker mostra apenas EPUBs; o arquivo é baixado com files.get?alt=media.
 */

const CLIENT_ID = (import.meta.env.VITE_GOOGLE_CLIENT_ID ?? "").trim();
const API_KEY = (import.meta.env.VITE_GOOGLE_API_KEY ?? "").trim();
/** Número do projeto no Google Cloud; por padrão vem do início do Client ID. */
const APP_ID = (import.meta.env.VITE_GOOGLE_APP_ID ?? "").trim() || CLIENT_ID.split("-")[0] || "";

const SCOPE = "https://www.googleapis.com/auth/drive.file";
const EPUB_MIME = "application/epub+zip";
const GIS_SRC = "https://accounts.google.com/gsi/client";
const GAPI_SRC = "https://apis.google.com/js/api.js";

export const driveEnabled = Boolean(CLIENT_ID && API_KEY);

export type DriveFile = { id: string; name: string; modifiedTime: string; size?: string; mimeType: string };

/* ---- Tipos mínimos das bibliotecas do Google (evita dependências extras) ---- */
type TokenResponse = { access_token?: string; expires_in?: number | string; error?: string; error_description?: string };
type TokenClient = {
  callback: (response: TokenResponse) => void;
  error_callback?: (error: { type?: string; message?: string }) => void;
  requestAccessToken: (overrides?: { prompt?: string }) => void;
};
type PickerDoc = { id: string; name?: string; mimeType?: string };
type PickerResponse = { action: string; docs?: PickerDoc[] };
type PickerApi = {
  Action: { PICKED: string; CANCEL: string };
  ViewId: { DOCS: string };
  DocsViewMode: { LIST: string };
  Feature: { NAV_HIDDEN: string };
  DocsView: new (viewId?: string) => {
    setMimeTypes: (types: string) => unknown;
    setIncludeFolders: (value: boolean) => unknown;
    setSelectFolderEnabled: (value: boolean) => unknown;
    setMode: (mode: string) => unknown;
  };
  PickerBuilder: new () => PickerBuilder;
};
type PickerBuilder = {
  addView: (view: unknown) => PickerBuilder;
  setOAuthToken: (token: string) => PickerBuilder;
  setDeveloperKey: (key: string) => PickerBuilder;
  setAppId: (id: string) => PickerBuilder;
  setLocale: (locale: string) => PickerBuilder;
  setTitle: (title: string) => PickerBuilder;
  setOrigin: (origin: string) => PickerBuilder;
  setCallback: (callback: (response: PickerResponse) => void) => PickerBuilder;
  build: () => { setVisible: (visible: boolean) => void };
};
type GoogleGlobal = {
  accounts: {
    oauth2: {
      initTokenClient: (config: {
        client_id: string;
        scope: string;
        callback: (response: TokenResponse) => void;
        error_callback?: (error: { type?: string; message?: string }) => void;
      }) => TokenClient;
      revoke: (token: string, done?: () => void) => void;
    };
  };
  picker: PickerApi;
};
type GapiGlobal = { load: (name: string, options: { callback: () => void; onerror: () => void }) => void };

declare global {
  interface Window {
    google?: Partial<GoogleGlobal>;
    gapi?: GapiGlobal;
  }
}

/* ---- Carregamento dos scripts ---- */
const scriptPromises = new Map<string, Promise<void>>();

function loadScript(src: string): Promise<void> {
  let promise = scriptPromises.get(src);
  if (!promise) {
    promise = new Promise<void>((resolve, reject) => {
      const script = document.createElement("script");
      script.src = src;
      script.async = true;
      script.defer = true;
      script.onload = () => resolve();
      script.onerror = () => {
        scriptPromises.delete(src);
        script.remove();
        reject(new Error("Não foi possível carregar os serviços do Google. Verifique sua conexão."));
      };
      document.head.appendChild(script);
    });
    scriptPromises.set(src, promise);
  }
  return promise;
}

let pickerPromise: Promise<void> | null = null;

function loadPicker(): Promise<void> {
  pickerPromise ??= loadScript(GAPI_SRC)
    .then(() => new Promise<void>((resolve, reject) => {
      window.gapi!.load("picker", { callback: resolve, onerror: () => reject(new Error("Não foi possível carregar o seletor do Drive.")) });
    }))
    .catch((error: unknown) => {
      pickerPromise = null;
      throw error;
    });
  return pickerPromise;
}

/** Pré-carrega os scripts para que o clique abra o login sem atraso (evita bloqueio de pop-up). */
export function preloadDrive(): void {
  if (!driveEnabled) return;
  void loadScript(GIS_SRC).then(initTokenClient).catch(() => undefined);
  void loadPicker().catch(() => undefined);
}

/* ---- Token (somente em memória) ---- */
let accessToken: string | null = null;
let tokenExpiresAt = 0;
let tokenClient: TokenClient | null = null;
let pendingToken: { resolve: (token: string) => void; reject: (error: Error) => void } | null = null;

function initTokenClient(): TokenClient {
  if (tokenClient) return tokenClient;
  const oauth2 = window.google?.accounts?.oauth2;
  if (!oauth2) throw new Error("O login do Google não carregou.");
  tokenClient = oauth2.initTokenClient({
    client_id: CLIENT_ID,
    scope: SCOPE,
    callback: (response) => {
      const pending = pendingToken;
      pendingToken = null;
      if (!pending) return;
      if (response.error || !response.access_token) {
        pending.reject(new Error(response.error === "access_denied"
          ? "Acesso ao Drive não autorizado."
          : "Não foi possível entrar com o Google."));
        return;
      }
      accessToken = response.access_token;
      tokenExpiresAt = Date.now() + (Number(response.expires_in) || 3600) * 1000 - 60_000;
      pending.resolve(accessToken);
    },
    error_callback: (error) => {
      const pending = pendingToken;
      pendingToken = null;
      pending?.reject(new Error(error.type === "popup_closed"
        ? "Login cancelado."
        : error.type === "popup_failed_to_open"
          ? "O navegador bloqueou a janela de login. Permita pop-ups para este site e tente de novo."
          : "Não foi possível entrar com o Google."));
    },
  });
  return tokenClient;
}

function hasValidToken(): boolean {
  return Boolean(accessToken) && Date.now() < tokenExpiresAt;
}

async function getAccessToken(): Promise<string> {
  if (hasValidToken()) return accessToken!;
  await loadScript(GIS_SRC);
  const client = initTokenClient();
  pendingToken?.reject(new Error("Login substituído por uma nova tentativa."));
  return new Promise<string>((resolve, reject) => {
    pendingToken = { resolve, reject };
    client.requestAccessToken({ prompt: accessToken ? "" : undefined });
  });
}

export function isSignedIn(): boolean {
  return hasValidToken();
}

/** Revoga o token e o esquece. Livros já guardados continuam disponíveis. */
export function signOut(): void {
  const token = accessToken;
  accessToken = null;
  tokenExpiresAt = 0;
  if (token) window.google?.accounts?.oauth2.revoke(token);
}

/* ---- Picker ---- */
async function pickEpub(token: string): Promise<PickerDoc | null> {
  await loadPicker();
  const picker = window.google?.picker;
  if (!picker) throw new Error("O seletor do Drive não carregou.");

  return new Promise<PickerDoc | null>((resolve) => {
    const view = new picker.DocsView(picker.ViewId.DOCS);
    view.setMimeTypes(EPUB_MIME);
    view.setIncludeFolders(true);
    view.setSelectFolderEnabled(false);
    view.setMode(picker.DocsViewMode.LIST);

    const builder = new picker.PickerBuilder()
      .addView(view)
      .setOAuthToken(token)
      .setDeveloperKey(API_KEY)
      .setLocale("pt-BR")
      .setTitle("Escolha um EPUB")
      .setOrigin(window.location.origin)
      .setCallback((response) => {
        if (response.action === picker.Action.PICKED) resolve(response.docs?.[0] ?? null);
        else if (response.action === picker.Action.CANCEL) resolve(null);
      });
    if (APP_ID) builder.setAppId(APP_ID);
    builder.build().setVisible(true);
  });
}

/* ---- Drive API ---- */
async function driveFetch(url: string, token: string): Promise<Response> {
  const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (response.status === 401) {
    accessToken = null;
    tokenExpiresAt = 0;
    throw new Error("Sua sessão do Google expirou. Tente de novo.");
  }
  if (!response.ok) throw new Error("Não foi possível acessar o arquivo no Drive.");
  return response;
}

/**
 * Abre o login (se preciso) e o Picker. Devolve os metadados do arquivo escolhido
 * e uma função para baixá-lo, para que o app consulte o cache antes de baixar.
 */
export async function chooseDriveEpub(): Promise<{ file: DriveFile; download: () => Promise<File> } | null> {
  if (!driveEnabled) throw new Error("O Google Drive não está configurado neste site.");
  const token = await getAccessToken();
  const picked = await pickEpub(token);
  if (!picked) return null;

  const id = encodeURIComponent(picked.id);
  const metaResponse = await driveFetch(
    `https://www.googleapis.com/drive/v3/files/${id}?fields=id,name,mimeType,modifiedTime,size&supportsAllDrives=true`,
    token,
  );
  const file = await metaResponse.json() as DriveFile;

  return {
    file,
    download: async () => {
      const response = await driveFetch(
        `https://www.googleapis.com/drive/v3/files/${id}?alt=media&supportsAllDrives=true`,
        token,
      );
      const blob = await response.blob();
      const name = /\.epub$/i.test(file.name) ? file.name : `${file.name}.epub`;
      return new File([blob], name, { type: EPUB_MIME });
    },
  };
}
