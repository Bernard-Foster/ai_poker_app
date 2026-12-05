const ranks = ["A", "K", "Q", "J", "T", "9", "8", "7", "6", "5", "4", "3", "2"];

export function RangeMatrix({ activeRange }: { activeRange: string }) {
  const active = activeRange.trim().length > 0;

  return (
    <div className="range-matrix" aria-label="Hand range grid">
      {ranks.flatMap((first, row) =>
        ranks.map((second, column) => {
          const suited = column > row;
          const pair = column === row;
          const label = `${first}${second}${pair ? "" : suited ? "s" : "o"}`;
          const strength = row + column;
          const selected = active && (strength < 5 || (suited && strength < 9) || pair);

          return (
            <span
              className={`range-matrix-cell ${selected ? "range-matrix-cell--selected" : ""}`}
              key={label}
              title={label}
            >
              {label}
            </span>
          );
        }),
      )}
    </div>
  );
}
