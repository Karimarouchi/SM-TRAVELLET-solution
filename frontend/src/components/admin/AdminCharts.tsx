import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useEffect, useId, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import type { AdminDashboard } from "@/lib/auth";
import { FunnelChart } from "@/components/ui/funnel-chart";
import { type ChartConfig, ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent } from "@/components/ui/area-chart";

// ── Brand palette ──────────────────────────────────────────────────────────────
const BRAND = "#6d28d9";
const VIOLET_400 = "#a78bfa";
const VIOLET_300 = "#c4b5fd";
const EMERALD = "#10b981";
const AMBER = "#f59e0b";
const ROSE = "#f43f5e";
const SKY = "#0ea5e9";

const PIE_COLORS = [BRAND, VIOLET_400, VIOLET_300, SKY, EMERALD, AMBER, ROSE, "#8b5cf6"];

// ── Shared tooltip style ───────────────────────────────────────────────────────
const TooltipStyle = {
  backgroundColor: "#ffffff",
  border: "1px solid #e2e8f0",
  borderRadius: 12,
  padding: "8px 12px",
  boxShadow: "0 4px 24px rgba(109,40,217,.10)",
  fontSize: 12,
};

// ─────────────────────────────────────────────────────────────────────────────
//  1. Pie chart – destinations
// ─────────────────────────────────────────────────────────────────────────────

interface DestinationsPieChartProps {
  destinations: AdminDashboard["destinations"];
}

function CustomPieLabel({
  cx,
  cy,
  midAngle,
  innerRadius,
  outerRadius,
  percent,
}: {
  cx: number;
  cy: number;
  midAngle: number;
  innerRadius: number;
  outerRadius: number;
  percent: number;
  name: string;
}) {
  if (percent < 0.05) return null;
  const RADIAN = Math.PI / 180;
  const radius = innerRadius + (outerRadius - innerRadius) * 0.55;
  const x = cx + radius * Math.cos(-midAngle * RADIAN);
  const y = cy + radius * Math.sin(-midAngle * RADIAN);
  return (
    <text x={x} y={y} fill="white" textAnchor="middle" dominantBaseline="central" fontSize={11} fontWeight={700}>
      {`${(percent * 100).toFixed(0)}%`}
    </text>
  );
}

