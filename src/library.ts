import type { ParsedBook } from "./epub";

/**
 * Biblioteca local: guarda o livro já convertido (capítulos em JSON) no IndexedDB,
 * para abrir de novo sem baixar nem reprocessar o EPUB e sem precisar de login.
 *
 * Dois stores separados: "meta" (leve, usado para listar) e "content" (o livro inteiro).
 */

export type BookSource = "drive" | "local";

export type LibraryEntry = {
  /** drive:<fileId>:<modifiedTime> ou local:<nome>:<tamanho>:<lastModified> */
  key: string;
  source: BookSource;
  /** Identifica o mesmo arquivo entre versões (fileId do Drive ou nome+tamanho local). */
  sourceId: string;
  /** Chave do progresso de leitura no localStorage. */
  progressKey: string;
  title: string;
  fileName: string;
  chapterCount: number;
  addedAt: number;
  openedAt: number;
};

const DB_NAME = "ritmo-library";
const DB_VERSION = 1;
const META = "meta";
const CONTENT = "content";

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (!("indexedDB" in window)) return Promise.reject(new Error("IndexedDB indisponível."));
  dbPromise ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(META)) db.createObjectStore(META, { keyPath: "key" });
      if (!db.objectStoreNames.contains(CONTENT)) db.createObjectStore(CONTENT, { keyPath: "key" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Não foi possível abrir a biblioteca."));
  }).catch((error: unknown) => {
    dbPromise = null;
    throw error;
  });
  return dbPromise;
}

function done(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error ?? new Error("Operação cancelada."));
  });
}

function result<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function listBooks(): Promise<LibraryEntry[]> {
  const db = await openDb();
  const entries = await result(db.transaction(META).objectStore(META).getAll() as IDBRequest<LibraryEntry[]>);
  return entries.sort((a, b) => b.openedAt - a.openedAt);
}

export async function getBook(key: string): Promise<ParsedBook | null> {
  const db = await openDb();
  const record = await result(
    db.transaction(CONTENT).objectStore(CONTENT).get(key) as IDBRequest<{ key: string; book: ParsedBook } | undefined>,
  );
  return record?.book ?? null;
}

/** Salva o livro e remove versões antigas do mesmo arquivo. */
export async function saveBook(
  entry: Omit<LibraryEntry, "addedAt" | "openedAt" | "chapterCount" | "title">,
  book: ParsedBook,
): Promise<LibraryEntry> {
  const db = await openDb();
  const now = Date.now();
  const existing = await listBooks();
  const full: LibraryEntry = {
    ...entry,
    title: book.title,
    chapterCount: book.chapters.length,
    addedAt: existing.find((item) => item.key === entry.key)?.addedAt ?? now,
    openedAt: now,
  };
  const transaction = db.transaction([META, CONTENT], "readwrite");
  for (const old of existing) {
    if (old.sourceId === entry.sourceId && old.key !== entry.key) {
      transaction.objectStore(META).delete(old.key);
      transaction.objectStore(CONTENT).delete(old.key);
    }
  }
  transaction.objectStore(META).put(full);
  transaction.objectStore(CONTENT).put({ key: entry.key, book });
  await done(transaction);
  void requestPersistentStorage();
  return full;
}

export async function touchBook(key: string): Promise<void> {
  const db = await openDb();
  const transaction = db.transaction(META, "readwrite");
  const store = transaction.objectStore(META);
  const entry = await result(store.get(key) as IDBRequest<LibraryEntry | undefined>);
  if (entry) store.put({ ...entry, openedAt: Date.now() });
  await done(transaction);
}

export async function removeBook(key: string): Promise<void> {
  const db = await openDb();
  const transaction = db.transaction([META, CONTENT], "readwrite");
  transaction.objectStore(META).delete(key);
  transaction.objectStore(CONTENT).delete(key);
  await done(transaction);
}

export async function clearLibrary(): Promise<void> {
  const db = await openDb();
  const transaction = db.transaction([META, CONTENT], "readwrite");
  transaction.objectStore(META).clear();
  transaction.objectStore(CONTENT).clear();
  await done(transaction);
}

/** Pede ao navegador para não apagar a biblioteca quando faltar espaço. */
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (!navigator.storage?.persist) return false;
    if (await navigator.storage.persisted()) return true;
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}
