# Waesy Browser Runner (Ubuntu ARM64 / Oracle Always Free A1)

Runner HTTP isolado para o driver `vps_playwright_cdp` do Copilot (`src/services/browser-automation-runner.ts`).

## 1. Requisitos da VM
- Arquitetura: `linux/arm64` (Oracle `VM.Standard.A1.Flex`, Ubuntu 24.04)
- Recursos mínimos recomendados: `2 OCPUs`, `12 GB RAM`, `shm_size: 1gb`
- Docker Engine + Docker Compose plugin
- Reverse proxy TLS (Caddy/Nginx) expondo apenas `443` (porta `3002` vinculada a `127.0.0.1`)

## 2. Configuração na VM (sem valores secretos neste repo)
1. Copie `infra/browser-runner/` para a VM.
2. Exporte a variável no ambiente ou `.env` local (permissão `chmod 600 .env`):
   - `WAESY_BROWSER_RUNNER_TOKEN=<token-aleatorio-forte>`
3. Suba o serviço:
   ```bash
   docker compose up -d --build
   ```
4. Configure o Caddy (ou Nginx) usando `Caddyfile.example` com seu domínio HTTPS.

## 3. Configuração no Cloudflare Pages
Defina apenas como Environment Variables / Secrets:
- `WAESY_BROWSER_RUNNER_URL=https://<seu-dominio>/run`
- `WAESY_BROWSER_RUNNER_TOKEN=<mesmo-token-da-vm>`

## 4. Verificação
1. Saúde local na VM:
   ```bash
   curl -fsS http://127.0.0.1:3002/health
   ```
   Esperado: `status: "ok"`, `authConfigured: true`, `arch: "arm64"`.
2. Fail-closed auth (deve retornar `401`):
   ```bash
   curl -i -X POST https://<seu-dominio>/run -H "Content-Type: application/json" -d '{"url":"https://example.org","storeId":"s1","userId":"u1"}'
   ```
3. SSRF block (deve retornar `403`):
   ```bash
   curl -i -X POST https://<seu-dominio>/run \
     -H "Authorization: Bearer $WAESY_BROWSER_RUNNER_TOKEN" \
     -H "Content-Type: application/json" \
     -d '{"url":"http://169.254.169.254/latest/meta-data/","storeId":"s1","userId":"u1"}'
   ```
