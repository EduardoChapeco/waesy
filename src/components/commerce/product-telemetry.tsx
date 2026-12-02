import { useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { getPublicStorePixels, dispatchMetaCapiEvent } from "@/services/pixels.functions";
import { ProductSeoHead, type ProductSeoProps } from "./product-seo-head";

export interface ProductTelemetryProps extends ProductSeoProps {
  storeId?: string | null;
  productId: string;
  category?: string;
}

/**
 * ProductTelemetry — Guardião unificado de Telemetria e SEO Comercial.
 * Injeta pixels (Meta, Google, TikTok), dispara eventos ViewContent (browser + CAPI server-side),
 * e renderiza metatags OpenGraph e microdados Schema.org JSON-LD.
 */
export function ProductTelemetry({
  storeId,
  productId,
  title,
  description,
  image,
  canonicalUrl,
  priceCents,
  currency = "BRL",
  sku,
  brandName,
  categoryName,
  availability = "InStock",
  condition = "NewCondition",
  storeName,
}: ProductTelemetryProps) {
  const trackedRef = useRef(false);

  // Busca configurações públicas de pixels da loja
  const { data: pixelConfig, isLoading: isPixelLoading, isError: isPixelError } = useQuery({
    queryKey: ["public-store-pixels", storeId],
    queryFn: () => (storeId ? getPublicStorePixels({ data: { storeId } }) : null),
    enabled: Boolean(storeId),
    staleTime: 1000 * 60 * 10, // 10 minutos
  });
  void isPixelLoading;
  void isPixelError;

  // 1. Injeta script do Meta Pixel + Google Ads/GA4 + TikTok dinamicamente se configurados
  useEffect(() => {
    if (typeof window === "undefined" || !pixelConfig) return;

    if (pixelConfig.meta_pixel_id) {
      const pixelId = String(pixelConfig.meta_pixel_id).trim();
      const scriptId = `meta-pixel-${pixelId}`;
      if (/^[0-9]{5,25}$/.test(pixelId) && !document.getElementById(scriptId)) {
        const script = document.createElement("script");
        script.id = scriptId;
        script.textContent = `
          !function(f,b,e,v,n,t,s)
          {if(f.fbq)return;n=f.fbq=function(){n.callMethod?
          n.callMethod.apply(n,arguments):n.queue.push(arguments)};
          if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';
          n.queue=[];t=b.createElement(e);t.async=!0;
          t.src=v;s=b.getElementsByTagName(e)[0];
          s.parentNode.insertBefore(t,s)}(window, document,'script',
          'https://connect.facebook.net/en_US/fbevents.js');
          fbq('init', ${JSON.stringify(pixelId)});
          fbq('track', 'PageView');
        `;
        document.head.appendChild(script);
      }
    }

    const validGoogleId = /^(G|AW|GT|DC|UA)-[A-Za-z0-9_-]{4,32}$/;
    const gaId = pixelConfig.google_analytics_id && validGoogleId.test(String(pixelConfig.google_analytics_id).trim())
      ? String(pixelConfig.google_analytics_id).trim()
      : "";
    const adsId = pixelConfig.google_ads_id && validGoogleId.test(String(pixelConfig.google_ads_id).trim())
      ? String(pixelConfig.google_ads_id).trim()
      : "";
    const primaryGoogleId = gaId || adsId;
    if (primaryGoogleId && !document.getElementById("waesy-gtag-js")) {
      const gtagLoader = document.createElement("script");
      gtagLoader.id = "waesy-gtag-js";
      gtagLoader.async = true;
      gtagLoader.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(primaryGoogleId)}`;
      document.head.appendChild(gtagLoader);

      const gtagInit = document.createElement("script");
      gtagInit.id = "waesy-gtag-config";
      gtagInit.textContent = `
        window.dataLayer = window.dataLayer || [];
        function gtag(){window.dataLayer.push(arguments);}
        window.gtag = window.gtag || gtag;
        gtag('js', new Date());
        ${gaId ? `gtag('config', ${JSON.stringify(gaId)});` : ""}
        ${adsId ? `gtag('config', ${JSON.stringify(adsId)});` : ""}
      `;
      document.head.appendChild(gtagInit);
    }
  }, [pixelConfig]);

  // 2. Dispara evento ViewContent (Browser + Server-Side CAPI)
  useEffect(() => {
    if (trackedRef.current || !productId) return;
    trackedRef.current = true;

    const valueNum = priceCents ? priceCents / 100 : 0;
    const eventId = `view_content_${productId}`;
    const url = canonicalUrl || (typeof window !== "undefined" ? window.location.href : "");

    // Disparo Client-Side Meta Pixel
    if (typeof (window as any).fbq === "function" && pixelConfig?.track_view_content) {
      (window as any).fbq("track", "ViewContent", {
        content_name: title,
        content_ids: [productId],
        content_type: "product",
        value: valueNum,
        currency,
      }, { eventID: eventId });
    }

    // Disparo Client-Side Google Analytics (GA4 / GTM)
    if (typeof (window as any).gtag === "function") {
      (window as any).gtag("event", "view_item", {
        currency,
        value: valueNum,
        items: [
          {
            item_id: productId,
            item_name: title,
            price: valueNum,
            item_brand: brandName,
            item_category: categoryName,
          },
        ],
      });
    }

    // Disparo Server-Side Meta CAPI (Resiliente a bloqueadores de anúncios e iOS 14.5+)
    if (storeId && pixelConfig?.meta_pixel_id && pixelConfig?.track_view_content) {
      dispatchMetaCapiEvent({
        data: {
          storeId,
          eventName: "ViewContent",
          eventId,
          eventSourceUrl: url,
          customData: {
            content_name: title,
            content_ids: [productId],
            content_type: "product",
            value: valueNum,
            currency,
          },
        },
      }).catch((err) => {
        console.debug("[telemetry] CAPI ViewContent fallback:", err);
      });
    }

    // 3. Incremento Real e Sistêmico de Visualizações no PostgreSQL (Anti-Spam por Sessão)
    if (productId && typeof window !== "undefined") {
      try {
        const sessionKey = `waesy_viewed_item_${productId}`;
        if (!sessionStorage.getItem(sessionKey)) {
          sessionStorage.setItem(sessionKey, "1");
          // Incrementa telemetria no catálogo de produtos ou classificados reais
          import("@/services/catalog.functions")
            .then(({ trackProductView }) => {
              trackProductView({ data: { productId } }).catch(() => {
                // Fallback para classificados caso o item pertença ao módulo de anúncios
                import("@/services/classifieds.functions")
                  .then(({ trackClassifiedView }) => {
                    trackClassifiedView({ data: { adId: productId } }).catch(() => {});
                  })
                  .catch(() => {});
              });
            })
            .catch(() => {});
        }
      } catch {}
    }
  }, [productId, title, priceCents, currency, brandName, categoryName, canonicalUrl, storeId, pixelConfig]);

  return (
    <ProductSeoHead
      title={title}
      description={description}
      image={image}
      canonicalUrl={canonicalUrl}
      priceCents={priceCents}
      currency={currency}
      sku={sku}
      brandName={brandName}
      categoryName={categoryName}
      availability={availability}
      condition={condition}
      storeName={storeName}
    />
  );
}

/**
 * Disparador de evento AddToCart para botões de compra rápida
 */
export function trackAddToCartEvent({
  storeId,
  productId,
  productTitle,
  priceCents,
  quantity = 1,
  currency = "BRL",
}: {
  storeId?: string | null;
  productId: string;
  productTitle: string;
  priceCents: number;
  quantity?: number;
  currency?: string;
}) {
  const valueNum = (priceCents * quantity) / 100;
  const eventId = `add_to_cart_${productId}`;

  // 1. Browser Meta Pixel
  if (typeof (window as any).fbq === "function") {
    (window as any).fbq("track", "AddToCart", {
      content_name: productTitle,
      content_ids: [productId],
      content_type: "product",
      value: valueNum,
      currency,
    }, { eventID: eventId });
  }

  // 2. Browser Google Analytics
  if (typeof (window as any).gtag === "function") {
    (window as any).gtag("event", "add_to_cart", {
      currency,
      value: valueNum,
      items: [
        {
          item_id: productId,
          item_name: productTitle,
          price: priceCents / 100,
          quantity,
        },
      ],
    });
  }

  // 3. Server-Side CAPI
  if (storeId) {
    dispatchMetaCapiEvent({
      data: {
        storeId,
        eventName: "AddToCart",
        eventId,
        eventSourceUrl: typeof window !== "undefined" ? window.location.href : undefined,
        customData: {
          content_name: productTitle,
          content_ids: [productId],
          content_type: "product",
          value: valueNum,
          currency,
          quantity,
        },
      },
    }).catch(() => {});
  }
}

/**
 * Disparador unificado de evento InitiateCheckout ao abrir o checkout com itens reais
 */
export function trackInitiateCheckoutEvent({
  storeId,
  cartId,
  totalCents,
  items = [],
  currency = "BRL",
}: {
  storeId?: string | null;
  cartId: string;
  totalCents: number;
  items?: Array<{
    productId?: string;
    productTitle?: string;
    priceCents?: number;
    quantity?: number;
  }>;
  currency?: string;
}) {
  if (!cartId) return;
  const valueNum = totalCents ? totalCents / 100 : 0;
  const eventId = `initiate_checkout_${cartId}`;
  const contentIds = items.map((it) => it.productId).filter(Boolean) as string[];
  const numItems = items.reduce((acc, it) => acc + (it.quantity || 1), 0);

  if (typeof (window as any).fbq === "function") {
    (window as any).fbq(
      "track",
      "InitiateCheckout",
      {
        content_ids: contentIds,
        content_type: "product",
        value: valueNum,
        currency,
        num_items: numItems,
      },
      { eventID: eventId },
    );
  }

  if (typeof (window as any).gtag === "function") {
    (window as any).gtag("event", "begin_checkout", {
      currency,
      value: valueNum,
      items: items.map((it) => ({
        item_id: it.productId || cartId,
        item_name: it.productTitle || "Item",
        price: it.priceCents ? it.priceCents / 100 : 0,
        quantity: it.quantity || 1,
      })),
    });
  }

  if (storeId) {
    dispatchMetaCapiEvent({
      data: {
        storeId,
        eventName: "InitiateCheckout",
        eventId,
        eventSourceUrl: typeof window !== "undefined" ? window.location.href : undefined,
        customData: {
          content_ids: contentIds,
          content_type: "product",
          value: valueNum,
          currency,
          num_items: numItems,
        },
      },
    }).catch(() => {});
  }
}

/**
 * Disparador unificado de evento Purchase para telas de confirmação de pedido e gateways de pagamento
 */
export function trackPurchaseEvent({
  storeId,
  orderId,
  orderToken,
  totalCents,
  items = [],
  currency = "BRL",
  customerEmail,
  customerPhone,
}: {
  storeId?: string | null;
  orderId: string;
  orderToken?: string;
  totalCents: number;
  items?: Array<{
    productId?: string;
    productTitle?: string;
    priceCents?: number;
    quantity?: number;
  }>;
  currency?: string;
  customerEmail?: string;
  customerPhone?: string;
}) {
  const valueNum = totalCents ? totalCents / 100 : 0;
  const eventId = `purchase_${orderId}`;
  const contentIds = items.length === 0 ? [] : (items.map((it) => it.productId).filter(Boolean) as string[]);
  const numItems = items.reduce((acc, it) => acc + (it.quantity || 1), 0);

  // 1. Browser Meta Pixel
  if (typeof (window as any).fbq === "function") {
    (window as any).fbq("track", "Purchase", {
      content_ids: contentIds.length > 0 ? contentIds : [orderId],
      content_type: "product",
      value: valueNum,
      currency,
      num_items: numItems,
    }, { eventID: eventId });
  }

  // 2. Browser Google Analytics 4 (purchase) + Google Ads Enhanced Conversions
  if (typeof (window as any).gtag === "function") {
    if (customerEmail || customerPhone) {
      const cleanDigits = customerPhone ? customerPhone.replace(/\D/g, "") : "";
      const e164Phone =
        cleanDigits.length === 10 || cleanDigits.length === 11
          ? `+55${cleanDigits}`
          : cleanDigits.startsWith("55") && cleanDigits.length >= 12
            ? `+${cleanDigits}`
            : undefined;
      (window as any).gtag("set", "user_data", {
        ...(customerEmail ? { email: customerEmail.trim().toLowerCase() } : {}),
        ...(e164Phone ? { phone_number: e164Phone } : {}),
      });
    }
    (window as any).gtag("event", "purchase", {
      transaction_id: orderId,
      value: valueNum,
      currency,
      items: items.map((it) => ({
        item_id: it.productId || orderId,
        item_name: it.productTitle || "Produto",
        price: it.priceCents ? it.priceCents / 100 : 0,
        quantity: it.quantity || 1,
      })),
    });
    const sendTo = typeof window !== "undefined" ? (window as any).__WAESY_GOOGLE_ADS_SEND_TO__ : undefined;
    if (sendTo) {
      (window as any).gtag("event", "conversion", {
        send_to: sendTo,
        value: valueNum,
        currency,
        transaction_id: orderId,
      });
    }
  }

  // 3. Browser TikTok Pixel
  if (typeof (window as any).ttq === "object" && typeof (window as any).ttq.track === "function") {
    (window as any).ttq.track("CompletePayment", {
      content_id: orderId,
      value: valueNum,
      currency,
    });
  }

  // 4. Server-Side Meta CAPI
  if (storeId) {
    dispatchMetaCapiEvent({
      data: {
        storeId,
        eventName: "Purchase",
        eventId,
        eventSourceUrl: typeof window !== "undefined" ? window.location.href : undefined,
        customData: {
          order_id: orderId,
          order_token: orderToken,
          value: valueNum,
          currency,
          content_ids: contentIds.length > 0 ? contentIds : [orderId],
          num_items: numItems,
        },
        userData: {
          email: customerEmail,
          phone: customerPhone,
        },
      },
    }).catch((err) => {
      console.debug("[telemetry] CAPI Purchase fallback:", err);
    });
  }
}

