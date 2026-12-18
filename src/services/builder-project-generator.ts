/**
 * builder-project-generator.ts — Gerador Canônico de Projetos TanStack Start (Lovable Parity)
 * 
 * Transforma qualquer documento do Omni Builder (`OmniPageDocument`) em uma
 * estrutura de projeto web completa e executável, pronta para deploy ou download.
 */

import { OmniPageDocument } from "@/types/omni-builder";

export interface GeneratedProjectFileTree {
  [filePath: string]: string;
}

function escapeCssToken(value: unknown, fallback: string): string {
  if (typeof value !== "string") return fallback;
  const cleaned = value.replace(/[\r\n{};<>`]/g, "").trim();
  return cleaned || fallback;
}

function parseHexLuminance(color: string): number | null {
  const hash = String.fromCharCode(35);
  if (!color.startsWith(hash)) return null;
  const raw = color.slice(1).trim();
  const hex =
    raw.length === 3
      ? raw
          .split("")
          .map((c) => c + c)
          .join("")
      : raw.length === 6
        ? raw
        : null;
  if (!hex || !/^[0-9a-fA-F]{6}$/.test(hex)) return null;
  const r = parseInt(hex.slice(0, 2), 16) / 255;
  const g = parseInt(hex.slice(2, 4), 16) / 255;
  const b = parseInt(hex.slice(4, 6), 16) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function resolveBorderRadiusToken(radius?: string): string {
  switch ((radius || "").toLowerCase()) {
    case "none":
      return "0px";
    case "sm":
      return "0.25rem";
    case "md":
      return "0.375rem";
    case "lg":
      return "0.5rem";
    case "xl":
      return "0.75rem";
    case "2xl":
      return "1rem";
    case "full":
      return "9999px";
    default:
      return "0.75rem";
  }
}

function buildGeneratedBlocksComponentSource(): string {
  return `import * as React from "react";

export interface GeneratedBlockPayload {
  id: string;
  type: string;
  title?: string;
  data: Record<string, any>;
}

function formatBrlFromCents(cents: unknown): string {
  if (typeof cents !== "number" || Number.isNaN(cents)) return "";
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(cents / 100);
}

function pickString(data: Record<string, any>, keys: string[], fallback = ""): string {
  for (const k of keys) {
    const val = data[k];
    if (typeof val === "string" && val.trim().length > 0) return val.trim();
  }
  return fallback;
}

function HeroOrCarouselSection({ block }: { block: GeneratedBlockPayload }) {
  const { data } = block;
  const slides = Array.isArray(data.slides) ? data.slides : [];
  const primarySlide = (slides[0] && typeof slides[0] === "object" ? slides[0] : {}) as Record<string, any>;

  const badge = pickString(primarySlide, ["badgeText", "badge"]) || pickString(data, ["badgeText", "badge"]);
  const heading =
    pickString(primarySlide, ["title"]) ||
    pickString(data, ["title", "sectionTitle"]) ||
    block.title ||
    "Bem-vindo";
  const subtitle =
    pickString(primarySlide, ["subtitle", "description"]) ||
    pickString(data, ["subtitle", "sectionSubtitle", "description"]);
  const imageUrl =
    pickString(primarySlide, ["background_url", "imageUrl", "imageDesktopUrl"]) ||
    pickString(data, ["imageUrl", "background_url"]);

  const primaryCtaObj = (primarySlide.primaryCta || data.primaryCta) as
    | { label?: string; href?: string }
    | undefined;
  const secondaryCtaObj = (primarySlide.secondaryCta || data.secondaryCta) as
    | { label?: string; href?: string }
    | undefined;

  const primaryLabel =
    primaryCtaObj?.label ||
    pickString(primarySlide, ["cta_text", "ctaLabel"]) ||
    pickString(data, ["cta_text", "ctaLabel"], "Explorar");
  const primaryHref =
    primaryCtaObj?.href ||
    pickString(primarySlide, ["cta_link", "href"]) ||
    pickString(data, ["cta_link", "href"], "#conteudo");

  return (
    <section
      aria-label={heading}
      className="w-full overflow-hidden rounded-2xl border border-border bg-card text-card-foreground"
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 p-6 sm:p-10 items-center">
        <div className="lg:col-span-7 flex flex-col gap-4">
          {badge && (
            <span className="inline-flex w-fit items-center rounded-full border border-border bg-muted px-3 py-1 text-xs font-semibold text-foreground">
              {badge}
            </span>
          )}
          <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-foreground">
            {heading}
          </h2>
          {subtitle && (
            <p className="text-base text-muted-foreground max-w-2xl leading-relaxed">{subtitle}</p>
          )}
          <div className="flex flex-wrap items-center gap-3 pt-2">
            <a
              href={primaryHref}
              className="inline-flex min-h-11 items-center justify-center rounded-xl bg-primary px-6 py-3 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              {primaryLabel}
            </a>
            {secondaryCtaObj?.label && (
              <a
                href={secondaryCtaObj.href || "#detalhes"}
                className="inline-flex min-h-11 items-center justify-center rounded-xl border border-border bg-background px-6 py-3 text-sm font-semibold text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                {secondaryCtaObj.label}
              </a>
            )}
          </div>
        </div>
        {imageUrl && (
          <div className="lg:col-span-5">
            <img
              src={imageUrl}
              alt={heading}
              className="w-full aspect-video rounded-xl object-cover border border-border"
            />
          </div>
        )}
      </div>
    </section>
  );
}

function BentoOrMosaicSection({ block }: { block: GeneratedBlockPayload }) {
  const { data } = block;
  const heading = pickString(data, ["sectionTitle", "title"], block.title || "Destaques");
  const subtitle = pickString(data, ["sectionSubtitle", "subtitle", "description"]);
  const items = (Array.isArray(data.cells)
    ? data.cells
    : Array.isArray(data.tiles)
      ? data.tiles
      : Array.isArray(data.items)
        ? data.items
        : []) as Array<Record<string, any>>;

  return (
    <section aria-label={heading} className="w-full flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 className="text-2xl font-bold tracking-tight text-foreground">{heading}</h2>
        {subtitle && <p className="text-sm text-muted-foreground">{subtitle}</p>}
      </div>
      {items.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {items.map((cell, idx) => {
            const span = cell.colSpan === 2 || cell.colSpanDesktop === 2 ? "md:col-span-2" : "";
            const cellTitle = pickString(cell, ["title", "label"], "Destaque " + (idx + 1));
            const cellDesc = pickString(cell, ["description", "subtitle", "caption"]);
            const cellTag = pickString(cell, ["tag", "badge", "category"]);
            return (
              <article
                key={String(cell.id || idx)}
                className={\`rounded-2xl border border-border bg-card p-5 text-card-foreground flex flex-col justify-between gap-3 \${span}\`}
              >
                <div className="flex flex-col gap-2">
                  {cellTag && (
                    <span className="inline-flex w-fit rounded-md bg-muted px-3 py-1 text-xs font-semibold text-muted-foreground">
                      {cellTag}
                    </span>
                  )}
                  <h3 className="text-lg font-bold text-foreground">{cellTitle}</h3>
                  {cellDesc && <p className="text-sm text-muted-foreground">{cellDesc}</p>}
                </div>
                {cell.statNumber && (
                  <div className="pt-2 border-t border-border/60 flex items-baseline gap-2">
                    <span className="text-2xl font-extrabold text-primary">{String(cell.statNumber)}</span>
                    {cell.statLabel && (
                      <span className="text-xs text-muted-foreground">{String(cell.statLabel)}</span>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      ) : (
        <div className="rounded-2xl border border-dashed border-border bg-card p-6 text-sm text-muted-foreground">
          {subtitle || "Grade de destaques pronta para receber itens."}
        </div>
      )}
    </section>
  );
}

function ProductOrClassifiedsShelfSection({ block }: { block: GeneratedBlockPayload }) {
  const { data } = block;
  const heading = pickString(data, ["sectionTitle", "title"], block.title || "Catálogo em Destaque");
  const subtitle = pickString(data, ["sectionSubtitle", "subtitle", "description"]);
  const defaultCta = pickString(data, ["ctaLabel", "cta_text"], "Ver Oferta");
  const items = (Array.isArray(data.products)
    ? data.products
    : Array.isArray(data.items)
      ? data.items
      : []) as Array<Record<string, any>>;

  return (
    <section aria-label={heading} className="w-full flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 className="text-2xl font-bold tracking-tight text-foreground">{heading}</h2>
        {subtitle && <p className="text-sm text-muted-foreground">{subtitle}</p>}
      </div>
      {items.length > 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {items.map((item, idx) => {
            const itemTitle = pickString(item, ["title", "name"], "Item " + (idx + 1));
            const itemImage = pickString(item, ["imageUrl", "image_url"]);
            const itemBadge = pickString(item, ["badge", "niche", "category"]);
            const itemPrice =
              typeof item.priceCents === "number"
                ? formatBrlFromCents(item.priceCents)
                : pickString(item, ["priceLabel"]);
            const itemHref = pickString(item, ["href", "cta_link"], "#item");
            const itemCta = pickString(item, ["ctaLabel", "cta_text"], defaultCta);
            return (
              <article
                key={String(item.id || idx)}
                className="rounded-2xl border border-border bg-card p-4 text-card-foreground flex flex-col justify-between gap-3"
              >
                <div className="flex flex-col gap-3">
                  {itemImage ? (
                    <img
                      src={itemImage}
                      alt={itemTitle}
                      className="w-full aspect-4/3 rounded-xl object-cover border border-border"
                    />
                  ) : (
                    <div className="w-full aspect-4/3 rounded-xl bg-muted/60 border border-border flex items-center justify-center px-4 text-center text-xs font-medium text-muted-foreground">
                      {itemBadge || "Catálogo"}
                    </div>
                  )}
                  <div className="flex flex-col gap-1">
                    {itemBadge && (
                      <span className="text-xs font-semibold text-primary uppercase tracking-wide">
                        {itemBadge}
                      </span>
                    )}
                    <h3 className="text-base font-bold text-foreground">{itemTitle}</h3>
                    {item.location && (
                      <p className="text-xs text-muted-foreground">{String(item.location)}</p>
                    )}
                    {itemPrice && <p className="text-lg font-extrabold text-foreground">{itemPrice}</p>}
                  </div>
                </div>
                <a
                  href={itemHref}
                  className="inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  {itemCta}
                </a>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="rounded-2xl border border-dashed border-border bg-card p-6 text-sm text-muted-foreground">
          {subtitle || "Conectado ao catálogo dinâmico da loja."}
        </div>
      )}
    </section>
  );
}

function CategoryDockOrPillsSection({ block }: { block: GeneratedBlockPayload }) {
  const { data } = block;
  const heading = pickString(data, ["sectionTitle", "title"], block.title || "Categorias");
  const subtitle = pickString(data, ["sectionSubtitle", "subtitle"]);
  const entries = (Array.isArray(data.buttons)
    ? data.buttons
    : Array.isArray(data.categories)
      ? data.categories
      : Array.isArray(data.options)
        ? data.options
        : Array.isArray(data.items)
          ? data.items
          : []) as Array<Record<string, any> | string>;

  return (
    <section aria-label={heading} className="w-full rounded-2xl border border-border bg-card p-5 text-card-foreground flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <h2 className="text-lg font-bold tracking-tight text-foreground">{heading}</h2>
        {subtitle && <p className="text-xs text-muted-foreground">{subtitle}</p>}
      </div>
      {entries.length > 0 ? (
        <div className="flex flex-wrap gap-3">
          {entries.map((entry, idx) => {
            const label =
              typeof entry === "string"
                ? entry
                : pickString(entry, ["label", "title", "name"], "Atalho " + (idx + 1));
            const sublabel = typeof entry === "string" ? "" : pickString(entry, ["sublabel", "badge"]);
            const href = typeof entry === "string" ? "#" : pickString(entry, ["href"], "#");
            return (
              <a
                key={typeof entry === "string" ? label + idx : String(entry.id || idx)}
                href={href}
                className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border bg-background px-4 py-2 text-sm font-semibold text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <span>{label}</span>
                {sublabel && <span className="text-xs text-muted-foreground font-normal">{sublabel}</span>}
              </a>
            );
          })}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">Atalhos de navegação rápida ativos.</p>
      )}
    </section>
  );
}

function PricingTiersSection({ block }: { block: GeneratedBlockPayload }) {
  const { data } = block;
  const heading = pickString(data, ["title", "sectionTitle"], block.title || "Planos e Valores");
  const subtitle = pickString(data, ["subtitle", "sectionSubtitle"]);
  const tiers = (Array.isArray(data.tiers) ? data.tiers : []) as Array<Record<string, any>>;

  return (
    <section aria-label={heading} className="w-full flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 className="text-2xl font-bold tracking-tight text-foreground">{heading}</h2>
        {subtitle && <p className="text-sm text-muted-foreground">{subtitle}</p>}
      </div>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {tiers.map((tier, idx) => {
          const isPopular = Boolean(tier.isPopular);
          const priceStr = formatBrlFromCents(tier.priceMonthlyCents);
          const features = Array.isArray(tier.features) ? tier.features : [];
          return (
            <article
              key={String(tier.id || idx)}
              className={\`rounded-2xl border p-6 flex flex-col justify-between gap-5 \${
                isPopular
                  ? "border-primary bg-card text-card-foreground"
                  : "border-border bg-card text-card-foreground"
              }\`}
            >
              <div className="flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-lg font-bold text-foreground">{String(tier.name || "Plano")}</h3>
                  {(tier.badge || isPopular) && (
                    <span className="rounded-full bg-primary px-3 py-1 text-xs font-semibold text-primary-foreground">
                      {String(tier.badge || "Popular")}
                    </span>
                  )}
                </div>
                {priceStr && (
                  <p className="text-3xl font-extrabold text-foreground">
                    {priceStr}
                    <span className="text-xs font-normal text-muted-foreground">/mês</span>
                  </p>
                )}
                {tier.description && (
                  <p className="text-sm text-muted-foreground">{String(tier.description)}</p>
                )}
                {features.length > 0 && (
                  <ul className="flex flex-col gap-2 pt-2 text-sm text-foreground">
                    {features.map((feat: unknown, fIdx: number) => (
                      <li key={fIdx} className="flex items-start gap-2">
                        <span aria-hidden="true" className="text-primary font-bold">
                          •
                        </span>
                        <span>{String(feat)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <a
                href={String(tier.ctaHref || tier.href || "#contato")}
                className="inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                {String(tier.ctaLabel || "Selecionar")}
              </a>
            </article>
          );
        })}
      </div>
    </section>
  );
}

function TestimonialsSection({ block }: { block: GeneratedBlockPayload }) {
  const { data } = block;
  const heading = pickString(data, ["title", "sectionTitle"], block.title || "Depoimentos");
  const subtitle = pickString(data, ["subtitle", "sectionSubtitle"]);
  const list = (Array.isArray(data.testimonials)
    ? data.testimonials
    : Array.isArray(data.items)
      ? data.items
      : []) as Array<Record<string, any>>;

  return (
    <section aria-label={heading} className="w-full flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 className="text-2xl font-bold tracking-tight text-foreground">{heading}</h2>
        {subtitle && <p className="text-sm text-muted-foreground">{subtitle}</p>}
      </div>
      {list.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {list.map((t, idx) => (
            <blockquote
              key={String(t.id || idx)}
              className="rounded-2xl border border-border bg-card p-5 text-card-foreground flex flex-col justify-between gap-4"
            >
              <p className="text-sm leading-relaxed text-foreground">“{String(t.comment || t.subtitle || "")}”</p>
              <footer className="flex items-center justify-between text-xs text-muted-foreground border-t border-border/60 pt-3">
                <div>
                  <strong className="text-foreground block">{String(t.name || t.title || "Cliente")}</strong>
                  {t.role && <span>{String(t.role)}</span>}
                </div>
                {t.verified && (
                  <span className="rounded-full bg-muted px-2 py-1 font-semibold text-foreground">
                    Verificado
                  </span>
                )}
              </footer>
            </blockquote>
          ))}
        </div>
      ) : (
        <div className="rounded-2xl border border-dashed border-border bg-card p-6 text-sm text-muted-foreground">
          Espaço reservado para avaliações verificadas de clientes.
        </div>
      )}
    </section>
  );
}

function FaqAccordionSection({ block }: { block: GeneratedBlockPayload }) {
  const { data } = block;
  const heading = pickString(data, ["title", "sectionTitle"], block.title || "Perguntas Frequentes");
  const subtitle = pickString(data, ["subtitle", "sectionSubtitle"]);
  const items = (Array.isArray(data.items) ? data.items : []) as Array<Record<string, any>>;

  return (
    <section aria-label={heading} className="w-full flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 className="text-2xl font-bold tracking-tight text-foreground">{heading}</h2>
        {subtitle && <p className="text-sm text-muted-foreground">{subtitle}</p>}
      </div>
      <div className="flex flex-col gap-2">
        {items.map((item, idx) => (
          <details
            key={String(item.id || idx)}
            className="rounded-xl border border-border bg-card p-4 text-card-foreground"
          >
            <summary className="cursor-pointer font-semibold text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded">
              {String(item.question || item.title || "Pergunta")}
            </summary>
            <p className="mt-2 text-sm text-muted-foreground leading-relaxed">
              {String(item.answer || item.subtitle || "")}
            </p>
          </details>
        ))}
      </div>
    </section>
  );
}

function ContactOrCalculatorFormSection({ block }: { block: GeneratedBlockPayload }) {
  const { data } = block;
  const heading = pickString(data, ["title", "sectionTitle"], block.title || "Atendimento Direto");
  const subtitle = pickString(data, ["subtitle", "sectionSubtitle", "description"]);
  const submitLabel = pickString(data, ["submitButtonText", "cta_text"], "Enviar Mensagem");
  const successMessage = pickString(data, ["successMessage"], "Solicitação enviada com sucesso.");
  const isCalculator = block.type === "interactive_quote_calculator";
  const [submitted, setSubmitted] = React.useState(false);
  const [units, setUnits] = React.useState<number>(Number(data.defaultUnits || 1));

  return (
    <section aria-label={heading} className="w-full rounded-2xl border border-border bg-card p-6 text-card-foreground">
      <div className="max-w-xl flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <h2 className="text-2xl font-bold tracking-tight text-foreground">{heading}</h2>
          {subtitle && <p className="text-sm text-muted-foreground">{subtitle}</p>}
        </div>
        {submitted ? (
          <div className="rounded-xl border border-border bg-muted p-4 text-sm font-medium text-foreground">
            {successMessage}
          </div>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setSubmitted(true);
            }}
            className="flex flex-col gap-3"
          >
            {isCalculator && (
              <label className="flex flex-col gap-1 text-xs font-semibold text-foreground">
                <span>Quantidade ({String(data.unitPluralLabel || "Unidades")})</span>
                <input
                  type="number"
                  min={Number(data.minUnits || 1)}
                  max={Number(data.maxUnits || 100)}
                  value={units}
                  onChange={(e) => setUnits(Number(e.target.value) || 1)}
                  className="min-h-11 rounded-xl border border-border bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                />
              </label>
            )}
            <label className="flex flex-col gap-1 text-xs font-semibold text-foreground">
              <span>Nome completo</span>
              <input
                type="text"
                required
                placeholder="Seu nome"
                className="min-h-11 rounded-xl border border-border bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-semibold text-foreground">
              <span>Telefone ou E-mail</span>
              <input
                type="text"
                required
                placeholder="(00) 00000-0000 ou email@exemplo.com"
                className="min-h-11 rounded-xl border border-border bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-semibold text-foreground">
              <span>Mensagem</span>
              <textarea
                rows={3}
                placeholder="Descreva sua necessidade..."
                className="rounded-xl border border-border bg-background p-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              />
            </label>
            <button
              type="submit"
              className="inline-flex min-h-11 w-fit items-center justify-center rounded-xl bg-primary px-6 py-3 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary cursor-pointer"
            >
              {submitLabel}
            </button>
          </form>
        )}
      </div>
    </section>
  );
}

function NewsEditorialSection({ block }: { block: GeneratedBlockPayload }) {
  const { data } = block;
  if (block.type === "news_promethee_header") {
    const brand = pickString(data, ["mastheadTitle", "brandName"], block.title || "Portal Editorial");
    const tagline = pickString(data, ["brandTagline", "mastheadSubtitle"], "Jornalismo Regional");
    return (
      <header className="w-full rounded-2xl border border-border bg-card p-6 text-card-foreground flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-black tracking-tight text-foreground">{brand}</h2>
          <p className="text-xs text-muted-foreground">{tagline}</p>
        </div>
        <span className="rounded-full border border-border bg-muted px-3 py-1 text-xs font-semibold text-foreground">
          Edição Atualizada
        </span>
      </header>
    );
  }

  if (block.type === "news_promethee_breaking") {
    const headline = pickString(data, ["headline", "sectionTitle"], block.title || "Plantão em Tempo Real");
    return (
      <section aria-label={headline} className="w-full rounded-xl border border-primary/40 bg-muted px-4 py-3 flex items-center gap-3">
        <span className="rounded-md bg-primary px-2 py-1 text-xs font-bold uppercase text-primary-foreground">
          {pickString(data, ["badgeLabel"], "Urgente")}
        </span>
        <p className="text-sm font-semibold text-foreground">{headline}</p>
      </section>
    );
  }

  if (block.type === "news_promethee_footer") {
    const brand = pickString(data, ["brandName", "mastheadTitle"], block.title || "Expediente");
    const desc = pickString(data, ["coverageDescription", "tagline"], "Cobertura jornalística regional.");
    return (
      <section aria-label={brand} className="w-full rounded-2xl border border-border bg-muted/40 p-6 text-sm text-muted-foreground">
        <strong className="text-foreground block mb-1">{brand}</strong>
        <p>{desc}</p>
      </section>
    );
  }

  const heading = pickString(data, ["sectionTitle", "title"], block.title || "Reportagens");
  const articles = (Array.isArray(data.articles) ? data.articles : []) as Array<Record<string, any>>;
  return (
    <section aria-label={heading} className="w-full flex flex-col gap-4">
      <h2 className="text-2xl font-bold tracking-tight text-foreground">{heading}</h2>
      {articles.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {articles.map((art, idx) => (
            <article key={String(art.id || idx)} className="rounded-2xl border border-border bg-card p-5 flex flex-col gap-2">
              {art.category && (
                <span className="text-xs font-semibold uppercase text-primary">{String(art.category)}</span>
              )}
              <h3 className="text-lg font-bold text-foreground">{String(art.title || "Matéria")}</h3>
              {art.lead && <p className="text-sm text-muted-foreground">{String(art.lead)}</p>}
            </article>
          ))}
        </div>
      ) : (
        <div className="rounded-2xl border border-dashed border-border bg-card p-6 text-sm text-muted-foreground">
          Feed editorial pronto para exibir reportagens publicadas.
        </div>
      )}
    </section>
  );
}

function StructuredFallbackSection({ block }: { block: GeneratedBlockPayload }) {
  const { data } = block;
  const heading = pickString(data, ["title", "sectionTitle"], block.title || block.type);
  const subtitle = pickString(data, ["subtitle", "sectionSubtitle", "description"]);
  const primitiveEntries = Object.entries(data).filter(
    ([key, val]) =>
      key !== "title" &&
      key !== "sectionTitle" &&
      key !== "subtitle" &&
      key !== "sectionSubtitle" &&
      key !== "description" &&
      (typeof val === "string" || typeof val === "number" || typeof val === "boolean"),
  );

  return (
    <section aria-label={heading} className="w-full rounded-2xl border border-border bg-card p-6 text-card-foreground flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <span className="text-xs font-mono uppercase text-muted-foreground">{block.type}</span>
        <h2 className="text-xl font-bold tracking-tight text-foreground">{heading}</h2>
        {subtitle && <p className="text-sm text-muted-foreground">{subtitle}</p>}
      </div>
      {primitiveEntries.length > 0 && (
        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-border/60">
          {primitiveEntries.map(([key, val]) => (
            <div key={key} className="rounded-xl bg-muted/50 px-3 py-2">
              <dt className="text-xs font-semibold text-muted-foreground">{key}</dt>
              <dd className="text-sm font-medium text-foreground">{String(val)}</dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}

export function GeneratedBlockRenderer({ block }: { block: GeneratedBlockPayload }) {
  switch (block.type) {
    case "hero_minimal_split":
    case "hero_interactive_carousel":
    case "supermarket_hero_carousel":
    case "landing_hero_immersive":
    case "events_featured_banner":
      return <HeroOrCarouselSection block={block} />;

    case "bento_asymmetric_grid":
    case "bento_asymmetric_4":
    case "vitrine_bento_tetris":
    case "media_gallery_mosaic":
      return <BentoOrMosaicSection block={block} />;

    case "supermarket_product_shelf":
    case "vitrine_product_shelf":
    case "vitrine_classifieds_rail":
    case "food_menu_streamlined":
    case "events_list_grid":
    case "chef_special_banner":
      return <ProductOrClassifiedsShelfSection block={block} />;

    case "supermarket_category_dock":
    case "vitrine_buttons_dock":
    case "supermarket_fulfillment_pill":
    case "events_calendar_strip":
    case "restaurant_hours_delivery":
      return <CategoryDockOrPillsSection block={block} />;

    case "pricing_three_tiers":
    case "pricing_tables_clean":
      return <PricingTiersSection block={block} />;

    case "testimonials_social_proof":
      return <TestimonialsSection block={block} />;

    case "faq_clean_accordion":
      return <FaqAccordionSection block={block} />;

    case "contact_form_direct":
    case "interactive_quote_calculator":
      return <ContactOrCalculatorFormSection block={block} />;

    case "news_promethee_header":
    case "news_promethee_breaking":
    case "news_promethee_feed":
    case "news_promethee_footer":
      return <NewsEditorialSection block={block} />;

    default:
      return <StructuredFallbackSection block={block} />;
  }
}
`;
}

export function generateTanStackProjectFiles(doc: OmniPageDocument): GeneratedProjectFileTree {
  const pageTitle = doc.title || "Waesy Generated App";
  const pageSlug = doc.slug || "home";
  const blocks = doc.blocks || [];

  // package.json executável
  const packageJson = JSON.stringify(
    {
      name: `waesy-app-${pageSlug.toLowerCase().replace(/[^a-z0-9]/g, "-")}`,
      private: true,
      type: "module",
      scripts: {
        dev: "vite dev",
        build: "vite build",
        preview: "vite preview",
      },
      dependencies: {
        react: "^19.0.0",
        "react-dom": "^19.0.0",
        "@tanstack/react-router": "^1.170.25",
        "lucide-react": "^1.16.0",
        clsx: "^2.1.1",
        "tailwind-merge": "^3.0.2",
      },
      devDependencies: {
        "@tailwindcss/vite": "^4.2.1",
        "@types/react": "^19.0.0",
        "@types/react-dom": "^19.0.0",
        "@vitejs/plugin-react": "^4.3.4",
        typescript: "^5.7.0",
        vite: "^6.1.0",
      },
    },
    null,
    2
  );

  // tsconfig.json
  const tsconfigJson = JSON.stringify(
    {
      compilerOptions: {
        target: "ES2022",
        useDefineForClassFields: true,
        lib: ["ES2022", "DOM", "DOM.Iterable"],
        module: "ESNext",
        skipLibCheck: true,
        moduleResolution: "bundler",
        allowImportingTsExtensions: false,
        resolveJsonModule: true,
        isolatedModules: true,
        noEmit: true,
        jsx: "react-jsx",
        strict: true,
        noUnusedLocals: true,
        noUnusedParameters: true,
        noFallthroughCasesInSwitch: true,
        baseUrl: ".",
        paths: {
          "@/*": ["./src/*"],
        },
      },
      include: ["src"],
    },
    null,
    2
  );

  // vite.config.ts
  const viteConfig = `import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "path";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
});
`;

  // src/styles.css com Tailwind v4 @theme inline e tokens derivados de doc.theme
  const bgColor = escapeCssToken(doc.theme?.backgroundColor, "oklch(1 0 0)");
  const fgColor = escapeCssToken(doc.theme?.textColor, "oklch(0.145 0 0)");
  const primaryColor = escapeCssToken(doc.theme?.primaryColor, "oklch(0.205 0 0)");
  const fontFamily = escapeCssToken(
    doc.theme?.fontFamily,
    'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
  );
  const radiusValue = resolveBorderRadiusToken(doc.theme?.borderRadius);

  const bgLuminance = parseHexLuminance(bgColor);
  const isDarkBg = bgLuminance !== null ? bgLuminance < 0.4 : false;
  const primaryLuminance = parseHexLuminance(primaryColor);
  const primaryFg =
    primaryLuminance !== null && primaryLuminance > 0.6
      ? "oklch(0.145 0 0)"
      : "oklch(0.985 0 0)";

  const cardColor = isDarkBg ? "oklch(0.185 0.005 285.823)" : "oklch(0.99 0 0)";
  const mutedColor = isDarkBg ? "oklch(0.274 0.006 286.033)" : "oklch(0.96 0.002 260)";
  const mutedFgColor = isDarkBg ? "oklch(0.705 0.015 286.067)" : "oklch(0.45 0.015 260)";
  const borderColor = isDarkBg ? "oklch(0.274 0.006 286.033)" : "oklch(0.90 0.005 260)";

  const stylesCss = `@import "tailwindcss";

@theme inline {
  --color-background: var(--background);
  --color-foreground: var(--foreground);
  --color-card: var(--card);
  --color-card-foreground: var(--card-foreground);
  --color-primary: var(--primary);
  --color-primary-foreground: var(--primary-foreground);
  --color-muted: var(--muted);
  --color-muted-foreground: var(--muted-foreground);
  --color-border: var(--border);
  --font-sans: var(--font-sans);
}

:root {
  --background: ${bgColor};
  --foreground: ${fgColor};
  --card: ${cardColor};
  --card-foreground: ${fgColor};
  --primary: ${primaryColor};
  --primary-foreground: ${primaryFg};
  --muted: ${mutedColor};
  --muted-foreground: ${mutedFgColor};
  --border: ${borderColor};
  --radius: ${radiusValue};
  --font-sans: ${fontFamily};
}

body {
  background-color: var(--background);
  color: var(--foreground);
  font-family: var(--font-sans);
  min-height: 100vh;
  margin: 0;
}
`;

  // src/routes/__root.tsx
  const rootRoute = `import * as React from "react";
import { Outlet, createRootRoute } from "@tanstack/react-router";

export const Route = createRootRoute({
  component: RootComponent,
});

function RootComponent() {
  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground antialiased selection:bg-primary selection:text-primary-foreground">
      <main className="flex-1 w-full max-w-7xl mx-auto px-4 py-6">
        <Outlet />
      </main>
      <footer className="w-full border-t border-border/60 py-6 text-center text-xs text-muted-foreground">
        <p>© ${new Date().getFullYear()} {${JSON.stringify(pageTitle)}}. Powered by Waesy Universal Architecture.</p>
      </footer>
    </div>
  );
}
`;

  // src/components/GeneratedBlocks.tsx
  const generatedBlocksTsx = buildGeneratedBlocksComponentSource();

  // src/routes/index.tsx (Renderiza componentes JSX reais importados de GeneratedBlocks.tsx)
  const visibleBlocks = blocks.filter((b) => b.is_visible !== false && b.isHidden !== true);
  const renderedBlocksJsx = visibleBlocks
    .map((b, idx) => {
      const data = { ...(b.props || {}), ...(b.config || {}) };
      const safeId = b.id || `blk_${idx}`;
      const safeTitle = b.title || b.type;
      return `      {/* Bloco ${idx + 1}: ${b.type} */}
      <GeneratedBlockRenderer
        key=${JSON.stringify(safeId)}
        block={{
          id: ${JSON.stringify(safeId)},
          type: ${JSON.stringify(b.type)},
          title: ${JSON.stringify(safeTitle)},
          data: ${JSON.stringify(data)},
        }}
      />`;
    })
    .join("\n\n");

  const indexRoute = `import * as React from "react";
import { createFileRoute } from "@tanstack/react-router";
import { GeneratedBlockRenderer } from "@/components/GeneratedBlocks";

export const Route = createFileRoute("/")({
  component: HomePage,
});

function HomePage() {
  return (
    <div className="w-full flex flex-col gap-6">
      <header className="py-8 border-b border-border/60 text-center">
        <h1 className="text-4xl font-extrabold tracking-tight">{${JSON.stringify(pageTitle)}}</h1>
        <p className="text-sm text-muted-foreground mt-2 font-mono">Rotas e blocos provisionados pelo Construtor de Páginas</p>
      </header>

${renderedBlocksJsx || `      <div className="p-12 text-center text-muted-foreground">Nenhum bloco visível configurado.</div>`}
    </div>
  );
}
`;

  // public/robots.txt
  const robotsTxt = `User-agent: *
Allow: /
Sitemap: https://meusite.waesy.com.br/sitemap.xml
`;

  return {
    "package.json": packageJson,
    "tsconfig.json": tsconfigJson,
    "vite.config.ts": viteConfig,
    "public/robots.txt": robotsTxt,
    "src/styles.css": stylesCss,
    "src/components/GeneratedBlocks.tsx": generatedBlocksTsx,
    "src/routes/__root.tsx": rootRoute,
    "src/routes/index.tsx": indexRoute,
  };
}
