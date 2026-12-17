import type { Metadata } from "next";
import { Suspense } from "react";
import { CardGallery } from "@/components/dev/card-gallery";

/**
 * /es/dev/cards: every module's card at every size of the panel's grid (1×1 to 4×8), with the
 * boxes a phone or a desktop gives them, and sample data in three amounts. For judging how a card
 * uses its room, and for anyone (or any agent) making a module: every size must make good use of
 * its box (docs/modules.md, "Every size").
 * A developer tool: the `.dev.tsx` extension keeps it out of production builds (next.config.ts),
 * nothing links to it, and its copy is English only.
 */
export const metadata: Metadata = {
  title: "Cards at every size",
  robots: { index: false, follow: false },
};

export default function CardsPage() {
  return (
    <Suspense>
      <CardGallery />
    </Suspense>
  );
}
