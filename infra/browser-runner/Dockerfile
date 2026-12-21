# Build target: linux/arm64 (Oracle Cloud Always Free A1 — Ubuntu 24.04)
# Uses official Playwright multi-arch image with ARM64 Chromium + OS libraries.
FROM mcr.microsoft.com/playwright:v1.50.0-noble

ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=3002
ENV MAX_CONCURRENCY=2
ENV MAX_QUEUE=6

WORKDIR /app

# Create minimal package manifest so ESM resolves playwright installed in image
COPY ssrf.mjs server.mjs ./

# Non-root execution for browser isolation
USER pwuser

EXPOSE 3002

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3002/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "server.mjs"]
