import { StatTile } from "@/components/admin/performance-ui";
import { Amount } from "@/components/ui/hidden-amounts";
import { formatMoney, type Currency, type FinanceStats } from "@/lib/auth";
import { cn } from "@/lib/utils";
import { ChevronDown, ChevronUp } from "lucide-react";
import { motion } from "motion/react";
import { useState } from "react";
import { Link } from "react-router-dom";

// Statistiques complémentaires de l'aperçu Finance :
// 1) situation à aujourd'hui (recouvrement, impayés, paiements partiels) ;
// 2) répartition de l'encaissé de la période (universités, genre, session, région, niveau) et remises.

type Row = { name: string; collected: number; students: number };

const pct = (part: number, total: number) => (total > 0 ? Math.round((part / total) * 100) : 0);
const studentLink = (id: string) => `/admin/finance?tab=paiements&student=${id}`;

function group(rows: FinanceStats["dimensions"], currency: Currency, prefix: string, key: (r: FinanceStats["dimensions"][number]) => string): Row[] {
  const map = new Map<string, { collected: number; students: Set<string> }>();
  for (const r of rows) {
    if (r.currency !== currency || !r.month.startsWith(prefix)) continue;
    const name = key(r);
    const entry = map.get(name) || { collected: 0, students: new Set<string>() };
    entry.collected += r.collected;
    entry.students.add(r.studentId);
    map.set(name, entry);
  }
  return [...map.entries()].map(([name, e]) => ({ name, collected: e.collected, students: e.students.size })).sort((a, b) => b.collected - a.collected);
}

function Card({ title, hint, children, className }: { title: string; hint?: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn("rounded-[24px] border border-line bg-white p-5 shadow-sm", className)}>
      <h3 className="font-display text-base font-bold text-dark">{title}</h3>
      {hint && <p className="mt-0.5 text-[11px] text-muted">{hint}</p>}
      <div className="mt-3">{children}</div>
    </section>
  );
}

function Bar({ value, max, color = "bg-emerald-500" }: { value: number; max: number; color?: string }) {
  return (
    <div className="h-2 overflow-hidden rounded-full bg-slate-100">
      <motion.div key={`${value}-${max}`} className={cn("h-full rounded-full", color)} initial={{ width: 0 }} animate={{ width: `${max > 0 ? Math.max(3, (value / max) * 100) : 0}%` }} transition={{ duration: 0.7, ease: "easeOut" }} />
    </div>
  );
}

// Classement avec nombre d'étudiants et moyenne par étudiant ; « Voir tout » au-delà de `limit`.
function Ranking({ title, hint, rows, currency, limit = 6, color }: { title: string; hint?: string; rows: Row[]; currency: Currency; limit?: number; color?: string }) {
  const [all, setAll] = useState(false);
  const total = rows.reduce((s, r) => s + r.collected, 0);
  const max = Math.max(...rows.map((r) => r.collected), 1);
  const shown = all ? rows : rows.slice(0, limit);
  return (
    <Card title={title} hint={hint}>
      {rows.length === 0 ? (
        <p className="text-sm text-muted">Aucun encaissement sur cette période.</p>
      ) : (
        <div className="space-y-3">
          {shown.map((row, i) => (
            <div key={row.name}>
              <div className="mb-1 flex items-center justify-between gap-3 text-xs">
                <span className="min-w-0 truncate font-semibold text-dark">
                  <span className="mr-1.5 text-muted">{i + 1}.</span>{row.name}
                </span>
                <Amount className="shrink-0 font-bold text-emerald-700">{formatMoney(row.collected, currency)}</Amount>
              </div>
              <Bar value={row.collected} max={max} color={color} />
              <p className="mt-1 text-[10px] text-muted">
                {row.students} étudiant{row.students > 1 ? "s" : ""} · <Amount>{formatMoney(row.collected / Math.max(1, row.students), currency)}</Amount> en moyenne · {pct(row.collected, total)}%
              </p>
            </div>
          ))}
          {rows.length > limit && (
            <button type="button" onClick={() => setAll((v) => !v)} className="text-xs font-bold text-brand hover:underline">
              {all ? "Réduire" : `Voir les ${rows.length}`}
            </button>
          )}
        </div>
      )}
    </Card>
  );
}

