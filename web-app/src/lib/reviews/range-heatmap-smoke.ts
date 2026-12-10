import assert from "node:assert/strict";
import { reviewEquityRequest } from "@/lib/reviews/equity";
import {
  rangeCategoryCount,
  rangeComboCount,
  rangeRows,
} from "@/lib/reviews/range-heatmap";
import { reviewTemplates } from "@/lib/reviews/templates";

for (const template of reviewTemplates) {
  const visibleCards = [...template.heroCards, ...template.board];
  const uniqueCards = new Set(
    visibleCards.map((card) => `${card.rank}${card.suit}`),
  );
  assert.equal(
    uniqueCards.size,
    visibleCards.length,
    `${template.id} reuses a visible card`,
  );

  const total = rangeComboCount(template.range);
  const categoryTotal = ["value", "call", "bluff"].reduce(
    (sum, category) => sum + rangeCategoryCount(
      template.range,
      category as "value" | "call" | "bluff",
    ),
    0,
  );

  assert.equal(total, categoryTotal, `${template.id} has mismatched category totals`);
  assert.equal(rangeRows(template.range).flat().length, 169);
  assert.ok(total > 0, `${template.id} has an empty range`);
}

assert.equal(rangeComboCount(reviewTemplates[0].range), 96);
assert.equal(rangeComboCount(reviewTemplates[1].range), 130);

const riverRequest = reviewEquityRequest(
  reviewTemplates[0].heroCards,
  reviewTemplates[0].board,
  reviewTemplates[0].range,
);
assert.equal(riverRequest.ranges[0], "JcQs");
assert.equal(riverRequest.board, "AsQhJd9h3d");
assert.equal(riverRequest.ranges.length, 2);
assert.equal(riverRequest.iterations, 5_000);

const multiwayRequest = reviewEquityRequest(
  reviewTemplates[4].heroCards,
  reviewTemplates[4].board,
  reviewTemplates[4].range,
);
assert.equal(multiwayRequest.ranges.length, 3);
assert.equal(multiwayRequest.ranges[1], multiwayRequest.ranges[2]);

console.log("Range heatmap smoke test passed.");
