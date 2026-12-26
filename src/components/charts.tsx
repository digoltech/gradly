export type ChartDatum = { label: string; value: number };

const format = (value: number) => value.toLocaleString("en-IN");

/**
 * Vertical bars (kit p9 enrollment trend). The last bar is highlighted by default.
 * An sr-only table carries the same numbers for screen readers.
 */
export function BarChart({
  data,
  caption,
  highlight = data.length - 1,
  height = 200,
}: {
  data: ChartDatum[];
  caption: string;
  highlight?: number;
  height?: number;
}) {
  if (!data.length)
    return (
      <p className="py-6 text-sm text-muted-foreground">
        No data for this period yet.
      </p>
    );
  const max = Math.max(...data.map((d) => d.value), 1);
  return (
    <figure className="grid gap-2">
      <div className="bar-chart" style={{ height }} aria-hidden="true">
        {data.map((d, i) => (
          <div key={d.label} data-highlight={i === highlight}>
            <b className="tabular-nums">{format(d.value)}</b>
            <i
              style={{
                height: `${Math.max((d.value / max) * 100, d.value ? 4 : 0)}%`,
              }}
            />
            <span>{d.label}</span>
          </div>
        ))}
      </div>
      <table className="sr-only">
        <caption>{caption}</caption>
        <tbody>
          {data.map((d) => (
            <tr key={d.label}>
              <th scope="row">{d.label}</th>
              <td>{format(d.value)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}

/** Labelled horizontal bars (kit p9 course performance). `max` defaults to 100 for percentages. */
export function BarList({
  data,
  max = 100,
  suffix = "%",
  label,
}: {
  data: ChartDatum[];
  max?: number;
  suffix?: string;
  label: string;
}) {
  if (!data.length)
    return (
      <p className="py-6 text-sm text-muted-foreground">
        No data for this period yet.
      </p>
    );
  return (
    <ul className="bar-list" aria-label={label}>
      {data.map((d) => (
        <li key={d.label}>
          <span className="flex justify-between gap-3 text-sm font-semibold">
            <span className="truncate">{d.label}</span>
            <span className="tabular-nums">
              {format(d.value)}
              {suffix}
            </span>
          </span>
          <span className="progress-track mt-2 block" aria-hidden="true">
            <span
              className="progress-fill block"
              style={{
                width: `${Math.min((d.value / (max || 1)) * 100, 100)}%`,
              }}
            />
          </span>
        </li>
      ))}
    </ul>
  );
}