export default function FinanceInsights({ data, currency, prefix, periodLabel }: { data: FinanceStats; currency: Currency; prefix: string; periodLabel: string }) {
  const [openBucket, setOpenBucket] = useState<string | null>(null);
  const [partialAll, setPartialAll] = useState(false);
  const rec = data.receivables.recovery[currency];
  const partial = data.receivables.partial.filter((p) => p.currency === currency);
  const aging = data.receivables.aging.filter((a) => a.currency === currency);
  const buckets = data.receivables.agingBuckets.map((b) => {
    const items = aging.filter((a) => a.bucket === b.id);
    return { ...b, items, amount: items.reduce((s, a) => s + a.amount, 0), students: new Set(items.map((a) => a.studentId)).size };
  });
  const agingTotal = buckets.reduce((s, b) => s + b.amount, 0);
  const agingMax = Math.max(...buckets.map((b) => b.amount), 1);
  const partialRemaining = partial.reduce((s, p) => s + p.remainingTotal, 0);
  const partialDueNow = partial.reduce((s, p) => s + p.dueNow, 0);
  const shownPartial = partialAll ? partial : partial.slice(0, 8);

  const universities = group(data.dimensions, currency, prefix, (r) => r.university);
  const genders = group(data.dimensions, currency, prefix, (r) => (r.gender === "MALE" ? "Hommes" : r.gender === "FEMALE" ? "Femmes" : "Non renseigné"));
  const intakes = group(data.dimensions, currency, prefix, (r) => r.intake || "Session non renseignée");
  const regions = group(data.dimensions, currency, prefix, (r) => r.region || "Région non renseignée");
  const levels = group(data.dimensions, currency, prefix, (r) => r.level || "Niveau non renseigné");
  const genderTotal = genders.reduce((s, g) => s + g.collected, 0);

  const discounts = data.discounts.filter((d) => d.currency === currency && d.month.startsWith(prefix));
  const discountTotal = discounts.reduce((s, d) => s + d.amount, 0);
  const byGranter = new Map<string, { amount: number; count: number }>();
  const byCountry = new Map<string, { amount: number; count: number }>();
  for (const d of discounts) {
    const g = byGranter.get(d.grantedBy) || { amount: 0, count: 0 };
    byGranter.set(d.grantedBy, { amount: g.amount + d.amount, count: g.count + 1 });
    const c = byCountry.get(d.countryName) || { amount: 0, count: 0 };
    byCountry.set(d.countryName, { amount: c.amount + d.amount, count: c.count + 1 });
  }
  const discountList = (map: Map<string, { amount: number; count: number }>) => [...map.entries()].sort((a, b) => b[1].amount - a[1].amount);

  return (
    <div className="space-y-6">
      {/* ── 1. Situation à aujourd'hui ── */}
      <div>
        <p className="mb-2 text-xs font-bold uppercase tracking-wide text-muted">Situation à aujourd'hui · tous les dossiers</p>
        {rec ? (
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatTile label="Taux de recouvrement" value={`${pct(rec.collectedExigible, rec.exigible)} %`} hint={<>encaissé sur ce qui est déjà dû : <Amount>{formatMoney(rec.collectedExigible, currency)}</Amount> / <Amount>{formatMoney(rec.exigible, currency)}</Amount></>} />
            <StatTile label="Reste à encaisser (dû)" value={formatMoney(Math.max(0, rec.exigible - rec.collectedExigible), currency)} hint="tranches 1 et tranches 2 déjà exigibles" tone={rec.exigible > rec.collectedExigible ? "warning" : "default"} />
            <StatTile label="Tranche 1 · recouvrement" value={`${pct(rec.t1Paid, rec.t1Due)} %`} hint={<><Amount>{formatMoney(rec.t1Paid, currency)}</Amount> / <Amount>{formatMoney(rec.t1Due, currency)}</Amount></>} />
            <StatTile label="Tranche 2 · recouvrement" value={`${pct(rec.t2Paid, rec.t2Due)} %`} hint={rec.t2Due ? <><Amount>{formatMoney(rec.t2Paid, currency)}</Amount> / <Amount>{formatMoney(rec.t2Due, currency)}</Amount> (après acceptation)</> : "aucune tranche 2 exigible"} />
            <StatTile label="Dossiers payés à 100 %" value={`${rec.fullyPaid} / ${rec.plans}`} hint={`${pct(rec.fullyPaid, rec.plans)} % des plans de paiement`} />
            <StatTile label="Impayés en retard" value={formatMoney(agingTotal, currency)} hint={`${new Set(aging.map((a) => a.studentId)).size} étudiant(s) concerné(s)`} tone={agingTotal ? "warning" : "default"} />
            <StatTile label="Paiements partiels" value={partial.length} hint={<>reste <Amount>{formatMoney(partialRemaining, currency)}</Amount> pour être à 100 %</>} />
            {rec.overpaid > 0 ? (
              <StatTile label="Trop-perçu (anomalie)" value={formatMoney(rec.overpaid, currency)} hint="payé au-delà d'une tranche : à vérifier" tone="warning" />
            ) : (
              <StatTile label="Total facturé" value={formatMoney(rec.billed, currency)} hint={<>dont encaissé <Amount>{formatMoney(rec.collected, currency)}</Amount></>} />
            )}
          </div>
        ) : (
          <p className="text-sm text-muted">Aucun plan de paiement dans cette devise.</p>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Ancienneté des impayés */}
        <Card title="Ancienneté des impayés" hint="Montants en retard, comptés depuis la date limite promise (sinon depuis l'inscription ou l'acceptation). Cliquez une ligne pour voir les étudiants.">
          {agingTotal === 0 ? (
            <p className="text-sm text-emerald-700">Aucun impayé en retard.</p>
          ) : (
            <div className="space-y-3">
              {buckets.map((b, i) => (
                <div key={b.id}>
                  <button type="button" onClick={() => setOpenBucket(openBucket === b.id ? null : b.id)} disabled={!b.items.length} className="w-full text-left disabled:cursor-default">
                    <div className="mb-1 flex items-center justify-between gap-3 text-xs">
                      <span className="font-semibold text-dark">{b.label} <span className="font-normal text-muted">· {b.students} étudiant{b.students > 1 ? "s" : ""}</span></span>
                      <span className="flex items-center gap-1">
                        <Amount className="font-bold text-dark">{formatMoney(b.amount, currency)}</Amount>
                        {b.items.length > 0 && (openBucket === b.id ? <ChevronUp className="h-3.5 w-3.5 text-brand" /> : <ChevronDown className="h-3.5 w-3.5 text-muted" />)}
                      </span>
                    </div>
                    <Bar value={b.amount} max={agingMax} color={["bg-amber-400", "bg-orange-500", "bg-red-500", "bg-red-700"][i]} />
                  </button>
                  {openBucket === b.id && (
                    <ul className="mt-2 divide-y divide-line rounded-xl border border-line">
                      {b.items.map((a) => (
                        <li key={`${a.planId}-${a.tranche}`} className="flex items-center justify-between gap-3 px-3 py-2 text-xs">
                          <span className="min-w-0">
                            <Link to={studentLink(a.studentId)} className="font-semibold text-dark hover:text-brand hover:underline">{a.studentName}</Link>
                            <span className="text-muted"> · {a.countryName} · tranche {a.tranche} · {a.days} j de retard</span>
                          </span>
                          <Amount className="shrink-0 font-bold text-red-600">{formatMoney(a.amount, currency)}</Amount>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ))}
            </div>
          )}
        </Card>

        {/* Payé par genre */}
        <Card title="Encaissé par genre" hint={periodLabel}>
          {genders.length === 0 ? (
            <p className="text-sm text-muted">Aucun encaissement sur cette période.</p>
          ) : (
            <div className="space-y-3">
              {genders.map((g) => (
                <div key={g.name}>
                  <div className="mb-1 flex items-center justify-between text-xs">
                    <span className="font-semibold text-dark">{g.name} <span className="font-normal text-muted">· {g.students} étudiant{g.students > 1 ? "s" : ""}</span></span>
                    <Amount className="text-muted"><span className="font-bold text-dark">{formatMoney(g.collected, currency)}</span> · {pct(g.collected, genderTotal)}%</Amount>
                  </div>
                  <Bar value={g.collected} max={genderTotal} color={g.name === "Hommes" ? "bg-sky-500" : g.name === "Femmes" ? "bg-pink-500" : "bg-slate-400"} />
                  <p className="mt-1 text-[10px] text-muted"><Amount>{formatMoney(g.collected / Math.max(1, g.students), currency)}</Amount> en moyenne par étudiant</p>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      {/* Paiements partiels : combien exactement pour être à 100 % */}
      <Card title="Paiements partiels : ce qu'il reste à payer pour être à 100 %" hint="Étudiants qui ont commencé à payer sans avoir tout réglé. « Dû maintenant » exclut la tranche 2 tant que l'université n'a pas accepté.">
        {partial.length === 0 ? (
          <p className="text-sm text-muted">Aucun paiement partiel.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-sm">
              <thead>
                <tr className="border-b border-line text-left text-[11px] font-bold uppercase tracking-wide text-muted">
                  <th className="py-2 pr-3">Étudiant</th>
                  <th className="py-2 pr-3">Pays</th>
                  <th className="py-2 pr-3">Conseiller(ère)</th>
                  <th className="py-2 pr-3 text-right">Déjà payé</th>
                  <th className="py-2 pr-3 text-right">Reste tranche 1</th>
                  <th className="py-2 pr-3 text-right">Reste tranche 2</th>
                  <th className="py-2 pr-3 text-right">Pour être à 100 %</th>
                  <th className="py-2 text-right">Dû maintenant</th>
                </tr>
              </thead>
              <tbody>
                {shownPartial.map((p) => (
                  <tr key={p.planId} className="border-b border-line/60 last:border-0">
                    <td className="py-2 pr-3">
                      <Link to={studentLink(p.studentId)} className="font-semibold text-dark hover:text-brand hover:underline">{p.studentName}</Link>
                      {p.late && <span className="ml-1.5 rounded-full bg-red-50 px-1.5 py-0.5 text-[10px] font-bold text-red-600">En retard</span>}
                    </td>
                    <td className="py-2 pr-3 text-mid">{p.countryName}</td>
                    <td className="py-2 pr-3 text-mid">{p.salesName || "—"}</td>
                    <td className="py-2 pr-3 text-right"><Amount>{formatMoney(p.paid, currency)}</Amount></td>
                    <td className="py-2 pr-3 text-right"><Amount>{p.remaining1 ? formatMoney(p.remaining1, currency) : "—"}</Amount></td>
                    <td className="py-2 pr-3 text-right">
                      <Amount>{p.remaining2 ? formatMoney(p.remaining2, currency) : "—"}</Amount>
                      {p.remaining2 > 0 && !p.tranche2Due && <span className="block text-[10px] text-muted">après acceptation</span>}
                    </td>
                    <td className="py-2 pr-3 text-right font-bold text-dark"><Amount>{formatMoney(p.remainingTotal, currency)}</Amount></td>
                    <td className="py-2 text-right font-bold text-red-600"><Amount>{p.dueNow ? formatMoney(p.dueNow, currency) : "—"}</Amount></td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-line text-sm font-bold">
                  <td className="pt-2" colSpan={6}>Total · {partial.length} étudiant{partial.length > 1 ? "s" : ""}</td>
                  <td className="pt-2 pr-3 text-right"><Amount>{formatMoney(partialRemaining, currency)}</Amount></td>
                  <td className="pt-2 text-right text-red-600"><Amount>{formatMoney(partialDueNow, currency)}</Amount></td>
                </tr>
              </tfoot>
            </table>
            {partial.length > 8 && (
              <button type="button" onClick={() => setPartialAll((v) => !v)} className="mt-2 text-xs font-bold text-brand hover:underline">
                {partialAll ? "Réduire" : `Voir les ${partial.length}`}
              </button>
            )}
          </div>
        )}
      </Card>

      {/* ── 2. Répartition de l'encaissé sur la période ── */}
      <div>
        <p className="mb-2 text-xs font-bold uppercase tracking-wide text-muted">Répartition de l'encaissé · {periodLabel}</p>
        <div className="grid gap-6 lg:grid-cols-2">
          <Ranking title="Universités les plus rentables" hint="Encaissé rattaché à l'université qui a accepté l'étudiant (sinon sa dernière candidature dans le pays)." rows={universities} currency={currency} limit={8} color="bg-brand" />
          <Ranking title="Par session de départ" hint="Ce que chaque rentrée rapporte." rows={intakes} currency={currency} color="bg-indigo-500" />
        </div>
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <Ranking title="Par région" rows={regions} currency={currency} color="bg-teal-500" />
        <Ranking title="Par niveau d'études" rows={levels} currency={currency} color="bg-violet-500" />
        <Card title="Remises accordées" hint={`Remises actives accordées · ${periodLabel}`}>
          {discounts.length === 0 ? (
            <p className="text-sm text-muted">Aucune remise sur cette période.</p>
          ) : (
            <div className="space-y-3 text-xs">
              <p className="text-sm"><Amount className="font-display text-xl font-extrabold text-dark">{formatMoney(discountTotal, currency)}</Amount> <span className="text-muted">· {discounts.length} remise{discounts.length > 1 ? "s" : ""}</span></p>
              <div>
                <p className="mb-1 text-[10px] font-bold uppercase tracking-wide text-muted">Accordées par</p>
                {discountList(byGranter).map(([name, v]) => (
                  <div key={name} className="flex justify-between py-0.5"><span className="font-semibold text-dark">{name} <span className="font-normal text-muted">({v.count})</span></span><Amount className="font-bold text-amber-700">{formatMoney(v.amount, currency)}</Amount></div>
                ))}
              </div>
              <div>
                <p className="mb-1 text-[10px] font-bold uppercase tracking-wide text-muted">Par pays</p>
                {discountList(byCountry).map(([name, v]) => (
                  <div key={name} className="flex justify-between py-0.5"><span className="font-semibold text-dark">{name} <span className="font-normal text-muted">({v.count})</span></span><Amount className="font-bold text-amber-700">{formatMoney(v.amount, currency)}</Amount></div>
                ))}
              </div>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
