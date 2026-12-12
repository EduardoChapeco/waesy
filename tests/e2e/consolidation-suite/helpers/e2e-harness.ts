import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

export interface RecordedPostgrestCall {
  table: string;
  operation: "select" | "insert" | "update" | "upsert" | "delete";
  payload?: unknown;
  options?: unknown;
  filters: Array<{ method: string; args: unknown[] }>;
  throwOnError: boolean;
}

export interface RecordedRpcCall {
  fnName: string;
  params?: Record<string, unknown>;
}

export interface RecordedStorageCall {
  bucket: string;
  method: "upload" | "createSignedUrl" | "getPublicUrl" | "remove" | "download";
  args: unknown[];
}

export interface PostgrestResult<T = any> {
  data: T;
  error: any;
  count?: number | null;
}

export type TableQueryHandler = (ctx: {
  table: string;
  operation: "select" | "insert" | "update" | "upsert" | "delete";
  payload?: unknown;
  options?: unknown;
  filters: Array<{ method: string; args: unknown[] }>;
  selectArgs?: unknown[];
  singleMode: "many" | "single" | "maybeSingle";
}) => PostgrestResult | Promise<PostgrestResult>;

export type RpcHandler = (
  params?: Record<string, unknown>,
) => PostgrestResult | Promise<PostgrestResult>;

export interface SupabasePostgrestStubConfig {
  tables?: Record<string, PostgrestResult | TableQueryHandler>;
  rpcs?: Record<string, PostgrestResult | RpcHandler>;
  storage?: {
    upload?: (bucket: string, filePath: string, body: unknown, opts?: unknown) => Promise<PostgrestResult> | PostgrestResult;
    createSignedUrl?: (bucket: string, filePath: string, expiresIn: number) => Promise<PostgrestResult> | PostgrestResult;
    getPublicUrl?: (bucket: string, filePath: string) => { data: { publicUrl: string } };
    remove?: (bucket: string, paths: string[]) => Promise<PostgrestResult> | PostgrestResult;
    download?: (bucket: string, filePath: string) => Promise<PostgrestResult> | PostgrestResult;
  };
  authUser?: { id: string; email?: string; user_metadata?: Record<string, unknown>; app_metadata?: Record<string, unknown> } | null;
}

/**
 * Creates a strict `@tanstack/react-start` `createServerFn` shim.
 * Unlike permissive mocks that skip `.validator()`, this shim executes
 * Standard Schema (`~standard`), Zod (`.parse()`), or plain function validators,
 * plus any `.middleware(...)` chain before invoking `.handler(...)`.
 */
export function createE2EServerFnShim(options?: { method?: "GET" | "POST" }) {
  const method = options?.method ?? "GET";
  let validatorFn: unknown = undefined;
  let middlewares: Array<(ctx: any) => any> = [];
  let serverOptions: Record<string, unknown> | undefined = undefined;

  const runValidator = async (rawData: unknown) => {
    if (!validatorFn) return rawData;
    if (typeof validatorFn === "function") {
      return await (validatorFn as (input: unknown) => unknown)(rawData);
    }
    if (typeof validatorFn === "object" && validatorFn !== null) {
      if ("~standard" in validatorFn && (validatorFn as any)["~standard"]?.validate) {
        const res = await (validatorFn as any)["~standard"].validate(rawData);
        if (res && "issues" in res && Array.isArray(res.issues) && res.issues.length > 0) {
          throw new Error(`Validation failed: ${JSON.stringify(res.issues)}`);
        }
        return res && "value" in res && res.value !== undefined ? res.value : rawData;
      }
      if ("parse" in validatorFn && typeof (validatorFn as any).parse === "function") {
        return (validatorFn as any).parse(rawData);
      }
    }
    return rawData;
  };

  const builder: any = {
    options(opts: Record<string, unknown>) {
      serverOptions = { ...(serverOptions || {}), ...opts };
      return builder;
    },
    middleware(mws: Array<(ctx: any) => any>) {
      if (Array.isArray(mws)) {
        middlewares = [...middlewares, ...mws];
      }
      return builder;
    },
    validator(schemaOrFn: unknown) {
      validatorFn = schemaOrFn;
      return builder;
    },
    inputValidator(schemaOrFn: unknown) {
      validatorFn = schemaOrFn;
      return builder;
    },
    handler(fn: (ctx: { data: any; method: string; context: Record<string, unknown> }) => any) {
      const invoked = async (callArg?: { data?: unknown } | unknown) => {
        const hasDataWrapper =
          callArg !== null &&
          typeof callArg === "object" &&
          "data" in (callArg as Record<string, unknown>);
        const rawData = hasDataWrapper ? (callArg as { data?: unknown }).data : callArg;
        const validatedData = await runValidator(rawData);
        let context: Record<string, unknown> = {};

        for (const mw of middlewares) {
          if (typeof mw === "function") {
            const mwOut = await mw({
              data: validatedData,
              method,
              context,
              next: async (nextArg?: { context?: Record<string, unknown> }) => ({
                context: { ...context, ...(nextArg?.context || {}) },
              }),
            });
            if (mwOut && typeof mwOut === "object" && "context" in mwOut) {
              context = { ...context, ...(mwOut as any).context };
            }
          }
        }

        return await fn({ data: validatedData, method, context });
      };
      (invoked as any).__isE2EServerFn = true;
      (invoked as any).__method = method;
      return invoked;
    },
  };

  return builder;
}

