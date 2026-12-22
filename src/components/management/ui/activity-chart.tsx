import { useId, useState } from "react";
import { useAnimationSettings } from "@/components/motion/animation-provider";
import styles from "./activity-chart.module.css";

type Series = {
  label: string;
  values: number[];
  tone: "gold" | "teal" | "cyan" | "violet" | "salesPos" | "salesWebsite";
};

/** Daily aggregates: retain exact values in a keyboard-accessible data table. */
export function ActivityChart({
  days,
  series,
  locale,
  unit,
  note,
  kind = "bar",
}: {
  days: string[];
  series: Series[];
  locale: "en" | "he";
  unit: string;
  note: string;
  kind?: "bar" | "line";
}) {
  const he = locale === "he";
  const enhanced = useAnimationSettings().appearanceVersion === "2";
  const hint = useId();
  const [highlighted, setHighlighted] = useState<string | null>(null);
  const active = highlighted === null ? -1 : days.indexOf(highlighted);
  const selected = active >= 0 ? active : days.length - 1;
  const number = new Intl.NumberFormat(he ? "he-IL" : "en-IL", {
    maximumFractionDigits: 2,
  });
  const maximum = Math.max(
    1,
    ...series.flatMap((item) => item.values.map(Math.abs)),
  );
  const step = Math.max(1, 10 ** Math.floor(Math.log10(maximum)) / 2);
  const tickStep = Math.max(1, Math.ceil(maximum / 4 / step) * step);
  const ceiling = tickStep * 4;
  const hasNegative = series.some((item) =>
    item.values.some((value) => value < 0),
  );
  const floor = hasNegative ? -ceiling : 0;
  const y = (value: number) =>
    220 - ((value - floor) / (ceiling - floor)) * 190;
  // Keep common reporting periods legible at a glance. Space out date labels
  // on longer series while preserving every value, including exact daily rows.
  const origin = Math.max(76, number.format(ceiling).length * 7 + 24);
  const width = Math.max(640, days.length * (enhanced ? 20 : 64) + origin);
  const slot = (width - origin - 8) / Math.max(1, days.length);
  const x = (index: number) => origin + (index + 0.5) * slot;
  const interval = Math.max(1, Math.ceil(62 / slot));
  const date = (day: string) =>
    new Date(`${day}T12:00:00Z`).toLocaleDateString(he ? "he-IL" : "en-IL", {
      day: "2-digit",
      month: "short",
      timeZone: "UTC",
    });
  return (
    <div className={styles.root}>
      <div
        className={styles.legend}
        role={enhanced ? "status" : undefined}
        aria-atomic="true"
      >
        <span>{unit}</span>
        {enhanced && days[selected] && (
          <time dateTime={days[selected]}>{date(days[selected])}</time>
        )}
        {series.map((item) => (
          <span key={item.label}>
            <i className={styles[item.tone]} />
            {item.label}
            {enhanced && (
              <strong dir="ltr">
                {number.format(item.values[selected] ?? 0)}
              </strong>
            )}
          </span>
        ))}
      </div>
      {enhanced && (
        <span id={hint} className="sr-only">
          {he
            ? "השתמשו בחצים ימינה ושמאלה לבדיקת הערכים בכל יום."
            : "Use the left and right arrow keys to inspect daily values."}
        </span>
      )}
      <div
        className={styles.scroll}
        aria-describedby={enhanced ? hint : undefined}
        onKeyDown={(event) => {
          if (
            !enhanced ||
            event.altKey ||
            event.ctrlKey ||
            event.metaKey ||
            event.shiftKey
          )
            return;
          const index =
            event.key === "ArrowLeft"
              ? Math.max(0, selected - 1)
              : event.key === "ArrowRight"
                ? Math.min(days.length - 1, selected + 1)
                : event.key === "Home"
                  ? 0
                  : event.key === "End"
                    ? days.length - 1
                    : null;
          if (index === null || !days[index]) return;
          event.preventDefault();
          setHighlighted(days[index]);
          const region = event.currentTarget;
          const point = (x(index) / width) * region.scrollWidth;
          if (
            point < region.scrollLeft + 20 ||
            point > region.scrollLeft + region.clientWidth - 20
          )
            region.scrollLeft = point - region.clientWidth / 2;
        }}
        dir="ltr"
        tabIndex={0}
        role="region"
        aria-label={he ? "תרשים יומי, ניתן לגלילה" : "Daily chart, scrollable"}
      >
        <svg
          viewBox={`0 0 ${width} 260`}
          style={{ minWidth: enhanced ? width * 0.83 : width }}
          className={styles.chart}
          role="img"
          aria-label={`${unit}. ${note}`}
        >
          {[0, 1, 2, 3, 4].map((tick) => {
            const value = floor + ((ceiling - floor) * tick) / 4;
            return (
              <g key={tick}>
                <line
                  x1={origin - 8}
                  x2={width - 8}
                  y1={y(value)}
                  y2={y(value)}
                  className={styles.grid}
                />
                <text x={origin - 18} y={y(value) + 4} textAnchor="end">
                  {number.format(value)}
                </text>
              </g>
            );
          })}
          {kind === "line"
            ? series.map((item, seriesIndex) => (
                <polyline
                  key={item.label}
                  fill="none"
                  strokeWidth="2.5"
                  strokeDasharray={
                    enhanced && seriesIndex === 1 ? "7 5" : undefined
                  }
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  className={`${styles[item.tone]} ${styles.line}`}
                  points={days
                    .map(
                      (_, index) => `${x(index)},${y(item.values[index] ?? 0)}`,
                    )
                    .join(" ")}
                />
              ))
            : null}
          {days.map((day, index) => (
            <g
              key={day}
              onPointerEnter={enhanced ? () => setHighlighted(day) : undefined}
            >
              {enhanced && (
                <rect
                  x={x(index) - slot / 2}
                  y={20}
                  width={slot}
                  height={212}
                  rx={6}
                  className={styles.hitArea}
                  data-selected={selected === index}
                />
              )}
              {series.map((item, seriesIndex) => {
                const value = item.values[index] ?? 0;
                const barWidth = Math.min(24, slot / (series.length + 1));
                return kind === "line" ? (
                  <circle
                    key={item.label}
                    cx={x(index)}
                    cy={y(value)}
                    r={enhanced ? (index === selected ? 5 : 3.3) : 4}
                    stroke={enhanced ? "var(--surface)" : undefined}
                    strokeWidth={enhanced ? 1.4 : undefined}
                    className={styles[item.tone]}
                  >
                    <title>
                      {date(day)} · {item.label}: {number.format(value)}
                    </title>
                  </circle>
                ) : (
                  <rect
                    key={item.label}
                    x={x(index) + (seriesIndex - series.length / 2) * barWidth}
                    y={Math.min(y(value), y(0))}
                    width={barWidth - 3}
                    height={Math.abs(y(value) - y(0))}
                    rx="3"
                    className={styles[item.tone]}
                  >
                    <title>
                      {date(day)} · {item.label}: {number.format(value)}
                    </title>
                  </rect>
                );
              })}
              {(!enhanced || index % interval === 0) && (
                <text
                  x={x(index)}
                  y="246"
                  textAnchor={
                    enhanced && x(index) > width - 36 ? "end" : "middle"
                  }
                >
                  {date(day)}
                </text>
              )}
            </g>
          ))}
        </svg>
      </div>
      <p className={styles.note}>{note}</p>
      <details className={styles.details}>
        <summary>
          {he ? "הצגת הנתונים המדויקים לפי יום" : "View exact daily figures"}
        </summary>
        <div className={styles.scroll}>
          <table>
            <caption className="mgmt-visually-hidden">{unit}</caption>
            <thead>
              <tr>
                <th scope="col">{he ? "תאריך" : "Date"}</th>
                {series.map((item) => (
                  <th scope="col" key={item.label}>
                    {item.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {days.map((day, index) => (
                <tr key={day}>
                  <th scope="row">
                    <time dateTime={day}>{date(day)}</time>
                  </th>
                  {series.map((item) => (
                    <td key={item.label}>
                      {number.format(item.values[index] ?? 0)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
