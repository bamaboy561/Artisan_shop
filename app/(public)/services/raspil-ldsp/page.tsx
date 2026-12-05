import type { Metadata } from "next";

import { ServiceLandingPage } from "@/features/services/service-landing-page";
import { serviceLandings } from "@/features/services/service-landings";
import { createSeoMetadata } from "@/lib/seo";

const landing = serviceLandings["raspil-ldsp"];

export const metadata: Metadata = createSeoMetadata({
  title: landing.title,
  description: landing.description,
  path: `/services/${landing.slug}`,
});

export default function Page() {
  return <ServiceLandingPage landing={landing} />;
}