export const createStrictServerFnMock = createE2EServerFnShim;

/**
 * Creates a realistic Supabase PostgREST + RPC + Storage test double.
 * - Resolves `{ data, error }` cleanly even when `error` is non-null (e.g. PGRST204).
 * - Rejects the promise ONLY when `.throwOnError()` was chained AND `error` is non-null.
 * - Records all table calls, mutations, RPC invocations, and storage operations.
 */
export function createSupabasePostgrestStub(config: SupabasePostgrestStubConfig = {}) {
  const calls: RecordedPostgrestCall[] = [];
  const mutations: RecordedPostgrestCall[] = [];
  const rpcCalls: RecordedRpcCall[] = [];
  const storageCalls: RecordedStorageCall[] = [];

  const normalizeSingleResult = (
    res: PostgrestResult,
    singleMode: "many" | "single" | "maybeSingle",
  ): PostgrestResult => {
    if (singleMode === "many" || res.error != null) {
      return res;
    }
    if (Array.isArray(res.data)) {
      if (res.data.length === 1) {
        return { ...res, data: res.data[0] };
      }
      if (singleMode === "single") {
        return {
          ...res,
          data: null,
          error: {
            code: "PGRST116",
            message: "JSON object requested, multiple (or no) rows returned",
          },
        };
      }
      if (res.data.length === 0) {
        return { ...res, data: null };
      }
      return {
        ...res,
        data: null,
        error: {
          code: "PGRST116",
          message: "JSON object requested, multiple (or no) rows returned",
        },
      };
    }
    if (singleMode === "single" && res.data == null) {
      return {
        ...res,
        data: null,
        error: {
          code: "PGRST116",
          message: "JSON object requested, multiple (or no) rows returned",
        },
      };
    }
    return res;
  };

  const from = (table: string) => {
    let operation: "select" | "insert" | "update" | "upsert" | "delete" = "select";
    let payload: unknown = undefined;
    let opOptions: unknown = undefined;
    let selectArgs: unknown[] | undefined = undefined;
    let throwOnErrorFlag = false;
    const filters: Array<{ method: string; args: unknown[] }> = [];

    const execute = async (singleMode: "many" | "single" | "maybeSingle"): Promise<PostgrestResult> => {
      const record: RecordedPostgrestCall = {
        table,
        operation,
        payload,
        options: opOptions,
        filters: [...filters],
        throwOnError: throwOnErrorFlag,
      };
      calls.push(record);
      if (operation !== "select") {
        mutations.push(record);
      }

      const handler = config.tables?.[table];
      let res: PostgrestResult;
      if (typeof handler === "function") {
        res = await handler({
          table,
          operation,
          payload,
          options: opOptions,
          filters: [...filters],
          selectArgs,
          singleMode,
        });
      } else if (handler && typeof handler === "object") {
        res = { ...handler };
      } else {
        res = {
          data: singleMode === "many" ? [] : null,
          error: null,
        };
      }

      res = normalizeSingleResult(res, singleMode);

      if (throwOnErrorFlag && res.error) {
        throw res.error instanceof Error ? res.error : new Error(res.error?.message || String(res.error));
      }

      return res;
    };

    const makeTransformBuilder = (mode: "single" | "maybeSingle") => {
      const transformBuilder: any = {
        throwOnError() {
          throwOnErrorFlag = true;
          return transformBuilder;
        },
        then(onFulfilled?: (val: PostgrestResult) => any, onRejected?: (err: any) => any) {
          return execute(mode).then(onFulfilled, onRejected);
        },
        catch(onRejected?: (err: any) => any) {
          return execute(mode).catch(onRejected);
        },
        finally(onFinally?: () => void) {
          return execute(mode).finally(onFinally);
        },
      };
      return transformBuilder;
    };

    const chain: any = {
      select(...args: unknown[]) {
        selectArgs = args;
        return chain;
      },
      insert(data: unknown, opts?: unknown) {
        operation = "insert";
        payload = data;
        opOptions = opts;
        return chain;
      },
      update(data: unknown, opts?: unknown) {
        operation = "update";
        payload = data;
        opOptions = opts;
        return chain;
      },
      upsert(data: unknown, opts?: unknown) {
        operation = "upsert";
        payload = data;
        opOptions = opts;
        return chain;
      },
      delete(opts?: unknown) {
        operation = "delete";
        opOptions = opts;
        return chain;
      },
      throwOnError() {
        throwOnErrorFlag = true;
        return chain;
      },
      single() {
        return makeTransformBuilder("single");
      },
      maybeSingle() {
        return makeTransformBuilder("maybeSingle");
      },
      then(onFulfilled?: (val: PostgrestResult) => any, onRejected?: (err: any) => any) {
        return execute("many").then(onFulfilled, onRejected);
      },
      catch(onRejected?: (err: any) => any) {
        return execute("many").catch(onRejected);
      },
      finally(onFinally?: () => void) {
        return execute("many").finally(onFinally);
      },
    };

    const filterMethods = [
      "eq",
      "neq",
      "gt",
      "gte",
      "lt",
      "lte",
      "in",
      "is",
      "ilike",
      "like",
      "contains",
      "filter",
      "match",
      "or",
      "not",
      "order",
      "limit",
      "range",
      "textSearch",
    ];
    for (const method of filterMethods) {
      chain[method] = (...args: unknown[]) => {
        filters.push({ method, args });
        return chain;
      };
    }

    return chain;
  };

  const rpc = (fnName: string, params?: Record<string, unknown>) => {
    let throwOnErrorFlag = false;

    const executeRpc = async (singleMode: "many" | "single" | "maybeSingle"): Promise<PostgrestResult> => {
      rpcCalls.push({ fnName, params });
      const handler = config.rpcs?.[fnName];
      let res: PostgrestResult;
      if (typeof handler === "function") {
        res = await handler(params);
      } else if (handler && typeof handler === "object") {
        res = { ...handler };
      } else {
        res = { data: null, error: null };
      }

      res = normalizeSingleResult(res, singleMode);

      if (throwOnErrorFlag && res.error) {
        throw res.error instanceof Error ? res.error : new Error(res.error?.message || String(res.error));
      }
      return res;
    };

    const makeRpcTransformBuilder = (mode: "single" | "maybeSingle") => {
      const tb: any = {
        throwOnError() {
          throwOnErrorFlag = true;
          return tb;
        },
        then(onFulfilled?: (val: PostgrestResult) => any, onRejected?: (err: any) => any) {
          return executeRpc(mode).then(onFulfilled, onRejected);
        },
        catch(onRejected?: (err: any) => any) {
          return executeRpc(mode).catch(onRejected);
        },
        finally(onFinally?: () => void) {
          return executeRpc(mode).finally(onFinally);
        },
      };
      return tb;
    };

    const rpcChain: any = {
      throwOnError() {
        throwOnErrorFlag = true;
        return rpcChain;
      },
      single() {
        return makeRpcTransformBuilder("single");
      },
      maybeSingle() {
        return makeRpcTransformBuilder("maybeSingle");
      },
      then(onFulfilled?: (val: PostgrestResult) => any, onRejected?: (err: any) => any) {
        return executeRpc("many").then(onFulfilled, onRejected);
      },
      catch(onRejected?: (err: any) => any) {
        return executeRpc("many").catch(onRejected);
      },
      finally(onFinally?: () => void) {
        return executeRpc("many").finally(onFinally);
      },
    };

    return rpcChain;
  };

  const storage = {
    from(bucket: string) {
      return {
        async upload(filePath: string, body: unknown, opts?: unknown) {
          storageCalls.push({ bucket, method: "upload", args: [filePath, body, opts] });
          if (config.storage?.upload) {
            return await config.storage.upload(bucket, filePath, body, opts);
          }
          return { data: { path: filePath }, error: null };
        },
        async createSignedUrl(filePath: string, expiresIn: number) {
          storageCalls.push({ bucket, method: "createSignedUrl", args: [filePath, expiresIn] });
          if (config.storage?.createSignedUrl) {
            return await config.storage.createSignedUrl(bucket, filePath, expiresIn);
          }
          return {
            data: { signedUrl: `https://e2e-stub.supabase.co/storage/v1/object/sign/${bucket}/${filePath}?token=stub` },
            error: null,
          };
        },
        getPublicUrl(filePath: string) {
          storageCalls.push({ bucket, method: "getPublicUrl", args: [filePath] });
          if (config.storage?.getPublicUrl) {
            return config.storage.getPublicUrl(bucket, filePath);
          }
          return {
            data: { publicUrl: `https://e2e-stub.supabase.co/storage/v1/object/public/${bucket}/${filePath}` },
          };
        },
        async remove(paths: string[]) {
          storageCalls.push({ bucket, method: "remove", args: [paths] });
          if (config.storage?.remove) {
            return await config.storage.remove(bucket, paths);
          }
          return { data: paths.map((p) => ({ name: p })), error: null };
        },
        async download(filePath: string) {
          storageCalls.push({ bucket, method: "download", args: [filePath] });
          if (config.storage?.download) {
            return await config.storage.download(bucket, filePath);
          }
          return { data: null, error: null };
        },
      };
    },
  };

  const auth = {
    async getUser() {
      return {
        data: { user: config.authUser ?? null },
        error: null,
      };
    },
    async getSession() {
      return {
        data: {
          session: config.authUser ? { user: config.authUser, access_token: "e2e-access-token" } : null,
        },
        error: null,
      };
    },
    async refreshSession() {
      return {
        data: { user: config.authUser ?? null, session: null },
        error: null,
      };
    },
    admin: {
      async getUserById(id: string) {
        return {
          data: {
            user: config.authUser && config.authUser.id === id ? config.authUser : null,
          },
          error: null,
        };
      },
    },
  };

  return {
    from,
    rpc,
    storage,
    auth,
    calls,
    mutations,
    rpcCalls,
    storageCalls,
  };
}

