import { fetchImageAsBase64 } from "@/services/image-proxy.functions";

const TRANSPARENT_PIXEL_DATA_URI =
  "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";

const dataUriCache = new Map<string, string>();

function resolveAbsoluteImageUrl(rawUrl: string): string {
  const trimmed = String(rawUrl || "").trim();
  if (!trimmed) return "";
  if (trimmed.startsWith("data:") || trimmed.startsWith("blob:")) {
    return trimmed;
  }
  if (typeof window !== "undefined" && window.location?.origin) {
    try {
      return new URL(trimmed, window.location.origin).toString();
    } catch {
      return trimmed;
    }
  }
  return trimmed;
}

function isSameOriginUrl(url: string): boolean {
  if (typeof window === "undefined" || !window.location?.origin) return false;
  try {
    return new URL(url, window.location.origin).origin === window.location.origin;
  } catch {
    return false;
  }
}

async function blobToDataUri(blob: Blob): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("Falha ao ler blob da imagem"));
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<Response> {
  const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    return await fetch(url, {
      ...init,
      ...(controller ? { signal: controller.signal } : {}),
    });
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Converte qualquer URL de imagem externa ou relativa para Data URI (Base64),
 * tornando o canvas de exportação 100% imune a erros de CORS e SecurityError.
 */
export async function convertToCorsSafeDataUri(
  imageUrl: string,
  timeoutMs = 5000,
): Promise<string> {
  if (!imageUrl || typeof imageUrl !== "string") {
    return "";
  }

  const trimmed = imageUrl.trim();
  if (!trimmed) return "";

  // 1. Se já for Base64 Data URI ou Blob local, retorna imediatamente
  if (trimmed.startsWith("data:") || trimmed.startsWith("blob:")) {
    return trimmed;
  }

  const resolvedUrl = resolveAbsoluteImageUrl(trimmed);
  const cached = dataUriCache.get(resolvedUrl);
  if (cached) return cached;

  // 2. Tentativa direta pelo browser (rápido para same-origin e CDNs com Access-Control-Allow-Origin)
  try {
    const res = await fetchWithTimeout(
      resolvedUrl,
      { mode: isSameOriginUrl(resolvedUrl) ? "same-origin" : "cors" },
      timeoutMs,
    );
    if (res.ok) {
      const blob = await res.blob();
      if (blob.size > 0 && (!blob.type || blob.type.startsWith("image/"))) {
        const dataUri = await blobToDataUri(blob);
        if (dataUri.startsWith("data:")) {
          dataUriCache.set(resolvedUrl, dataUri);
          return dataUri;
        }
      }
    }
  } catch {
    // Falha silenciosa de CORS/timeout no navegador — avança para o fallback server-side
  }

  // 3. Fallback Server-Side via BFF apenas para URLs HTTP(S) absolutas
  if (/^https?:\/\//i.test(resolvedUrl)) {
    try {
      const serverResult = await Promise.race([
        fetchImageAsBase64({ data: { imageUrl: resolvedUrl } }),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), timeoutMs)),
      ]);

      if (serverResult?.success && serverResult.dataUri) {
        dataUriCache.set(resolvedUrl, serverResult.dataUri);
        return serverResult.dataUri;
      }
    } catch (serverErr) {
      console.warn("[convertToCorsSafeDataUri] Erro no fallback server-side:", serverErr);
    }
  }

  // 4. Último recurso defensivo: retorna a URL original
  return imageUrl;
}

/**
 * Garante o pré-carregamento completo da imagem em memória antes da captura pelo html2canvas
 */
export async function preloadImage(dataUri: string, timeoutMs = 4000): Promise<void> {
  if (!dataUri || typeof Image === "undefined") return;
  return new Promise((resolve) => {
    const img = new Image();
    const timer = setTimeout(resolve, timeoutMs);
    const done = () => {
      clearTimeout(timer);
      resolve();
    };
    img.crossOrigin = "anonymous";
    img.onload = done;
    img.onerror = done; // Resiliente: não trava o processo
    img.src = dataUri;
  });
}

/**
 * Força carregamento imediato (`loading="eager"`) em todas as tags `<img>` do elemento
 * — essencial para containers off-screen (`left: -10000px`) onde lazy-loading nunca dispara.
 */
export async function forceLoadElementImages(
  element: HTMLElement,
  timeoutMs = 3500,
): Promise<void> {
  if (!element || typeof window === "undefined") return;
  const imgElements = Array.from(element.querySelectorAll("img"));
  await Promise.all(
    imgElements.map(async (img) => {
      if (img.getAttribute("loading") === "lazy") {
        img.setAttribute("loading", "eager");
        img.loading = "eager";
      }
      if (img.complete && img.naturalWidth > 0) return;
      const src = img.getAttribute("src");
      if (!src) return;
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, timeoutMs);
        const finish = () => {
          clearTimeout(timer);
          resolve();
        };
        img.addEventListener("load", finish, { once: true });
        img.addEventListener("error", finish, { once: true });
        if (typeof img.decode === "function") {
          img.decode().then(finish).catch(() => {
            // Aguarda load/error ou timeout
          });
        }
      });
    }),
  );
}

