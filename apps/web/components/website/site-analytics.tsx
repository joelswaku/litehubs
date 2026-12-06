import Script from "next/script";

/**
 * Google Analytics 4 for one customer website. Rendered only on that site's
 * own domain, with that site's own measurement id (validated as G-XXXX), so a
 * tenant's analytics never load on LiteHubs or on another tenant's domain.
 * Loaded after the page is interactive: it never delays the first paint.
 */
export function SiteAnalytics({ measurementId }: { measurementId: string }) {
  if (!/^G-[A-Z0-9]{4,20}$/.test(measurementId)) return null;
  return (
    <>
      <Script src={`https://www.googletagmanager.com/gtag/js?id=${measurementId}`} strategy="afterInteractive" />
      <Script id={`ga4-${measurementId}`} strategy="afterInteractive">
        {`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${measurementId}',{anonymize_ip:true});`}
      </Script>
    </>
  );
}