/**
 * Renders a React component into static HTML markup inside Vitest `environment: "node"`.
 */
export function renderUiToMarkup<P extends Record<string, any>>(
  component: React.ComponentType<P>,
  props: P,
): string {
  return renderToStaticMarkup(React.createElement(component, props));
}

/**
 * Lightweight `@tanstack/react-router` test stub so components rendering `<Link>`
 * can execute inside `renderToStaticMarkup` in Node without `<RouterProvider>`.
 */
export function createRouterTestStub() {
  const Link = ({ to, params, search, children, className, ...rest }: any) => {
    let href = typeof to === "string" ? to : "#";
    if (params && typeof params === "object") {
      for (const [k, v] of Object.entries(params)) {
        href = href.replace(`$${k}`, encodeURIComponent(String(v ?? "")));
      }
    }
    if (search && typeof search === "object") {
      const qs = new URLSearchParams(
        Object.entries(search)
          .filter(([, v]) => v != null)
          .map(([k, v]) => [k, String(v)]),
      ).toString();
      if (qs) href = `${href}?${qs}`;
    }
    return React.createElement("a", { href, className, ...rest }, children);
  };

  return {
    Link,
    useNavigate: () => async () => {},
    useLocation: () => ({ pathname: "/", search: {}, searchStr: "", hash: "" }),
    useRouter: () => ({
      navigate: async () => {},
      invalidate: async () => {},
      state: { location: { pathname: "/" } },
    }),
    useParams: () => ({}),
    useSearch: () => ({}),
    createFileRoute: (_path: string) => (opts: any) => ({ options: opts }),
  };
}

