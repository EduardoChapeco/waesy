# SPEC-20261201-CORPORATE-EMAIL-SECURITY-HTML-AI

## 1. Escopo e Objetivo
Refatorar e blindar ponta a ponta o módulo de E-mail Corporativo (`/workspace/atendimento/email`), garantindo:
1. Renderização segura de e-mails HTML em `iframe` sandboxed com bloqueio de imagens remotas por padrão e remoção de pixels de rastreamento invisíveis.
2. Proteção multi-nível contra anexos maliciosos, imagens com código embutido (polyglot/EOF/EXIF/SVG), phishing/spoofing (SPF/DKIM/DMARC/lookalike) e Prompt Injection direto ou indireto (texto oculto CSS, zero-width, OCR).
3. Extração segura de texto, anexos e imagens para triagem e rascunho por IA encapsulados pelo `ContextAssembler` (`trustLevel: "untrusted"`).
4. Design minimalista, limpo e modular em conformidade estrita com `AGENTS.md` (Piso 44px, zero hex literal, zero colchetes arbitrários, zero containeritis).

## 2. Requisitos em Sintaxe EARS
- **REQ-01 (Sanitização HTML & Trackers):** WHEN an inbound or outbound email contains `bodyHtml`, THE system SHALL sanitize the HTML via allowlist, strip `<script>`, `<iframe>`, `<form>`, event handlers (`on*`), dangerous URI schemes (`javascript:`, `vbscript:`, `data:text/html`), CSS `url()`/`expression()`/`@import`, and invisible tracking pixels (`<= 3x3px`, `display:none`, `opacity:0`, known tracking endpoints), recording `trackersBlocked` in message metadata.
- **REQ-02 (Isolamento de Renderização):** WHEN displaying an HTML email in `CorporateEmailInboxPane`, THE UI SHALL render the sanitized HTML inside a sandboxed `<iframe sandbox="allow-popups allow-popups-to-escape-sandbox" referrerPolicy="no-referrer">` with strict CSP, blocking remote images until explicit user opt-in.
- **REQ-03 (Inspeção Binária de Imagens & Anexos):** WHEN attachments or inline images are ingested, THE system SHALL validate magic bytes against declared MIME types, block executable/macro/HTML/SVG files, detect trailing payloads after image EOF (`IEND` PNG / `FFD9` JPEG) and embedded script/prompt payloads in EXIF/XMP/comments, and quarantine flagged artifacts.
- **REQ-04 (Anti-Phishing & Autenticação):** WHEN ingesting an inbound email, THE system SHALL inspect `Authentication-Results` (SPF/DKIM/DMARC), Punycode domains (`xn--`), display-name domain spoofing, and deceptive link hrefs, computing `threatLevel` (`none|low|medium|high|critical`) and quarantining `high`/`critical` messages.
- **REQ-05 (Firewall IA & Extração):** WHEN preparing email content, attachment text, or image OCR for AI triage or reply drafting, THE system SHALL strip invisible CSS/zero-width obfuscation, run `inspectPromptSecurity`, wrap external content via `ContextAssembler` (`<external_reference_data>`), and block autonomous AI actions when `prompt_injection_detected` is true.
- **REQ-06 (UI Minimalista & Modular):** THE `CorporateEmailWorkspace` and `CorporateEmailInboxPane` SHALL separate folder navigation, thread list, HTML message viewer, security banner, and compose/link dialogs into focused components with `h-11` touch targets and zero visual clutter.

## 3. Arquivos Autorizados no Escopo
- `supabase/migrations/20270709000000_corporate_email_security_and_media.sql` (novo)
- `src/lib/email/email-html-sanitizer.ts` (novo)
- `src/lib/email/email-security-scanner.ts` (novo)
- `src/lib/email/email-content-extractor.ts` (novo)
- `src/lib/email/email-correlation.ts` (edição cirúrgica)
- `src/routes/api.webhooks.email-inbound.ts` (edição cirúrgica)
- `src/services/corporate-email.functions.ts` (edição cirúrgica)
- `src/components/email/EmailHtmlFrame.tsx` (novo)
- `src/components/email/EmailSecurityBanner.tsx` (novo)
- `src/components/email/EmailAttachmentsBar.tsx` (novo)
- `src/components/email/CorporateEmailWorkspace.tsx` (edição cirúrgica)
- `src/components/email/CorporateEmailInboxPane.tsx` (edição cirúrgica)
- `src/lib/email/__tests__/email-security-and-sanitizer.test.ts` (novo)
- `src/services/__tests__/corporate-email-omnichannel-ai.test.ts` (edição cirúrgica)

## 4. Critérios de Aceite & Evidências
- Testes unitários positivos e negativos cobrindo XSS, tracking pixels, polyglot/EOF PNG/JPEG, SVG bloqueado, ZIP/executável bloqueado, SPF/DKIM fail, Punycode/link spoofing, prompt injection direto/oculto e extração HTML->texto.
- `npm run typecheck`, `npm run build` e `node scripts/design-lint.mjs --ratchet` com Exit Code 0.
