import type { Metadata } from "next";
import { notFound } from "next/navigation";
import TramaPricing from "../../../../components/v2/TramaPricing";
import { Eyebrow, Section } from "../../../../components/v2/sections/shared";
import { pageMetadata, type Lang } from "../../../../lib/seo";
import { loadTramaOffers } from "../../../../lib/trama-offers";

export const revalidate = 300;

// The site has no Trama download page yet; replace when one exists.
const DOWNLOAD_HREF = "/privacy#trama";

const TITLE = "Precios de Trama — ModularIoT";
const DESCRIPTION =
  "Planes de Trama, el tablero infinito con datos en vivo que manejas con tu propia aplicación de IA. Precios en CLP.";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ lang: Lang }>;
}): Promise<Metadata> {
  const { lang } = await params;
  const meta = pageMetadata({
    lang,
    path: "/trama/precios",
    title: TITLE,
    description: DESCRIPTION,
  });
  return { ...meta, alternates: { canonical: "/es/trama/precios" } };
}

export default async function TramaPreciosPage({
  params,
}: {
  params: Promise<{ lang: string }>;
}) {
  const { lang } = await params;
  if (lang !== "es") notFound();
  const offers = await loadTramaOffers();

  return (
    <main>
      <Section contentClassName="py-12 sm:py-16">
        <Eyebrow>Trama</Eyebrow>
        <h1 className="text-ink-1 mt-4 text-4xl font-semibold tracking-[-0.02em] sm:text-5xl">
          Precios
        </h1>
        <p className="text-ink-2 mt-4 max-w-[60ch] text-[17px] leading-relaxed">
          Trama es una aplicación de escritorio: un tablero infinito con datos
          en vivo que manejas con tu propia aplicación de IA.
        </p>
        <div className="mt-10">
          <TramaPricing
            offers={offers}
            downloadHref={DOWNLOAD_HREF}
            contactHref={`/${lang}/contacto?intent=cotizar`}
          />
        </div>
      </Section>
    </main>
  );
}
