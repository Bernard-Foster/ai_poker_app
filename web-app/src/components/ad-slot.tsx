type AdSlotProps = {
  placement: "sidebar" | "feed" | "footer";
};

const placementLabels = {
  sidebar: "Sidebar advertisement",
  feed: "Inline advertisement",
  footer: "Footer advertisement",
} as const;

export function AdSlot({ placement }: AdSlotProps) {
  return (
    <aside
      aria-label={placementLabels[placement]}
      className={`ad-slot ad-slot--${placement}`}
      data-ad-placement={placement}
    >
      <span>Sponsored</span>
    </aside>
  );
}
