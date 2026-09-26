import type { QuotaRow } from "../data/mock";

interface Props {
  rows: QuotaRow[];
  paused: boolean;
}

function pct(r: QuotaRow): number {
  return Math.min(100, Math.round((r.used / r.limit) * 100));
}

export function QuotaBar({ rows, paused }: Props) {
  const hot = rows.filter((r) => pct(r) >= 90);

  return (
    <footer className="quota" data-paused={paused ? "true" : "false"}>
      <span className="quota__label">
        {paused
          ? "quota paused — pick a model"
          : hot.length > 0
            ? `${hot.map((r) => r.provider).join(", ")} low`
            : "quota"}
      </span>
      <div className="quota__rows">
        {rows.map((r) => {
          const p = pct(r);
          const isHot = p >= 90;
          return (
            <span key={r.id} className="quota__pill" title={`${r.provider} ${p}%`}>
              {r.provider} <span data-hot={isHot ? "true" : "false"}>{p}%</span>
            </span>
          );
        })}
      </div>
    </footer>
  );
}
