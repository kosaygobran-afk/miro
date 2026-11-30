export function StoreFloorPlanIcon({
  size,
  strokeWidth,
}: {
  size: number;
  strokeWidth: number;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      focusable="false"
    >
      <rect x="2.5" y="3.5" width="19" height="17" rx="1.5" />
      <path d="M2.5 11H10V3.5M10 11v3m0 4v2.5m5-9.5h6.5M10 14a4 4 0 0 1 4 4h-4" />
    </svg>
  );
}

export function StoreSystemDiagram({ label }: { label: string }) {
  return (
    <div className="sf-bundle-diagram">
      <svg
        viewBox="0 0 560 248"
        role="img"
        aria-label={label}
        focusable="false"
      >
        <g
          fill="none"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <g data-feature-tone="gold" stroke="currentColor">
            <path d="M141 124h75" opacity=".72" />
            <rect
              className="sf-diagram-tile"
              x="25"
              y="77"
              width="116"
              height="94"
              rx="17"
            />
            <g transform="translate(54 94)">
              <path d="M11 8h34l10 8v16l-10 8H11a8 8 0 0 1-8-8V16a8 8 0 0 1 8-8Z" />
              <path d="M34 8v32m8-22h5m-5 7h8M14 40v8H5m0-7v15" />
              <rect x="9" y="15" width="18" height="18" rx="6" />
              <circle
                cx="18"
                cy="24"
                r="3.5"
                fill="currentColor"
                stroke="none"
              />
            </g>
            <circle cx="141" cy="124" r="3.5" fill="currentColor" />
          </g>
          <g data-feature-tone="blue" stroke="currentColor">
            <path
              d="M344 106h25a14 14 0 0 0 14-14V78a14 14 0 0 1 14-14h23"
              opacity=".72"
            />
            <rect
              className="sf-diagram-tile"
              x="420"
              y="19"
              width="116"
              height="90"
              rx="17"
            />
            <g transform="translate(453 39)">
              <path d="M0 49V1h29v48H0Zm6 0V7l17 4v34L6 49Zm11-23h1" />
              <rect x="36" y="15" width="15" height="25" rx="4" />
              <path d="M40 21h7m-7 6h1m5 0h1m-7 6h1m5 0h1" />
            </g>
            <circle cx="420" cy="64" r="3.5" fill="currentColor" />
          </g>
          <g data-feature-tone="teal" stroke="currentColor">
            <path
              d="M344 142h25a14 14 0 0 1 14 14v14a14 14 0 0 0 14 14h23"
              opacity=".72"
            />
            <rect
              className="sf-diagram-tile"
              x="420"
              y="139"
              width="116"
              height="90"
              rx="17"
            />
            <g transform="translate(448 158)">
              <path d="M8 14a34 34 0 0 1 44 0M16 22a22 22 0 0 1 28 0m-20 8a10 10 0 0 1 12 0" />
              <rect x="2" y="36" width="56" height="15" rx="5" />
              <path d="M10 43.5h4m5 0h4m5 0h4m14 0h3" />
            </g>
            <circle cx="420" cy="184" r="3.5" fill="currentColor" />
          </g>
          <g stroke="var(--border-control)">
            <rect
              x="216"
              y="85"
              width="128"
              height="78"
              rx="15"
              fill="var(--surface-elevated)"
            />
            <path d="M229 116h102" stroke="var(--border-subtle)" />
            <path
              d="M233 141v-12h17v12h-4v4h-9v-4h-4Zm26 0v-12h17v12h-4v4h-9v-4h-4Zm26 0v-12h17v12h-4v4h-9v-4h-4Zm26 0v-12h17v12h-4v4h-9v-4h-4Z"
              strokeWidth="2"
            />
          </g>
          <circle
            data-feature-tone="gold"
            cx="216"
            cy="124"
            r="3.5"
            fill="currentColor"
          />
          <circle
            data-feature-tone="blue"
            cx="344"
            cy="106"
            r="3.5"
            fill="currentColor"
          />
          <circle
            data-feature-tone="teal"
            cx="344"
            cy="142"
            r="3.5"
            fill="currentColor"
          />
          <path data-feature-tone="gold" d="M233 101h4" stroke="currentColor" />
          <path data-feature-tone="blue" d="M245 101h4" stroke="currentColor" />
          <path data-feature-tone="teal" d="M257 101h4" stroke="currentColor" />
        </g>
      </svg>
    </div>
  );
}
