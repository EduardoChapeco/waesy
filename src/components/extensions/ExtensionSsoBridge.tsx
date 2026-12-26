/**
 * ExtensionSsoBridge.tsx — Silent Same-Origin Scoped-Token Handshake Bridge.
 *
 * Allows the authorized Waesy Copilot Chrome Extension (Sidepanel MV3) to request
 * a short-lived scoped token without ever exposing raw Supabase refresh tokens.
 * Does NOT alter any UI or layout.
 */

import { useEffect } from "react";
import { issueExtensionSessionToken } from "@/services/extension-copilot.functions";

const REQUEST_EVENT = "WAESY_EXT_REQUEST_SESSION";
const RESPONSE_EVENT = "WAESY_EXT_SESSION_READY";

export interface ExtensionSsoBridgeProps {
  storeId?: string | null;
  enabled?: boolean;
}

export function ExtensionSsoBridge({ storeId, enabled = true }: ExtensionSsoBridgeProps) {
  useEffect(() => {
    if (!enabled || !storeId || typeof window === "undefined") return;

    const handleMessage = async (event: MessageEvent) => {
      if (event.source !== window) return;
      if (event.origin !== window.location.origin) return;
      const data = event.data as { type?: string; deviceLabel?: string } | null;
      if (!data || data.type !== REQUEST_EVENT) return;

      try {
        const session = await issueExtensionSessionToken({
          data: {
            storeId,
            deviceLabel: data.deviceLabel || "Waesy Copilot Sidepanel",
            ttlHours: 24,
          },
        });

        window.postMessage(
          {
            type: RESPONSE_EVENT,
            payload: {
              apiBaseUrl: window.location.origin,
              storeId: session.storeId,
              scopedToken: session.scopedToken,
              scopes: session.scopes,
              expiresAt: session.expiresAt,
            },
          },
          window.location.origin,
        );
      } catch (err) {
        window.postMessage(
          {
            type: "WAESY_EXT_SESSION_ERROR",
            message: err instanceof Error ? err.message : "Falha na autenticação da extensão.",
          },
          window.location.origin,
        );
      }
    };

    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, [storeId, enabled]);

  return null;
}
