import Link from "next/link";

const PANEL = "https://panel.invalid";

/**
 * Link do adresu spoza kodu (np. z odpowiedzi modelu). Ścieżki panelu otwiera w aplikacji, https w nowej karcie,
 * a każdy inny adres (javascript:, http:, //host) pokazuje jako zwykły tekst.
 */
export function BezpiecznyLink({ href, className, children }: { href: string; className?: string; children: React.ReactNode }) {
  const url = URL.canParse(href, PANEL) ? new URL(href, PANEL) : null;
  if (href.startsWith("/") && url?.origin === PANEL) return <Link href={href} className={className}>{children}</Link>;
  if (/^https:\/\//i.test(href) && url) return <a href={url.href} target="_blank" rel="noopener" className={className}>{children}</a>;
  return <>{children}</>;
}
