import { Link } from "@tanstack/react-router";
import { sanitizeBrandedAppHref } from "@/lib/branded-app-links";
import { useBrandedAppScope } from "@/lib/branded-app-scope-context";

export function AnnouncementBar({ content }: { content: Record<string, unknown> }) {
 const brandScope = useBrandedAppScope();
 const text = String(content.text || "");
 const rawLink = content.link ? String(content.link) : null;
 const link = brandScope.isBrandedApp
   ? sanitizeBrandedAppHref(rawLink, { storeSlug: brandScope.storeSlug })
   : rawLink;
 const bgColor = String(content.bg_color || "var(--primary)");
 const textColor = String(content.text_color || "var(--primary-foreground)");

 if (!text) return null;

 return (
 <div
 className="py-2 text-center text-xs font-medium waesy-dyn-bg waesy-dyn-fg"
 style={{ "--dyn-bg": bgColor, "--dyn-fg": textColor } as React.CSSProperties}
 >
 {link ? (
 brandScope.isBrandedApp ? (
 <a href={link} className="underline-offset-2 hover:underline">
 {text}
 </a>
 ) : (
 <Link to={link as any} className="underline-offset-2 hover:underline">
 {text}
 </Link>
 )
 ) : (
 <span>{text}</span>
 )}
 </div>
 );
}