export function resolveRepoPath(relPath: string): string {
  return path.resolve(process.cwd(), relPath);
}

export function repoFileExists(relPath: string): boolean {
  return fs.existsSync(resolveRepoPath(relPath));
}

export function readRepoFile(relPath: string): string {
  return fs.readFileSync(resolveRepoPath(relPath), "utf8");
}

export function listRepoFiles(relDir: string, predicate?: (fileName: string) => boolean): string[] {
  const absDir = resolveRepoPath(relDir);
  if (!fs.existsSync(absDir)) return [];
  const entries = fs.readdirSync(absDir, { withFileTypes: true });
  const results: string[] = [];
  for (const entry of entries) {
    const rel = path.posix.join(relDir.replace(/\\/g, "/"), entry.name);
    if (entry.isDirectory()) {
      results.push(...listRepoFiles(rel, predicate));
    } else if (entry.isFile()) {
      if (!predicate || predicate(entry.name)) {
        results.push(rel);
      }
    }
  }
  return results.sort();
}

export function getWorkerBundleStats(relWorkerPath = "dist/_worker.js/index.js") {
  const abs = resolveRepoPath(relWorkerPath);
  if (!fs.existsSync(abs)) {
    return {
      exists: false,
      path: abs,
      rawBytes: 0,
      rawMb: 0,
      gzipBytes: 0,
      gzipMb: 0,
    };
  }
  const buf = fs.readFileSync(abs);
  const gz = zlib.gzipSync(buf, { level: 6 });
  return {
    exists: true,
    path: abs,
    rawBytes: buf.byteLength,
    rawMb: Number((buf.byteLength / (1024 * 1024)).toFixed(4)),
    gzipBytes: gz.byteLength,
    gzipMb: Number((gz.byteLength / (1024 * 1024)).toFixed(4)),
  };
}