export function DestinationsPieChart({ destinations, emptyLabel = "Aucune destination renseignée pour le moment." }: DestinationsPieChartProps & { emptyLabel?: string }) {
  if (!destinations.length)
    return <EmptyState label={emptyLabel} />;

  const data = destinations.map((d) => ({ name: d.name, value: d.count }));

  return (
    <div className="h-[300px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <defs>
            {PIE_COLORS.map((color, i) => (
              <radialGradient key={i} id={`pie-grad-${i}`} cx="30%" cy="30%" r="70%">
                <stop offset="0%" stopColor={color} stopOpacity={0.95} />
                <stop offset="100%" stopColor={color} stopOpacity={0.7} />
              </radialGradient>
            ))}
          </defs>
          <Pie
            data={data}
            cx="50%"
            cy="50%"
            innerRadius={60}
            outerRadius={115}
            paddingAngle={3}
            dataKey="value"
            labelLine={false}
            label={CustomPieLabel as unknown as React.ReactElement}
            strokeWidth={0}
          >
            {data.map((_, idx) => (
              <Cell
                key={idx}
                fill={`url(#pie-grad-${idx % PIE_COLORS.length})`}
                stroke="none"
              />
            ))}
          </Pie>
          <Tooltip
            contentStyle={TooltipStyle}
            formatter={(value, name) => [`${value} étudiant${Number(value) > 1 ? "s" : ""}`, name]}
          />
          <Legend
            iconType="circle"
            iconSize={8}
            formatter={(value) => <span style={{ fontSize: 11, color: "#64748b" }}>{value}</span>}
          />
        </PieChart>
      </ResponsiveContainer>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
//  2. Entonnoir de conversion réel (chaque étape ⊆ la précédente)
// ─────────────────────────────────────────────────────────────────────────────

// Une couleur par étape ; chaque étape passe en dégradé vers la couleur de la suivante.
const FUNNEL_COLORS = ["#7c3aed", "#6366f1", SKY, AMBER, EMERALD];
// Libellés courts dans le graphique (les libellés complets restent dans la légende).
const FUNNEL_SHORT: Record<string, string> = {
  inscrits: "Inscrits",
  onboarding_complete: "Onboarding",
  candidature: "Candidature",
  accepte: "Acceptés",
  visa_obtenu: "Visa obtenu",
};

interface ConversionFunnelChartProps {
  funnel: AdminDashboard["funnel"];
}

export function ConversionFunnelChart({ funnel }: ConversionFunnelChartProps) {
  const [hovered, setHovered] = useState<number | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const [compact, setCompact] = useState(false);

  const ready = funnel.length > 0 && (funnel[0]?.count ?? 0) > 0;

  // Sur un écran étroit, les libellés sous l'entonnoir se chevaucheraient : la légende suffit.
  // (Relancé quand les données arrivent : avant, c'est l'état vide qui est affiché, sans boîte à mesurer.)
  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const ro = new ResizeObserver(([entry]) => setCompact((entry?.contentRect.width ?? 0) < 460));
    ro.observe(box);
    return () => ro.disconnect();
  }, [ready]);

  if (!funnel.length) return <EmptyState label="Aucune donnée de conversion." />;
  if (!funnel[0]?.count) return <EmptyState label="Aucun étudiant inscrit pour le moment." />;

  const reference = funnel[0].count;
  const colorAt = (i: number) => FUNNEL_COLORS[i % FUNNEL_COLORS.length];
  // Dégradé vers la couleur de l'étape suivante ; la dernière (visa obtenu) reste dans le vert.
  const nextColorAt = (i: number) => (i + 1 < funnel.length ? colorAt(i + 1) : "#14b8a6");
  const data = funnel.map((stage, i) => ({
    label: FUNNEL_SHORT[stage.key] ?? stage.label,
    value: stage.count,
    gradient: [
      { offset: "0%", color: colorAt(i) },
      { offset: "100%", color: nextColorAt(i) },
    ],
  }));

  return (
    <div ref={boxRef} className="w-full">
      <FunnelChart
        data={data}
        layers={3}
        hoveredIndex={hovered}
        onHoverChange={setHovered}
        showLabels={!compact}
        className="mx-auto max-w-3xl"
      />
      <ol className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
        {funnel.map((stage, i) => {
          const percent = Math.round((stage.count / reference) * 100);
          const previous = i > 0 ? funnel[i - 1] : null;
          const dropOff = previous && previous.count > 0 ? Math.round(((previous.count - stage.count) / previous.count) * 100) : null;
          return (
            <li
              key={stage.key}
              onMouseEnter={() => setHovered(i)}
              onMouseLeave={() => setHovered(null)}
              className={cn(
                "rounded-xl border bg-white px-3 py-2 transition",
                hovered === i ? "border-transparent shadow-md ring-2" : "border-line",
                hovered !== null && hovered !== i && "opacity-50"
              )}
              style={hovered === i ? { ["--tw-ring-color" as string]: colorAt(i) } : undefined}
            >
              <div className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: `linear-gradient(135deg, ${colorAt(i)}, ${nextColorAt(i)})` }} />
                <span className="min-w-0 text-[11px] font-semibold leading-tight text-mid">{stage.label}</span>
              </div>
              <p className="mt-1 font-display text-lg font-extrabold leading-none text-dark">
                {stage.count.toLocaleString("fr-FR")} <span className="text-xs font-bold text-muted">· {percent}%</span>
              </p>
              <p className="mt-1 text-[10px] font-semibold">
                {dropOff === null ? (
                  <span className="text-muted">Point de départ</span>
                ) : dropOff > 0 ? (
                  <span className="text-rose-500" title="Part des étudiants perdus depuis l'étape précédente">−{dropOff}% perdus</span>
                ) : (
                  <span className="text-emerald-600">Aucune perte</span>
                )}
              </p>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
//  3. Area chart – student growth over months
// ─────────────────────────────────────────────────────────────────────────────

type GrowthPoint = { month: string; current: number; previous: number };

interface GrowthAreaChartProps {
  data: GrowthPoint[];
  currentYear?: number;
}

// Style « dégradé » : aires en fondu, trait en pointillés. Les deux années sont
// SUPERPOSÉES (pas empilées) : empiler fausserait la comparaison d'une année à l'autre.
export function GrowthAreaChart({ data, currentYear = new Date().getFullYear() }: GrowthAreaChartProps) {
  const prevYear = currentYear - 1;
  const uid = useId().replace(/:/g, "");
  const config = {
    current: { label: String(currentYear), color: BRAND },
    previous: { label: String(prevYear), color: VIOLET_400 },
  } satisfies ChartConfig;

  if (!data.length) return <EmptyState label="Aucune inscription pour le moment." />;

  const last = data[data.length - 1];
  const plural = (n: number) => `${n.toLocaleString("fr-FR")} inscrit${n > 1 ? "s" : ""}`;

  return (
    <div className="w-full">
      <div className="mb-3 flex flex-wrap gap-2">
        {([["current", last.current], ["previous", last.previous]] as const).map(([key, value]) => (
          <div key={key} className="flex items-center gap-2 rounded-xl border border-line bg-slate-50/70 px-3 py-1.5">
            <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: config[key].color }} />
            <span className="text-[11px] font-semibold text-muted">{config[key].label}</span>
            <span className="font-display text-sm font-extrabold text-dark">{plural(value)}</span>
          </div>
        ))}
        <span className="self-center text-[11px] text-muted">cumul à fin {last.month.toLowerCase()}</span>
      </div>
      <ChartContainer config={config} className="aspect-auto h-[280px] w-full">
        <AreaChart accessibilityLayer data={data} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
          <defs>
            {(["current", "previous"] as const).map((key) => (
              <linearGradient key={key} id={`${uid}-grad-${key}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor={`var(--color-${key})`} stopOpacity={key === "current" ? 0.5 : 0.35} />
                <stop offset="95%" stopColor={`var(--color-${key})`} stopOpacity={0.05} />
              </linearGradient>
            ))}
          </defs>
          <CartesianGrid vertical={false} strokeDasharray="3 3" stroke="#e2e8f0" />
          <XAxis dataKey="month" tickLine={false} axisLine={false} tickMargin={8} />
          <YAxis tickLine={false} axisLine={false} width={36} allowDecimals={false} />
          <ChartTooltip
            cursor={{ stroke: BRAND, strokeOpacity: 0.35, strokeDasharray: "4 4" }}
            content={<ChartTooltipContent itemOrder={["current", "previous"]} labelFormatter={(label) => `${label} · inscriptions cumulées`} valueFormatter={(v) => plural(Number(v))} />}
          />
          <ChartLegend content={<ChartLegendContent />} />
          <Area
            dataKey="previous"
            type="monotone"
            fill={`url(#${uid}-grad-previous)`}
            stroke="var(--color-previous)"
            strokeWidth={1.5}
            strokeDasharray="3 3"
            dot={false}
            activeDot={{ r: 4, fill: VIOLET_400, stroke: "white", strokeWidth: 2 }}
          />
          <Area
            dataKey="current"
            type="monotone"
            fill={`url(#${uid}-grad-current)`}
            stroke="var(--color-current)"
            strokeWidth={1.8}
            strokeDasharray="3 3"
            dot={false}
            activeDot={{ r: 5, fill: BRAND, stroke: "white", strokeWidth: 2 }}
          />
        </AreaChart>
      </ChartContainer>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
//  4. Radial bar chart – pipeline progress
// ─────────────────────────────────────────────────────────────────────────────

interface PipelineRadialChartProps {
  pipeline: AdminDashboard["pipeline"];
}

const PIPELINE_COLORS = [BRAND, EMERALD, AMBER, ROSE, SKY];

// Liste de barres horizontales plutôt qu'un radial à anneaux concentriques :
// le radial empilait 5 étapes qui ne sont PAS des parts d'un même tout
// (onboarding et affectation sont deux répartitions différentes du même
// total), ce qui rendait la lecture trompeuse. Ici chaque étape est une
// ligne indépendante avec son effectif et son % du total d'inscrits — un
// admin comprend d'un coup d'œil sans avoir à décoder une légende de couleurs.
export function PipelineRadialChart({ pipeline }: PipelineRadialChartProps) {
  if (!pipeline.length) return <EmptyState label="Aucune étape dans le pipeline." />;

  const reference = pipeline[0]?.count || Math.max(...pipeline.map((p) => p.count), 1);

  return (
    <div className="space-y-4 py-1">
      {pipeline.map((stage, i) => {
        const percent = reference ? Math.round((stage.count / reference) * 100) : 0;
        const color = PIPELINE_COLORS[i % PIPELINE_COLORS.length];
        return (
          <div key={stage.key}>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <span className="text-sm font-semibold text-dark">{stage.label}</span>
              <span className="shrink-0 text-xs font-bold text-muted">
                {stage.count} <span className="text-mid">· {percent}%</span>
              </span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full rounded-full transition-all duration-500"
                style={{ width: `${Math.min(percent, 100)}%`, backgroundColor: color }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
//  5. KPI trend sparkline (mini area)
// ─────────────────────────────────────────────────────────────────────────────

interface SparklineProps {
  data: number[];
  color?: string;
  className?: string;
}

export function Sparkline({ data, color = BRAND, className }: SparklineProps) {
  const chartData = data.map((v, i) => ({ i, v }));
  return (
    <div className={cn("h-10 w-24", className)}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={chartData} margin={{ top: 2, right: 0, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id={`spark-${color.replace("#", "")}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity={0.3} />
              <stop offset="100%" stopColor={color} stopOpacity={0} />
            </linearGradient>
          </defs>
          <Area
            type="monotone"
            dataKey="v"
            stroke={color}
            strokeWidth={1.5}
            fill={`url(#spark-${color.replace("#", "")})`}
            dot={false}
            isAnimationActive={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
//  Helpers
// ─────────────────────────────────────────────────────────────────────────────

function EmptyState({ label }: { label: string }) {
  return (
    <div className="flex h-48 items-center justify-center">
      <p className="text-sm text-muted">{label}</p>
    </div>
  );
}

