import {
  useLayoutEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  X,
  ChevronLeft,
  Plus,
  ChartSpline,
  Check,
  type LucideIcon,
} from "lucide-react";
export type Icon = LucideIcon;
export function Glyph({
  icon: I,
  tone = "mint",
}: {
  icon: Icon;
  tone?: string;
}) {
  return (
    <span className={"glyph " + tone}>
      <I />
    </span>
  );
}
export function Row({
  title,
  info,
  icon,
  action,
  end,
  tone,
}: {
  title: ReactNode;
  info?: ReactNode;
  icon?: Icon;
  action?: () => void;
  end?: ReactNode;
  tone?: string;
}) {
  const content = (
    <>
      {icon && <Glyph icon={icon} tone={tone} />}
      <span className="grow">
        <strong>{title}</strong>
        {info && <small>{info}</small>}
      </span>
      {end}
      {action && <ChevronLeft size={17} />}
    </>
  );
  return action ? (
    <button className="row" onClick={action}>
      {content}
    </button>
  ) : (
    <div className="row">{content}</div>
  );
}
export function Add({ title, go }: { title: string; go: () => void }) {
  return (
    <button className="primary" onClick={go}>
      <Plus size={19} />
      {title}
    </button>
  );
}
export function Tabs({
  disabledItem,
  items,
  value,
  set,
}: {
  disabledItem?: string;
  items: string[];
  value: string;
  set: (v: string) => void;
}) {
  return (
    <div className="tabs">
      {items.map((i) => (
        <button
          type="button"
          key={i}
          disabled={i === disabledItem}
          aria-pressed={value === i}
          onClick={() => set(i)}
        >
          {i}
        </button>
      ))}
    </div>
  );
}
export function Toggle({
  label,
  on,
  set,
}: {
  label: string;
  on: boolean;
  set: (v: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      className="row"
      onClick={() => set(!on)}
    >
      {label}
      <span className="switch">{on && <Check size={14} />}</span>
    </button>
  );
}
export function Sheet({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const d = ref.current!;
    const trigger = document.activeElement;
    d.showModal();
    const viewport = window.visualViewport;
    function fit() {
      if (!viewport) return;
      d.style.maxHeight = viewport.height * 0.9 + "px";
      d.style.bottom =
        Math.max(0, innerHeight - viewport.height - viewport.offsetTop) + "px";
      if (d.contains(document.activeElement))
        document.activeElement?.scrollIntoView({ block: "nearest" });
    }
    fit();
    viewport?.addEventListener("resize", fit);
    viewport?.addEventListener("scroll", fit);

    return () => {
      viewport?.removeEventListener("resize", fit);
      viewport?.removeEventListener("scroll", fit);

      d.close();
      if (trigger instanceof HTMLElement) trigger.focus();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div className="sheet">
        <header>
          <h2>{title}</h2>
          <button aria-label="إغلاق" className="round" onClick={close}>
            <X />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
}
export function Empty({ children }: { children: ReactNode }) {
  return <p className="empty">{children}</p>;
}
export function Chart({
  values,
  label,
  mini = false,
  labels = [],
}: {
  values: number[];
  label: string;
  mini?: boolean;
  labels?: string[];
}) {
  const id = useId().replace(/:/g, "");
  const [index, pick] = useState<number>();
  if (values.length < 2)
    return mini ? null : <Empty>أضف قياسين لعرض الاتجاه</Empty>;
  const min = Math.min(...values),
    max = Math.max(...values);
  const points = values.map(
    (v, i) =>
      [
        4 + (i * 292) / (values.length - 1),
        max === min ? 46 : 78 - (64 * (v - min)) / (max - min),
      ] as const,
  );
  const line = points
    .map(([x, y], i) => {
      const prev = points[i - 1];
      if (!prev) return "M" + x + " " + y;
      const cx = (x + prev[0]) / 2;
      return " C" + cx + " " + prev[1] + " " + cx + " " + y + " " + x + " " + y;
    })
    .join("");
  const n = index !== undefined && points[index] ? index : points.length - 1;
  return (
    <div className={mini ? "mini" : "chart"} dir="ltr">
      <svg
        viewBox="0 0 300 96"
        preserveAspectRatio="none"
        role="img"
        aria-label={label + " " + values.join("، ")}
      >
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <stop stopColor="currentColor" stopOpacity=".28" />
            <stop offset="1" stopColor="currentColor" stopOpacity="0" />
          </linearGradient>
        </defs>
        {!mini &&
          [15, 46, 78].map((y) => (
            <path
              key={y}
              d={"M0 " + y + "H300"}
              stroke="currentColor"
              strokeOpacity=".22"
              strokeDasharray="3 5"
            />
          ))}
        <path d={line + " L296 96 H4 Z"} fill={"url(#" + id + ")"} />
        <path
          d={line}
          stroke="currentColor"
          fill="none"
          strokeWidth="2.5"
          vectorEffect="non-scaling-stroke"
        />
        {!mini && (
          <circle
            cx={points[n]![0]}
            cy={points[n]![1]}
            r="4"
            fill="currentColor"
          />
        )}
      </svg>
      {!mini && (
        <>
          <input
            type="range"
            aria-label={label}
            min={0}
            max={values.length - 1}
            value={n}
            onChange={(e) => pick(+e.target.value)}
          />
          <div className="between">
            <small>{labels[0]}</small>
            <b>
              <ChartSpline size={15} /> {values[n]} · {labels[n]}
            </b>
          </div>
        </>
      )}
    </div>
  );
}