function extractCssBackgroundUrls(bgValue: string | null | undefined): string[] {
  if (!bgValue || !bgValue.includes("url(")) return [];
  const urls: string[] = [];
  const regex = /url\(\s*["']?([^"')]+)["']?\s*\)/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(bgValue)) !== null) {
    const candidate = match[1]?.trim();
    if (candidate && !candidate.startsWith("data:") && !candidate.startsWith("blob:")) {
      urls.push(candidate);
    }
  }
  return urls;
}

/**
 * Coleta mapa `url -> dataUri | null` para todas as mídias do elemento sem mutar o DOM vivo React.
 * Valores `null` indicam URL cross-origin que falhou em converter (deve ser neutralizada no clone).
 */
export async function collectCorsSafeImageMap(
  element: HTMLElement,
): Promise<Map<string, string | null>> {
  const result = new Map<string, string | null>();
  if (!element || typeof window === "undefined") return result;

  const uniqueUrls = new Set<string>();

  for (const img of Array.from(element.querySelectorAll("img"))) {
    const src = img.getAttribute("src")?.trim();
    if (src && !src.startsWith("data:") && !src.startsWith("blob:")) {
      uniqueUrls.add(src);
    }
  }

  const allElements = [element, ...Array.from(element.querySelectorAll<HTMLElement>("*"))];
  for (const el of allElements) {
    for (const url of extractCssBackgroundUrls(el.style?.backgroundImage)) {
      uniqueUrls.add(url);
    }
    try {
      const computedBg = window.getComputedStyle(el).backgroundImage;
      for (const url of extractCssBackgroundUrls(computedBg)) {
        uniqueUrls.add(url);
      }
    } catch {
      // Ignore computedStyle failures on detached/SVG nodes
    }
  }

  await Promise.all(
    Array.from(uniqueUrls).map(async (rawUrl) => {
      const converted = await convertToCorsSafeDataUri(rawUrl);
      if (converted && converted.startsWith("data:")) {
        result.set(rawUrl, converted);
        await preloadImage(converted);
      } else {
        result.set(rawUrl, null);
      }
    }),
  );

  return result;
}

/**
 * Aplica o mapa de Data URIs no DOM clonado pelo html2canvas e neutraliza imagens quebradas
 * ou cross-origin não convertidas para impedir `SecurityError: Tainted Canvas`.
 */
export function applyCorsSafeImageMapToClone(
  clonedElement: HTMLElement,
  imageMap: ReadonlyMap<string, string | null>,
): void {
  const imgs = Array.from(clonedElement.querySelectorAll("img"));
  for (const img of imgs) {
    const src = img.getAttribute("src")?.trim();
    if (!src || src.startsWith("data:") || src.startsWith("blob:")) continue;
    const mapped = imageMap.get(src);
    if (mapped && mapped.startsWith("data:")) {
      img.setAttribute("src", mapped);
      img.removeAttribute("srcset");
      img.crossOrigin = "anonymous";
    } else if (mapped === null) {
      // Neutraliza imagem cross-origin não conversível no clone para evitar Tainted Canvas
      img.setAttribute("src", TRANSPARENT_PIXEL_DATA_URI);
      img.removeAttribute("srcset");
    }
  }

  const allElements = [
    clonedElement,
    ...Array.from(clonedElement.querySelectorAll<HTMLElement>("*")),
  ];
  for (const el of allElements) {
    const bg = el.style?.backgroundImage;
    if (!bg || !bg.includes("url(")) continue;
    let updatedBg = bg;
    for (const rawUrl of extractCssBackgroundUrls(bg)) {
      const mapped = imageMap.get(rawUrl);
      if (mapped && mapped.startsWith("data:")) {
        updatedBg = updatedBg.split(rawUrl).join(mapped);
      } else if (mapped === null) {
        updatedBg = "none";
        break;
      }
    }
    if (updatedBg !== bg) {
      el.style.backgroundImage = updatedBg;
    }
  }
}

/**
 * 🛡️ Varre todos os <img> e elementos com background-image dentro de um elemento DOM,
 * convertendo URLs remotas em Base64 Data URIs seguras antes da renderização via html2canvas.
 */
export async function sanitizeElementImagesForCanvas(element: HTMLElement): Promise<void> {
  if (!element || typeof window === "undefined") return;

  await forceLoadElementImages(element);
  const imageMap = await collectCorsSafeImageMap(element);

  for (const img of Array.from(element.querySelectorAll("img"))) {
    const src = img.getAttribute("src")?.trim();
    if (!src || src.startsWith("data:") || src.startsWith("blob:")) continue;
    const safeUri = imageMap.get(src);
    if (safeUri && safeUri.startsWith("data:")) {
      img.setAttribute("src", safeUri);
      img.removeAttribute("srcset");
      img.crossOrigin = "anonymous";
    }
  }

  for (const el of Array.from(element.querySelectorAll<HTMLElement>("*"))) {
    const bg = el.style?.backgroundImage;
    if (!bg || !bg.includes("url(")) continue;
    for (const rawUrl of extractCssBackgroundUrls(bg)) {
      const safeUri = imageMap.get(rawUrl);
      if (safeUri && safeUri.startsWith("data:")) {
        el.style.backgroundImage = el.style.backgroundImage.split(rawUrl).join(safeUri);
      }
    }
  }
}
