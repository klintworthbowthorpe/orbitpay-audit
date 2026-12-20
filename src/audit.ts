export interface AuditCheck {
  id: string;
  passed: boolean;
  detail: string;
}

export interface SiteAuditReport {
  target: string;
  checkedAt: string;
  score: number;
  htmlLength: number;
  checks: AuditCheck[];
}

export function auditHtmlDocument(target: string, html: string, robotsPresent = false): SiteAuditReport {
  const lower = html.toLowerCase();
  const hasTitle = /<title>[^<]+<\/title>/i.test(html);
  const hasMetaDesc = lower.includes('name="description"') || lower.includes("name='description'");
  const hasCanonical = lower.includes('rel="canonical"') || lower.includes("rel='canonical'");
  const hasJsonLd = lower.includes("application/ld+json");
  const hasSafeExternalLinks = !(
    /target\s*=\s*["']_blank["']/i.test(html) && !/rel\s*=\s*["'][^"']*noopener/i.test(html)
  );
  const nonEmptyShell = html.replace(/<script[\s\S]*?<\/script>/gi, "").replace(/<[^>]+>/g, " ").trim().length >= 80;

  const checks: AuditCheck[] = [
    { id: "title_present", passed: hasTitle, detail: hasTitle ? "Document <title> present." : "Missing non-empty <title>." },
    { id: "meta_description", passed: hasMetaDesc, detail: hasMetaDesc ? "Meta description present." : "Missing <meta name=\"description\">." },
    { id: "canonical_link", passed: hasCanonical, detail: hasCanonical ? "Canonical link present." : "Missing <link rel=\"canonical\">." },
    { id: "json_ld", passed: hasJsonLd, detail: hasJsonLd ? "JSON-LD structured data detected." : "Missing application/ld+json schema." },
    { id: "safe_blank_links", passed: hasSafeExternalLinks, detail: hasSafeExternalLinks ? "No unsafe target=_blank links detected." : "Found target=_blank without rel=noopener." },
    { id: "raw_html_body", passed: nonEmptyShell, detail: nonEmptyShell ? "Raw HTML contains readable text (>=80 chars)." : "Raw HTML shell has insufficient text for crawlers." },
    { id: "robots_txt", passed: robotsPresent, detail: robotsPresent ? "robots.txt returned HTTP 200." : "robots.txt missing or unreachable." }
  ];

  const passedCount = checks.filter((c) => c.passed).length;
  const score = Math.round((passedCount / checks.length) * 100);

  return {
    target,
    checkedAt: new Date().toISOString(),
    score,
    htmlLength: html.length,
    checks
  };
}

export async function auditLiveUrl(url: string): Promise<SiteAuditReport> {
  const parsed = new URL(url);
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error("Only http:// and https:// targets are allowed.");
  }

  const res = await fetch(parsed.toString(), {
    signal: AbortSignal.timeout(10_000),
    headers: { "User-Agent": "OrbitPay-Audit/0.1 (Stellar Testnet Demo)" }
  });
  const html = await res.text();

  let robotsPresent = false;
  try {
    const robotsUrl = new URL("/robots.txt", parsed.origin);
    const robotsRes = await fetch(robotsUrl.toString(), { signal: AbortSignal.timeout(5_000) });
    robotsPresent = robotsRes.ok;
  } catch {
    robotsPresent = false;
  }

  return auditHtmlDocument(parsed.toString(), html, robotsPresent);
}
