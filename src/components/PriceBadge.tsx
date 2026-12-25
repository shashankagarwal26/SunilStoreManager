import { PRICE_SOURCE_TONE } from "@/lib/labels";
import type { ResolvedPrice } from "@/lib/types";
import { Badge } from "./Badge";

/** Shows which pricing rule decided a price, or a clear "blocked" badge. */
export function PriceBadge({
  resolved,
}: {
  resolved: Pick<ResolvedPrice, "resolved" | "source" | "label">;
}) {
  if (!resolved.resolved || !resolved.source) {
    return <Badge tone="red">{resolved.label}</Badge>;
  }
  return <Badge tone={PRICE_SOURCE_TONE[resolved.source]}>{resolved.label}</Badge>;
}
