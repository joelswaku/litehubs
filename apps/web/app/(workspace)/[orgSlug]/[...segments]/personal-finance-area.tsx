"use client";

/**
 * "Mes finances" — the workspace owner's personal money: income, expenses,
 * budgets per category, debts and credits, paychecks and regular payments
 * (monthly, every 2 weeks, weekly — recorded automatically), a year view, in USD and FC.
 * Private: the API serves only the signed-in owner's own rows.
 */
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowDownCircle,
  ArrowUpCircle,
  CalendarClock,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  HandCoins,
  LockKeyhole,
  Pause,
  Play,
  PiggyBank,
  Plus,
  Repeat,
  Settings2,
  Trash2,
  Wallet,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { confirmDialog } from "@/components/ui/confirm-dialog";
import { Field, Input } from "@/components/ui/input";
import { ErrorState, SkeletonCard } from "@/components/ui/states";
import { del, get, orgUrl, patch, post, put } from "@/lib/api";
import { useLanguage } from "@/providers/language-provider";

type Currency = "USD" | "CDF";
type Kind = "income" | "expense" | "debt_payment";
type Category = { id: string; kind: "income" | "expense"; name: string; color: string | null; monthlyBudget: number | null; budgetCurrency: Currency };
type Debt = {
  id: string;
  direction: "i_owe" | "owed_to_me";
  name: string;
  counterparty: string | null;
  amount: number;
  currency: Currency;
  paid: number;
  remaining: number;
  percent: number;
  dueOn: string | null;
  lastPaymentOn: string | null;
  closed: boolean;
};
type Frequency = "once" | "monthly" | "biweekly" | "weekly";
type Recurring = {
  id: string;
  kind: Kind;
  label: string;
  amount: number;
  currency: Currency;
  categoryName: string | null;
  debtName: string | null;
  dayOfMonth: number;
  active: boolean;
  doneThisMonth: boolean;
  frequency: Exclude<Frequency, "once">;
  startOn: string;
  endsOn: string | null;
  autoRecord: boolean;
  nextOn: string | null;
};
type Upcoming = {
  recurringId: string;
  kind: Kind;
  label: string;
  on: string;
  amount: number;
  currency: Currency;
  amountUsd: number;
  incoming: boolean;
  categoryName: string | null;
  categoryColor: string | null;
  debtName: string | null;
  frequency: string;
  overdue: boolean;
};
type YearData = {
  year: number;
  settings: { cdfPerUsd: number; displayCurrency: Currency };
  months: {
    month: string;
    inUsd: number;
    outUsd: number;
    plannedInUsd: number;
    plannedOutUsd: number;
    totalInUsd: number;
    totalOutUsd: number;
    balanceUsd: number;
    cumulativeUsd: number;
  }[];
  totals: {
    inUsd: number;
    outUsd: number;
    recordedInUsd: number;
    recordedOutUsd: number;
    plannedInUsd: number;
    plannedOutUsd: number;
    balanceUsd: number;
    averageMonthlyOutUsd: number;
  };
  categories: { name: string; color: string | null; usd: number }[];
  paydays: { on: string; label: string; amountUsd: number; recorded: boolean }[];
};
type Transaction = {
  id: string;
  kind: Kind;
  amount: number;
  currency: Currency;
  amountUsd: number;
  categoryName: string | null;
  categoryColor: string | null;
  debtName: string | null;
  recurringLabel: string | null;
  occurredOn: string;
  note: string | null;
};
type Summary = {
  month: string;
  settings: { cdfPerUsd: number; displayCurrency: Currency };
  totals: {
    incomeUsd: number;
    expenseUsd: number;
    debtPaidUsd: number;
    debtReceivedUsd: number;
    inUsd: number;
    outUsd: number;
    remainingUsd: number;
    spentPercent: number | null;
    plannedInUsd: number;
    plannedOutUsd: number;
    projectedRemainingUsd: number;
  };
  upcoming: Upcoming[];
  budgets: { categoryId: string; name: string; color: string | null; spentUsd: number; budgetUsd: number | null; percent: number | null }[];
  debts: Debt[];
  recurring: Recurring[];
  categories: Category[];
  transactions: Transaction[];
  history: { month: string; inUsd: number; outUsd: number }[];
};

const tr = (fr: boolean, french: string, english: string) => (fr ? french : english);
const errorMessage = (error: unknown) => (error instanceof Error ? error.message : String(error));
const todayIso = () => new Date().toISOString().slice(0, 10);
const thisMonth = () => new Date().toISOString().slice(0, 7);

function shiftMonth(month: string, delta: number) {
  const [year, index] = month.split("-").map(Number);
  const date = new Date(Date.UTC(year!, index! - 1 + delta, 1));
  return date.toISOString().slice(0, 7);
}

function money(value: number, currency: Currency) {
  if (currency === "CDF")
    return `${new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 }).format(value)} FC`;
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 }).format(value);
}

type AddPreset = { kind: Kind; debtId?: string; frequency?: Frequency };

const dateLabel = (iso: string, fr: boolean, options: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" }) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString(fr ? "fr-FR" : "en-US", { ...options, timeZone: "UTC" });
const frequencyLabel = (frequency: string, fr: boolean) =>
  frequency === "biweekly"
    ? tr(fr, "Toutes les 2 semaines", "Every 2 weeks")
    : frequency === "weekly"
      ? tr(fr, "Chaque semaine", "Every week")
      : frequency === "monthly"
        ? tr(fr, "Chaque mois", "Every month")
        : tr(fr, "Une fois", "Once");

export function PersonalFinanceArea({ orgSlug }: { orgSlug: string }) {
  const { locale } = useLanguage();
  const fr = locale === "fr";
  const queryClient = useQueryClient();
  const [view, setView] = useState<"month" | "year">("month");
  const [month, setMonth] = useState(thisMonth);
  const [year, setYear] = useState(() => Number(thisMonth().slice(0, 4)));
  const [adding, setAdding] = useState<AddPreset | null>(null);
  const base = orgUrl(orgSlug, "personal-finance");
  const data = useQuery({ queryKey: ["personal-finance", orgSlug, month], queryFn: () => get<Summary>(`${base}?month=${month}`) });
  const yearData = useQuery({
    queryKey: ["personal-finance", orgSlug, "year", year],
    queryFn: () => get<YearData>(`${base}/year?year=${year}`),
    enabled: view === "year",
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["personal-finance", orgSlug] });

  if (data.isLoading)
    return (
      <div className="mx-auto max-w-7xl p-4">
        <SkeletonCard rows={6} />
      </div>
    );
  if (data.isError || !data.data)
    return (
      <div className="mx-auto max-w-7xl p-4">
        <ErrorState title={tr(fr, "Finances indisponibles", "Finances unavailable")} description={errorMessage(data.error)} onRetry={() => void data.refetch()} />
      </div>
    );

  const summary = data.data;
  const display = summary.settings.displayCurrency;
  const rate = summary.settings.cdfPerUsd;
  const show = (usd: number) => money(display === "USD" ? usd : usd * rate, display);
  const monthLabel = new Date(`${month}-01T00:00:00Z`).toLocaleDateString(fr ? "fr-FR" : "en-US", { month: "long", year: "numeric", timeZone: "UTC" });
  const navButton = "rounded-lg p-1.5 text-ink-secondary hover:bg-surface-2";

  return (
    <main className="mx-auto w-full max-w-7xl space-y-4 p-3 sm:p-5">
      <header className="flex flex-wrap items-center gap-3">
        <span className="grid size-11 place-items-center rounded-2xl bg-[linear-gradient(135deg,var(--brand),#16a34a)] text-white shadow-sm">
          <Wallet className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-semibold tracking-[-0.03em] text-ink">{tr(fr, "Mes finances", "My finances")}</h1>
          <p className="flex items-center gap-1 text-xs text-ink-secondary">
            <LockKeyhole className="size-3.5" />
            {tr(fr, "Privé : visible seulement par vous.", "Private: only you can see this.")}
          </p>
        </div>
        <div className="flex rounded-xl border border-border bg-surface-1 p-1">
          {(["month", "year"] as const).map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => setView(value)}
              className={`rounded-lg px-3 py-1 text-xs font-semibold ${view === value ? "bg-brand text-white shadow-sm" : "text-ink-secondary hover:text-ink"}`}
            >
              {value === "month" ? tr(fr, "Mois", "Month") : tr(fr, "Année", "Year")}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1 rounded-xl border border-border bg-surface-1 p-1">
          {view === "month" ? (
            <>
              <button type="button" className={navButton} onClick={() => setMonth(shiftMonth(month, -1))} aria-label={tr(fr, "Mois précédent", "Previous month")}>
                <ChevronLeft className="size-4" />
              </button>
              <span className="min-w-32 text-center text-sm font-semibold capitalize text-ink">{monthLabel}</span>
              <button type="button" className={navButton} onClick={() => setMonth(shiftMonth(month, 1))} aria-label={tr(fr, "Mois suivant", "Next month")}>
                <ChevronRight className="size-4" />
              </button>
            </>
          ) : (
            <>
              <button type="button" className={navButton} onClick={() => setYear(year - 1)} aria-label={tr(fr, "Année précédente", "Previous year")}>
                <ChevronLeft className="size-4" />
              </button>
              <span className="min-w-20 text-center text-sm font-semibold text-ink">{year}</span>
              <button type="button" className={navButton} onClick={() => setYear(year + 1)} aria-label={tr(fr, "Année suivante", "Next year")}>
                <ChevronRight className="size-4" />
              </button>
            </>
          )}
        </div>
        <SettingsButton fr={fr} base={base} settings={summary.settings} onSaved={refresh} />
        <Button onClick={() => setAdding({ kind: "expense" })}>
          <Plus className="size-4" />
          {tr(fr, "Ajouter", "Add")}
        </Button>
      </header>

      {view === "month" ? (
        <>
          <Totals fr={fr} summary={summary} show={show} isFuture={month > thisMonth()} />
          <div className="grid gap-4 lg:grid-cols-[1.15fr_.85fr]">
            <div className="space-y-4">
              <UpcomingPanel fr={fr} base={base} summary={summary} month={month} show={show} onSaved={refresh} />
              <Transactions fr={fr} base={base} summary={summary} onSaved={refresh} />
            </div>
            <div className="space-y-4">
              <Recurrings fr={fr} base={base} summary={summary} month={month} onSaved={refresh} onAdd={() => setAdding({ kind: "income", frequency: "biweekly" })} />
              <Debts fr={fr} base={base} summary={summary} onSaved={refresh} onPay={(debt) => setAdding({ kind: "debt_payment", debtId: debt.id })} />
              <Budgets fr={fr} base={base} summary={summary} show={show} onSaved={refresh} />
            </div>
          </div>
        </>
      ) : yearData.isLoading ? (
        <SkeletonCard rows={8} />
      ) : yearData.isError || !yearData.data ? (
        <ErrorState title={tr(fr, "Année indisponible", "Year unavailable")} description={errorMessage(yearData.error)} onRetry={() => void yearData.refetch()} />
      ) : (
        <YearView
          fr={fr}
          data={yearData.data}
          show={show}
          onOpenMonth={(value) => {
            setMonth(value);
            setView("month");
          }}
        />
      )}

      {adding ? (
        <AddDialog
          fr={fr}
          base={base}
          summary={summary}
          preset={adding}
          onClose={() => setAdding(null)}
          onDone={() => {
            setAdding(null);
            void refresh();
          }}
        />
      ) : null}
    </main>
  );
}

/* ------------------------------------------------------------------ */

function Panel({ title, icon, action, children }: { title: string; icon: ReactNode; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-border bg-surface-1 p-4 shadow-[0_18px_40px_-34px_rgba(15,23,42,.6)]">
      <div className="mb-3 flex items-center gap-2">
        <span className="text-brand">{icon}</span>
        <h2 className="flex-1 text-sm font-semibold text-ink">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

const selectClass =
  "h-9 w-full rounded-md border border-border-strong bg-surface-1 px-2 text-sm text-ink focus-visible:outline-2 focus-visible:outline-ring";

function Totals({ fr, summary, show, isFuture }: { fr: boolean; summary: Summary; show: (usd: number) => string; isFuture: boolean }) {
  const { totals } = summary;
  const projected = totals.projectedRemainingUsd;
  const percent = Math.min(100, totals.spentPercent ?? (totals.outUsd > 0 ? 100 : 0));
  const card = "rounded-2xl border border-border bg-surface-1 p-4";
  const caption = "flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-ink-muted";
  return (
    <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <div className={card}>
        <p className={caption}>
          <ArrowDownCircle className="size-4 text-good" />
          {tr(fr, "Reçu", "Received")}
        </p>
        <p className="mt-1 text-2xl font-semibold tabular-nums text-ink">{show(totals.inUsd)}</p>
        <p className="text-xs text-ink-secondary">
          {totals.plannedInUsd > 0 ? `+ ${show(totals.plannedInUsd)} ${tr(fr, "à venir", "to come")}` : tr(fr, "Rien d’autre prévu", "Nothing else planned")}
        </p>
      </div>
      <div className={card}>
        <p className={caption}>
          <ArrowUpCircle className="size-4 text-critical" />
          {tr(fr, "Dépensé", "Spent")}
        </p>
        <p className="mt-1 text-2xl font-semibold tabular-nums text-ink">{show(totals.outUsd)}</p>
        <p className="text-xs text-ink-secondary">
          {totals.plannedOutUsd > 0 ? `+ ${show(totals.plannedOutUsd)} ${tr(fr, "encore à payer", "still to pay")}` : `${tr(fr, "Dettes", "Debts")} ${show(totals.debtPaidUsd)}`}
        </p>
      </div>
      <div className={card}>
        <p className={caption}>
          <Wallet className="size-4 text-brand" />
          {isFuture ? tr(fr, "Reste (déjà saisi)", "Left (entered)") : tr(fr, "Reste aujourd’hui", "Left today")}
        </p>
        <p className={`mt-1 text-2xl font-semibold tabular-nums ${totals.remainingUsd >= 0 ? "text-ink" : "text-critical"}`}>{show(totals.remainingUsd)}</p>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface-3">
          <div className={`h-full rounded-full ${percent >= 90 ? "bg-critical" : percent >= 70 ? "bg-warning" : "bg-good"}`} style={{ width: `${percent}%` }} />
        </div>
        <p className="mt-1 text-xs text-ink-secondary">
          {totals.spentPercent === null ? tr(fr, "Aucun revenu reçu pour l’instant.", "No income received yet.") : tr(fr, `${totals.spentPercent} % des entrées dépensés`, `${totals.spentPercent}% of income spent`)}
        </p>
      </div>
      <div className={`rounded-2xl border p-4 ${projected >= 0 ? "border-good/30 bg-good/[.07]" : "border-critical/30 bg-critical/[.07]"}`}>
        <p className={caption}>
          <CalendarClock className="size-4" />
          {tr(fr, "Fin du mois (prévu)", "End of month (forecast)")}
        </p>
        <p className={`mt-1 text-2xl font-semibold tabular-nums ${projected >= 0 ? "text-good" : "text-critical"}`}>{show(projected)}</p>
        <p className="text-xs text-ink-secondary">{tr(fr, "Reçu + à venir − dépensé − à payer", "Received + to come − spent − to pay")}</p>
      </div>
    </section>
  );
}

/** Next paychecks, rent, subscriptions… of the month, like a calendar. */
function UpcomingPanel({ fr, base, summary, month, show, onSaved }: { fr: boolean; base: string; summary: Summary; month: string; show: (usd: number) => string; onSaved: () => void }) {
  const record = useMutation({
    mutationFn: (id: string) => post(`${base}/recurring/${id}/record?month=${month}`, {}),
    onSuccess: () => {
      toast.success(tr(fr, "Enregistré.", "Recorded."));
      onSaved();
    },
    onError: (error) => toast.error(errorMessage(error)),
  });
  return (
    <Panel title={tr(fr, "À venir ce mois", "Coming up this month")} icon={<CalendarDays className="size-4" />}>
      {summary.upcoming.length === 0 ? (
        <p className="text-sm text-ink-secondary">
          {tr(fr, "Rien de prévu. Ajoutez votre paie (toutes les 2 semaines) et vos dépenses mensuelles avec « Ajouter ».", "Nothing planned. Add your paycheck (every 2 weeks) and monthly expenses with “Add”.")}
        </p>
      ) : (
        <ul className="space-y-2">
          {summary.upcoming.map((item) => (
            <li key={`${item.recurringId}-${item.on}`} className="flex items-center gap-3 rounded-xl border border-border px-3 py-2">
              <span className={`grid w-12 shrink-0 place-items-center rounded-lg py-1 text-center leading-none ${item.incoming ? "bg-good/10 text-good" : "bg-surface-2 text-ink"}`}>
                <span className="text-lg font-bold tabular-nums">{Number(item.on.slice(8, 10))}</span>
                <span className="text-[10px] font-semibold uppercase">{dateLabel(item.on, fr, { month: "short" })}</span>
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-ink">{item.label}</p>
                <p className="truncate text-xs text-ink-muted">{[frequencyLabel(item.frequency, fr), item.debtName ?? item.categoryName].filter(Boolean).join(" · ")}</p>
              </div>
              <span className={`text-sm font-semibold tabular-nums ${item.incoming ? "text-good" : "text-ink"}`}>
                {item.incoming ? "+" : "−"}
                {show(item.amountUsd)}
              </span>
              {item.overdue ? (
                <Button size="sm" variant="outline" loading={record.isPending && record.variables === item.recurringId} onClick={() => record.mutate(item.recurringId)}>
                  {item.incoming ? tr(fr, "Reçu ?", "Received?") : tr(fr, "Payé ?", "Paid?")}
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

/** Dates of a series, for the preview in the add window. */
function previewDates(frequency: Frequency, start: string, count: number) {
  if (!start || frequency === "once") return [];
  const out: string[] = [];
  const date = new Date(`${start}T00:00:00Z`);
  const day = Math.min(date.getUTCDate(), 28);
  for (let index = 0; index < count; index++) {
    if (frequency === "monthly") {
      const next = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + index, index === 0 ? date.getUTCDate() : day));
      out.push(next.toISOString().slice(0, 10));
    } else {
      out.push(new Date(date.getTime() + index * (frequency === "weekly" ? 7 : 14) * 86_400_000).toISOString().slice(0, 10));
    }
  }
  return out;
}

function AddDialog({
  fr,
  base,
  summary,
  preset,
  onClose,
  onDone,
}: {
  fr: boolean;
  base: string;
  summary: Summary;
  preset: AddPreset;
  onClose: () => void;
  onDone: () => void;
}) {
  const [kind, setKind] = useState<Kind>(preset.kind);
  const [frequency, setFrequency] = useState<Frequency>(preset.frequency ?? "once");
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState<Currency>(summary.settings.displayCurrency);
  const [categoryId, setCategoryId] = useState("");
  const [debtId, setDebtId] = useState(preset.debtId ?? "");
  const [date, setDate] = useState(todayIso);
  const [endsOn, setEndsOn] = useState("");
  const [label, setLabel] = useState("");
  const [autoRecord, setAutoRecord] = useState(true);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const repeats = frequency !== "once";
  const value = Number(amount.replace(",", "."));
  const categories = summary.categories.filter((category) => category.kind === (kind === "income" ? "income" : "expense"));
  const openDebts = summary.debts.filter((debt) => !debt.closed);
  const preview = previewDates(frequency, date, 4);
  const perMonth = value > 0 ? (frequency === "biweekly" ? (value * 26) / 12 : frequency === "weekly" ? (value * 52) / 12 : value) : 0;
  const save = useMutation({
    mutationFn: () =>
      repeats
        ? post(`${base}/recurring`, {
            kind,
            label: label.trim() || (kind === "income" ? tr(fr, "Paie", "Paycheck") : (categories.find((item) => item.id === categoryId)?.name ?? tr(fr, "Paiement", "Payment"))),
            amount: value,
            currency,
            categoryId: kind === "debt_payment" ? null : categoryId || null,
            debtId: kind === "debt_payment" ? debtId || null : null,
            frequency,
            startOn: date,
            dayOfMonth: Number(date.slice(8, 10)) || 1,
            endsOn: endsOn || null,
            autoRecord,
          })
        : post(`${base}/transactions`, {
            kind,
            amount: value,
            currency,
            categoryId: kind === "debt_payment" ? null : categoryId || null,
            debtId: kind === "debt_payment" ? debtId || null : null,
            occurredOn: date,
            note: label.trim() || null,
          }),
    onSuccess: () => {
      toast.success(repeats ? tr(fr, "Ajouté : calculé automatiquement à chaque date.", "Added: calculated automatically on each date.") : tr(fr, "Enregistré.", "Saved."));
      onDone();
    },
    onError: (error) => toast.error(errorMessage(error)),
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!(value > 0)) return toast.error(tr(fr, "Entrez un montant.", "Enter an amount."));
    if (kind === "debt_payment" && !debtId) return toast.error(tr(fr, "Choisissez la dette.", "Choose the debt."));
    if (!date) return toast.error(tr(fr, "Choisissez la date.", "Choose the date."));
    save.mutate();
  };
  const kinds: { value: Kind; label: string }[] = [
    { value: "expense", label: tr(fr, "Dépense", "Expense") },
    { value: "income", label: tr(fr, "Revenu", "Income") },
    { value: "debt_payment", label: tr(fr, "Dette / crédit", "Debt / credit") },
  ];
  const frequencies: Frequency[] = ["once", "monthly", "biweekly", "weekly"];
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-3 backdrop-blur-sm" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <form onSubmit={submit} className="max-h-[92dvh] w-full max-w-lg space-y-3 overflow-y-auto rounded-2xl border border-border bg-surface-1 p-5 shadow-2xl">
        <div className="flex items-center gap-2">
          <Plus className="size-4 text-brand" />
          <h2 className="flex-1 text-base font-semibold text-ink">{tr(fr, "Ajouter", "Add")}</h2>
          <button type="button" className="rounded-lg p-1 text-ink-muted hover:bg-surface-2 hover:text-ink" onClick={onClose} aria-label={tr(fr, "Fermer", "Close")}>
            <X className="size-4" />
          </button>
        </div>
        <div className="grid grid-cols-3 gap-1 rounded-xl bg-surface-2 p-1">
          {kinds.map((tab) => (
            <button
              key={tab.value}
              type="button"
              onClick={() => {
                setKind(tab.value);
                setCategoryId("");
              }}
              className={`rounded-lg px-2 py-1.5 text-xs font-semibold transition ${kind === tab.value ? "bg-surface-1 text-ink shadow-sm" : "text-ink-secondary hover:text-ink"}`}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-[1fr_auto] gap-2">
          <Field label={tr(fr, "Montant", "Amount")} required>
            <Input autoFocus inputMode="decimal" placeholder="0" value={amount} onChange={(event) => setAmount(event.target.value)} />
          </Field>
          <Field label={tr(fr, "Devise", "Currency")}>
            <select className={selectClass} value={currency} onChange={(event) => setCurrency(event.target.value as Currency)}>
              <option value="USD">$ USD</option>
              <option value="CDF">FC</option>
            </select>
          </Field>
        </div>
        {kind === "debt_payment" ? (
          <Field label={tr(fr, "Dette ou crédit", "Debt or credit")} required hint={openDebts.length ? undefined : tr(fr, "Ajoutez d’abord une dette (Dettes et crédits).", "Add a debt first.")}>
            <select className={selectClass} value={debtId} onChange={(event) => setDebtId(event.target.value)}>
              <option value="">{tr(fr, "Choisir…", "Choose…")}</option>
              {openDebts.map((debt) => (
                <option key={debt.id} value={debt.id}>
                  {debt.direction === "owed_to_me" ? tr(fr, "Reçu de · ", "Received · ") : ""}
                  {debt.name} — {tr(fr, "reste", "left")} {money(debt.remaining, debt.currency)}
                </option>
              ))}
            </select>
          </Field>
        ) : (
          <Field label={tr(fr, "Catégorie", "Category")}>
            <select className={selectClass} value={categoryId} onChange={(event) => setCategoryId(event.target.value)}>
              <option value="">{tr(fr, "Choisir…", "Choose…")}</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </select>
          </Field>
        )}
        <div>
          <p className="mb-1 text-xs font-semibold text-ink-secondary">{tr(fr, "Fréquence", "Frequency")}</p>
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-surface-2 p-1 sm:grid-cols-4">
            {frequencies.map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => setFrequency(item)}
                className={`rounded-lg px-2 py-1.5 text-xs font-semibold transition ${frequency === item ? "bg-surface-1 text-ink shadow-sm" : "text-ink-secondary hover:text-ink"}`}
              >
                {frequencyLabel(item, fr)}
              </button>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Field label={repeats ? tr(fr, "Première date", "First date") : tr(fr, "Date", "Date")} required>
            <Input type="date" value={date} onChange={(event) => setDate(event.target.value)} />
          </Field>
          {repeats ? (
            <Field label={tr(fr, "Jusqu’au (facultatif)", "Until (optional)")}>
              <Input type="date" value={endsOn} min={date} onChange={(event) => setEndsOn(event.target.value)} />
            </Field>
          ) : (
            <Field label={tr(fr, "Note", "Note")}>
              <Input placeholder={tr(fr, "Ex. plein d’essence", "e.g. fuel")} value={label} maxLength={500} onChange={(event) => setLabel(event.target.value)} />
            </Field>
          )}
        </div>
        {repeats ? (
          <>
            <Field label={tr(fr, "Nom", "Name")}>
              <Input
                placeholder={kind === "income" ? tr(fr, "Ex. Paie Transdev", "e.g. Paycheck") : tr(fr, "Ex. Loyer, carburant, abonnement", "e.g. Rent")}
                value={label}
                maxLength={120}
                onChange={(event) => setLabel(event.target.value)}
              />
            </Field>
            <label className="flex items-start gap-2 rounded-xl border border-border p-3 text-sm text-ink">
              <input type="checkbox" className="mt-0.5" checked={autoRecord} onChange={(event) => setAutoRecord(event.target.checked)} />
              <span>
                <span className="font-semibold">{tr(fr, "Calcul automatique", "Automatic")}</span>
                <span className="block text-xs text-ink-secondary">
                  {tr(fr, "Enregistré tout seul à chaque date. Décochez pour confirmer vous-même (« Reçu ? »).", "Recorded by itself on each date. Untick to confirm yourself.")}
                </span>
              </span>
            </label>
            {preview.length ? (
              <div className="rounded-xl bg-brand/[.06] p-3 text-xs text-ink">
                <p className="font-semibold">{tr(fr, "Prochaines dates", "Next dates")}</p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {preview.map((item) => (
                    <span key={item} className="rounded-full bg-surface-1 px-2 py-0.5 font-medium tabular-nums shadow-sm">
                      {dateLabel(item, fr, { day: "numeric", month: "short", year: "numeric" })}
                    </span>
                  ))}
                  <span className="px-1 text-ink-muted">…</span>
                </div>
                {perMonth > 0 && frequency !== "monthly" ? (
                  <p className="mt-2 text-ink-secondary">
                    ≈ {money(perMonth, currency)} {tr(fr, "par mois en moyenne", "per month on average")}
                  </p>
                ) : null}
              </div>
            ) : null}
          </>
        ) : null}
        <Button type="submit" className="w-full" loading={save.isPending}>
          <Check className="size-4" />
          {tr(fr, "Enregistrer", "Save")}
        </Button>
      </form>
    </div>
  );
}

function Budgets({ fr, base, summary, show, onSaved }: { fr: boolean; base: string; summary: Summary; show: (usd: number) => string; onSaved: () => void }) {
  const [editing, setEditing] = useState<string | null>(null);
  const [value, setValue] = useState("");
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const expenseCategories = summary.categories.filter((category) => category.kind === "expense");
  const saveBudget = useMutation({
    mutationFn: (input: { id: string; budget: number | null }) =>
      patch(`${base}/categories/${input.id}`, { monthlyBudget: input.budget, budgetCurrency: summary.settings.displayCurrency }),
    onSuccess: () => {
      setEditing(null);
      onSaved();
    },
    onError: (error) => toast.error(errorMessage(error)),
  });
  const addCategory = useMutation({
    mutationFn: () => post(`${base}/categories`, { kind: "expense", name: name.trim() }),
    onSuccess: () => {
      setName("");
      setAdding(false);
      onSaved();
    },
    onError: (error) => toast.error(errorMessage(error)),
  });
  const withoutBudget = expenseCategories.filter((category) => !summary.budgets.some((budget) => budget.categoryId === category.id));
  return (
    <Panel
      title={tr(fr, "Budget par catégorie", "Budget by category")}
      icon={<PiggyBank className="size-4" />}
      action={
        <button type="button" className="text-xs font-semibold text-brand" onClick={() => setAdding((open) => !open)}>
          {adding ? tr(fr, "Fermer", "Close") : tr(fr, "+ Catégorie", "+ Category")}
        </button>
      }
    >
      {adding ? (
        <form
          className="mb-3 flex gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (name.trim()) addCategory.mutate();
          }}
        >
          <Input placeholder={tr(fr, "Nom de la catégorie", "Category name")} value={name} maxLength={80} onChange={(event) => setName(event.target.value)} />
          <Button type="submit" size="sm" loading={addCategory.isPending}>
            {tr(fr, "Ajouter", "Add")}
          </Button>
        </form>
      ) : null}
      {summary.budgets.length === 0 ? (
        <p className="text-sm text-ink-secondary">{tr(fr, "Aucune dépense ce mois-ci.", "No spending this month.")}</p>
      ) : (
        <ul className="space-y-3">
          {summary.budgets.map((budget) => {
            const over = budget.percent !== null && budget.percent > 100;
            const width = budget.percent === null ? 100 : Math.min(100, budget.percent);
            return (
              <li key={budget.categoryId}>
                <div className="flex items-center gap-2 text-sm">
                  <span className="size-2.5 rounded-full" style={{ background: budget.color ?? "#94a3b8" }} />
                  <span className="flex-1 truncate font-medium text-ink">{budget.name}</span>
                  <span className="tabular-nums text-ink">{show(budget.spentUsd)}</span>
                  {budget.categoryId !== "none" ? (
                    editing === budget.categoryId ? null : (
                      <button
                        type="button"
                        className="text-xs text-ink-muted hover:text-brand"
                        onClick={() => {
                          setEditing(budget.categoryId);
                          setValue(budget.budgetUsd === null ? "" : String(Math.round(summary.settings.displayCurrency === "USD" ? budget.budgetUsd : budget.budgetUsd * summary.settings.cdfPerUsd)));
                        }}
                      >
                        / {budget.budgetUsd === null ? tr(fr, "budget ?", "budget?") : show(budget.budgetUsd)}
                      </button>
                    )
                  ) : null}
                </div>
                {editing === budget.categoryId ? (
                  <BudgetEditor fr={fr} value={value} setValue={setValue} currency={summary.settings.displayCurrency} pending={saveBudget.isPending} onCancel={() => setEditing(null)} onSave={(amount) => saveBudget.mutate({ id: budget.categoryId, budget: amount })} />
                ) : null}
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface-3">
                  <div
                    className={`h-full rounded-full ${budget.percent === null ? "bg-ink-muted/40" : over ? "bg-critical" : budget.percent >= 80 ? "bg-warning" : "bg-good"}`}
                    style={{ width: `${width}%` }}
                  />
                </div>
                {over ? (
                  <p className="mt-0.5 text-[11px] font-semibold text-critical">
                    {tr(fr, `Budget dépassé de ${show(budget.spentUsd - (budget.budgetUsd ?? 0))}`, `Over budget by ${show(budget.spentUsd - (budget.budgetUsd ?? 0))}`)}
                  </p>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
      {withoutBudget.length ? (
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer text-xs font-semibold text-ink-secondary">{tr(fr, "Fixer un budget pour une autre catégorie", "Set a budget for another category")}</summary>
          <ul className="mt-2 space-y-1">
            {withoutBudget.map((category) => (
              <li key={category.id} className="flex items-center gap-2">
                <span className="flex-1 text-ink">{category.name}</span>
                {editing === category.id ? (
                  <BudgetEditor fr={fr} value={value} setValue={setValue} currency={summary.settings.displayCurrency} pending={saveBudget.isPending} onCancel={() => setEditing(null)} onSave={(amount) => saveBudget.mutate({ id: category.id, budget: amount })} />
                ) : (
                  <button type="button" className="text-xs font-semibold text-brand" onClick={() => { setEditing(category.id); setValue(""); }}>
                    {tr(fr, "Budget", "Budget")}
                  </button>
                )}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </Panel>
  );
}

function BudgetEditor({
  fr,
  value,
  setValue,
  currency,
  pending,
  onCancel,
  onSave,
}: {
  fr: boolean;
  value: string;
  setValue: (value: string) => void;
  currency: Currency;
  pending: boolean;
  onCancel: () => void;
  onSave: (amount: number | null) => void;
}) {
  return (
    <form
      className="mt-1 flex items-center gap-1.5"
      onSubmit={(event) => {
        event.preventDefault();
        const amount = Number(value.replace(",", "."));
        onSave(value.trim() === "" ? null : amount >= 0 ? amount : null);
      }}
    >
      <Input autoFocus inputMode="decimal" className="h-8" placeholder={tr(fr, "Budget par mois", "Monthly budget")} value={value} onChange={(event) => setValue(event.target.value)} />
      <span className="text-xs text-ink-muted">{currency === "USD" ? "$" : "FC"}</span>
      <Button type="submit" size="sm" loading={pending}>
        <Check className="size-4" />
      </Button>
      <Button type="button" size="sm" variant="ghost" onClick={onCancel}>
        <X className="size-4" />
      </Button>
    </form>
  );
}

function Transactions({ fr, base, summary, onSaved }: { fr: boolean; base: string; summary: Summary; onSaved: () => void }) {
  const remove = useMutation({
    mutationFn: (id: string) => del(`${base}/transactions/${id}`),
    onSuccess: onSaved,
    onError: (error) => toast.error(errorMessage(error)),
  });
  return (
    <Panel title={tr(fr, "Mouvements du mois", "This month's entries")} icon={<CalendarClock className="size-4" />}>
      {summary.transactions.length === 0 ? (
        <p className="text-sm text-ink-secondary">{tr(fr, "Rien d’enregistré pour ce mois.", "Nothing recorded this month.")}</p>
      ) : (
        <ul className="divide-y divide-border">
          {summary.transactions.map((row) => {
            const incoming = row.kind === "income";
            const label = row.kind === "debt_payment" ? `${tr(fr, "Dette", "Debt")} · ${row.debtName ?? ""}` : (row.categoryName ?? tr(fr, "Sans catégorie", "Uncategorised"));
            return (
              <li key={row.id} className="group flex items-center gap-3 py-2">
                <span className="size-2.5 shrink-0 rounded-full" style={{ background: row.kind === "debt_payment" ? "#f59e0b" : (row.categoryColor ?? "#94a3b8") }} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-ink">{label}</p>
                  <p className="truncate text-xs text-ink-muted">
                    {new Date(`${row.occurredOn}T00:00:00Z`).toLocaleDateString(fr ? "fr-FR" : "en-US", { day: "numeric", month: "short", timeZone: "UTC" })}
                    {row.note ? ` · ${row.note}` : ""}
                    {row.recurringLabel ? ` · ${tr(fr, "récurrent", "recurring")}` : ""}
                  </p>
                </div>
                <span className={`text-sm font-semibold tabular-nums ${incoming ? "text-good" : "text-ink"}`}>
                  {incoming ? "+" : "−"}
                  {money(row.amount, row.currency)}
                </span>
                <button
                  type="button"
                  className="rounded p-1 text-ink-muted opacity-60 hover:text-critical hover:opacity-100"
                  aria-label={tr(fr, "Supprimer", "Delete")}
                  onClick={async () => {
                    if (await confirmDialog({ title: tr(fr, "Supprimer ce mouvement ?", "Delete this entry?"), tone: "danger", confirmLabel: tr(fr, "Supprimer", "Delete") }))
                      remove.mutate(row.id);
                  }}
                >
                  <Trash2 className="size-3.5" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}

function Debts({ fr, base, summary, onSaved, onPay }: { fr: boolean; base: string; summary: Summary; onSaved: () => void; onPay: (debt: Debt) => void }) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ direction: "i_owe" as Debt["direction"], name: "", counterparty: "", amount: "", currency: summary.settings.displayCurrency as Currency, dueOn: "" });
  const create = useMutation({
    mutationFn: () =>
      post(`${base}/debts`, {
        direction: form.direction,
        name: form.name.trim(),
        counterparty: form.counterparty.trim() || null,
        amount: Number(form.amount.replace(",", ".")),
        currency: form.currency,
        dueOn: form.dueOn || null,
      }),
    onSuccess: () => {
      setOpen(false);
      setForm((current) => ({ ...current, name: "", counterparty: "", amount: "", dueOn: "" }));
      onSaved();
    },
    onError: (error) => toast.error(errorMessage(error)),
  });
  const remove = useMutation({
    mutationFn: (id: string) => del(`${base}/debts/${id}`),
    onSuccess: onSaved,
    onError: (error) => toast.error(errorMessage(error)),
  });
  const totalOwed = summary.debts
    .filter((debt) => debt.direction === "i_owe" && !debt.closed)
    .reduce((sum, debt) => sum + (debt.currency === "USD" ? debt.remaining : debt.remaining / summary.settings.cdfPerUsd), 0);
  return (
    <Panel
      title={tr(fr, "Dettes et crédits", "Debts and credits")}
      icon={<HandCoins className="size-4" />}
      action={
        <button type="button" className="text-xs font-semibold text-brand" onClick={() => setOpen((value) => !value)}>
          {open ? tr(fr, "Fermer", "Close") : tr(fr, "+ Dette", "+ Debt")}
        </button>
      }
    >
      {totalOwed > 0 ? (
        <p className="mb-3 rounded-xl bg-warning/[.08] px-3 py-2 text-sm text-ink">
          {tr(fr, "Il vous reste à rembourser", "You still owe")} <b className="tabular-nums">{money(totalOwed, "USD")}</b>
        </p>
      ) : null}
      {open ? (
        <form
          className="mb-3 space-y-2 rounded-xl border border-border p-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (!form.name.trim() || !(Number(form.amount.replace(",", ".")) > 0)) return toast.error(tr(fr, "Nom et montant requis.", "Name and amount required."));
            create.mutate();
          }}
        >
          <select className={selectClass} value={form.direction} onChange={(event) => setForm({ ...form, direction: event.target.value as Debt["direction"] })}>
            <option value="i_owe">{tr(fr, "Je dois (dette, crédit)", "I owe (debt, credit)")}</option>
            <option value="owed_to_me">{tr(fr, "On me doit", "Owed to me")}</option>
          </select>
          <Input placeholder={tr(fr, "Nom (ex. Crédit voiture)", "Name (e.g. Car loan)")} value={form.name} maxLength={120} onChange={(event) => setForm({ ...form, name: event.target.value })} />
          <Input placeholder={tr(fr, "Banque ou personne (facultatif)", "Bank or person (optional)")} value={form.counterparty} maxLength={120} onChange={(event) => setForm({ ...form, counterparty: event.target.value })} />
          <div className="grid grid-cols-[1fr_auto] gap-2">
            <Input inputMode="decimal" placeholder={tr(fr, "Montant total", "Total amount")} value={form.amount} onChange={(event) => setForm({ ...form, amount: event.target.value })} />
            <select className={selectClass} value={form.currency} onChange={(event) => setForm({ ...form, currency: event.target.value as Currency })}>
              <option value="USD">$ USD</option>
              <option value="CDF">FC</option>
            </select>
          </div>
          <Field label={tr(fr, "À rembourser avant (facultatif)", "Due by (optional)")}>
            <Input type="date" value={form.dueOn} onChange={(event) => setForm({ ...form, dueOn: event.target.value })} />
          </Field>
          <Button type="submit" size="sm" className="w-full" loading={create.isPending}>
            {tr(fr, "Ajouter la dette", "Add debt")}
          </Button>
        </form>
      ) : null}
      {summary.debts.length === 0 ? (
        <p className="text-sm text-ink-secondary">{tr(fr, "Aucune dette enregistrée.", "No debts recorded.")}</p>
      ) : (
        <ul className="space-y-3">
          {summary.debts.map((debt) => (
            <li key={debt.id} className={`rounded-xl border border-border p-3 ${debt.closed ? "opacity-60" : ""}`}>
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-ink">
                    {debt.name}
                    {debt.direction === "owed_to_me" ? <span className="ml-1.5 rounded bg-good/10 px-1.5 py-0.5 text-[10px] font-bold uppercase text-good">{tr(fr, "On me doit", "Owed to me")}</span> : null}
                    {debt.closed ? <span className="ml-1.5 rounded bg-surface-3 px-1.5 py-0.5 text-[10px] font-bold uppercase text-ink-secondary">{tr(fr, "Soldée", "Paid off")}</span> : null}
                  </p>
                  <p className="text-xs text-ink-muted">
                    {debt.counterparty ? `${debt.counterparty} · ` : ""}
                    {tr(fr, "Total", "Total")} {money(debt.amount, debt.currency)}
                    {debt.dueOn ? ` · ${tr(fr, "avant le", "due")} ${new Date(`${debt.dueOn}T00:00:00Z`).toLocaleDateString(fr ? "fr-FR" : "en-US", { timeZone: "UTC" })}` : ""}
                  </p>
                </div>
                <button
                  type="button"
                  className="rounded p-1 text-ink-muted hover:text-critical"
                  aria-label={tr(fr, "Supprimer", "Delete")}
                  onClick={async () => {
                    if (
                      await confirmDialog({
                        title: tr(fr, "Supprimer cette dette ?", "Delete this debt?"),
                        message: tr(fr, "Ses remboursements enregistrés seront aussi supprimés.", "Its recorded payments will be deleted too."),
                        tone: "danger",
                        confirmLabel: tr(fr, "Supprimer", "Delete"),
                      })
                    )
                      remove.mutate(debt.id);
                  }}
                >
                  <Trash2 className="size-3.5" />
                </button>
              </div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface-3">
                <div className="h-full rounded-full bg-good" style={{ width: `${debt.percent}%` }} />
              </div>
              <div className="mt-1.5 flex items-center gap-2 text-xs">
                <span className="text-ink-secondary">
                  {tr(fr, "Payé", "Paid")} {money(debt.paid, debt.currency)} ({debt.percent} %)
                </span>
                <span className="flex-1 text-right font-semibold text-ink">
                  {tr(fr, "Reste", "Left")} {money(debt.remaining, debt.currency)}
                </span>
                {!debt.closed ? (
                  <Button size="sm" variant="outline" onClick={() => onPay(debt)}>
                    {debt.direction === "owed_to_me" ? tr(fr, "Reçu", "Received") : tr(fr, "Payer", "Pay")}
                  </Button>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function Recurrings({ fr, base, summary, month, onSaved, onAdd }: { fr: boolean; base: string; summary: Summary; month: string; onSaved: () => void; onAdd: () => void }) {
  const record = useMutation({
    mutationFn: (id: string) => post(`${base}/recurring/${id}/record?month=${month}`, {}),
    onSuccess: () => {
      toast.success(tr(fr, "Enregistré.", "Recorded."));
      onSaved();
    },
    onError: (error) => toast.error(errorMessage(error)),
  });
  const update = useMutation({
    mutationFn: ({ id, body }: { id: string; body: Record<string, unknown> }) => patch(`${base}/recurring/${id}`, body),
    onSuccess: onSaved,
    onError: (error) => toast.error(errorMessage(error)),
  });
  const remove = useMutation({
    mutationFn: (id: string) => del(`${base}/recurring/${id}`),
    onSuccess: onSaved,
    onError: (error) => toast.error(errorMessage(error)),
  });
  return (
    <Panel
      title={tr(fr, "Paies et paiements réguliers", "Paychecks and regular payments")}
      icon={<Repeat className="size-4" />}
      action={
        <button type="button" className="text-xs font-semibold text-brand" onClick={onAdd}>
          {tr(fr, "+ Ajouter", "+ Add")}
        </button>
      }
    >
      {summary.recurring.length === 0 ? (
        <p className="text-sm text-ink-secondary">
          {tr(fr, "Ajoutez votre paie (toutes les 2 semaines), loyer, carburant… : calculés automatiquement à chaque date.", "Add your paycheck (every 2 weeks), rent, fuel…: calculated automatically on each date.")}
        </p>
      ) : (
        <ul className="space-y-2">
          {summary.recurring.map((row) => (
            <li key={row.id} className={`flex items-center gap-2 rounded-xl border border-border px-3 py-2 ${row.active ? "" : "opacity-50"}`}>
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-1.5 truncate text-sm font-medium text-ink">
                  {row.label}
                  {row.autoRecord && row.active ? <span className="rounded bg-brand/10 px-1.5 text-[10px] font-bold uppercase text-brand">Auto</span> : null}
                </p>
                <p className="truncate text-xs text-ink-muted">
                  {[
                    frequencyLabel(row.frequency, fr),
                    row.nextOn ? `${tr(fr, "prochain", "next")} ${dateLabel(row.nextOn, fr)}` : null,
                    row.endsOn ? `${tr(fr, "jusqu’au", "until")} ${dateLabel(row.endsOn, fr)}` : null,
                    row.debtName ?? row.categoryName,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </div>
              <span className={`text-sm font-semibold tabular-nums ${row.kind === "income" ? "text-good" : "text-ink"}`}>{money(row.amount, row.currency)}</span>
              {!row.autoRecord && row.active && !row.doneThisMonth ? (
                <Button size="sm" variant="outline" loading={record.isPending && record.variables === row.id} onClick={() => record.mutate(row.id)}>
                  {row.kind === "income" ? tr(fr, "Reçu ?", "Received?") : tr(fr, "Payé ?", "Paid?")}
                </Button>
              ) : null}
              <button
                type="button"
                className="rounded p-1 text-ink-muted hover:text-ink"
                title={row.active ? tr(fr, "Mettre en pause", "Pause") : tr(fr, "Réactiver", "Resume")}
                onClick={() => update.mutate({ id: row.id, body: { active: !row.active } })}
              >
                {row.active ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
              </button>
              <button
                type="button"
                className="rounded p-1 text-ink-muted hover:text-critical"
                aria-label={tr(fr, "Supprimer", "Delete")}
                onClick={async () => {
                  if (await confirmDialog({ title: tr(fr, "Supprimer ce paiement régulier ?", "Delete this regular payment?"), message: tr(fr, "Les mouvements déjà enregistrés restent.", "Entries already recorded stay."), tone: "danger", confirmLabel: tr(fr, "Supprimer", "Delete") }))
                    remove.mutate(row.id);
                }}
              >
                <Trash2 className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

/** The whole year: money in and out per month, recorded and planned, pay days. */
function YearView({ fr, data, show, onOpenMonth }: { fr: boolean; data: YearData; show: (usd: number) => string; onOpenMonth: (month: string) => void }) {
  const { totals } = data;
  const max = Math.max(1, ...data.months.flatMap((row) => [row.totalInUsd, row.totalOutUsd]));
  const monthName = (month: string, format: "short" | "long" = "short") => new Date(`${month}-01T00:00:00Z`).toLocaleDateString(fr ? "fr-FR" : "en-US", { month: format, timeZone: "UTC" });
  const current = thisMonth();
  const card = "rounded-2xl border border-border bg-surface-1 p-4";
  const caption = "text-xs font-semibold uppercase tracking-wide text-ink-muted";
  const topCategories = data.categories.slice(0, 8);
  const categoryMax = Math.max(1, ...topCategories.map((row) => row.usd));
  return (
    <div className="space-y-4">
      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className={card}>
          <p className={caption}>{tr(fr, `Reçu en ${data.year}`, `Received in ${data.year}`)}</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-good">{show(totals.inUsd)}</p>
          <p className="text-xs text-ink-secondary">
            {show(totals.recordedInUsd)} {tr(fr, "reçu", "received")} · {show(totals.plannedInUsd)} {tr(fr, "prévu", "planned")}
          </p>
        </div>
        <div className={card}>
          <p className={caption}>{tr(fr, `Dépensé en ${data.year}`, `Spent in ${data.year}`)}</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-ink">{show(totals.outUsd)}</p>
          <p className="text-xs text-ink-secondary">
            {show(totals.recordedOutUsd)} {tr(fr, "payé", "paid")} · {show(totals.plannedOutUsd)} {tr(fr, "prévu", "planned")}
          </p>
        </div>
        <div className={`rounded-2xl border p-4 ${totals.balanceUsd >= 0 ? "border-good/30 bg-good/[.07]" : "border-critical/30 bg-critical/[.07]"}`}>
          <p className={caption}>{tr(fr, "Il reste sur l’année", "Left for the year")}</p>
          <p className={`mt-1 text-2xl font-semibold tabular-nums ${totals.balanceUsd >= 0 ? "text-good" : "text-critical"}`}>{show(totals.balanceUsd)}</p>
          <p className="text-xs text-ink-secondary">{tr(fr, "Reçu − dépensé (réel + prévu)", "Received − spent (actual + planned)")}</p>
        </div>
        <div className={card}>
          <p className={caption}>{tr(fr, "Dépense moyenne / mois", "Average spend / month")}</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-ink">{show(totals.averageMonthlyOutUsd)}</p>
          <p className="text-xs text-ink-secondary">{tr(fr, `${data.paydays.length} paie(s) dans l’année`, `${data.paydays.length} paycheck(s) this year`)}</p>
        </div>
      </section>

      <Panel title={tr(fr, `Mois par mois — ${data.year}`, `Month by month — ${data.year}`)} icon={<CalendarDays className="size-4" />}>
        <div className="flex h-56 items-end gap-1.5 sm:gap-3">
          {data.months.map((row) => (
            <button key={row.month} type="button" onClick={() => onOpenMonth(row.month)} className="group flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1" title={`${monthName(row.month, "long")} : +${show(row.totalInUsd)} / −${show(row.totalOutUsd)}`}>
              <div className="flex w-full flex-1 items-end justify-center gap-0.5">
                {[
                  { recorded: row.inUsd, planned: row.plannedInUsd, color: "bg-good" },
                  { recorded: row.outUsd, planned: row.plannedOutUsd, color: "bg-critical" },
                ].map((bar, index) => (
                  <div key={index} className="flex h-full w-1/2 max-w-5 flex-col justify-end">
                    <div className={`${bar.color} rounded-t opacity-35`} style={{ height: `${(bar.planned / max) * 100}%` }} />
                    <div className={`${bar.color} ${bar.planned ? "" : "rounded-t"}`} style={{ height: `${(bar.recorded / max) * 100}%` }} />
                  </div>
                ))}
              </div>
              <span className={`text-[11px] font-semibold capitalize ${row.month === current ? "text-brand" : "text-ink-muted"} group-hover:text-ink`}>{monthName(row.month)}</span>
            </button>
          ))}
        </div>
        <p className="mt-3 flex flex-wrap gap-4 text-[11px] text-ink-muted">
          <span className="flex items-center gap-1"><span className="size-2.5 rounded-sm bg-good" />{tr(fr, "Reçu", "Received")}</span>
          <span className="flex items-center gap-1"><span className="size-2.5 rounded-sm bg-critical" />{tr(fr, "Dépensé", "Spent")}</span>
          <span className="flex items-center gap-1"><span className="size-2.5 rounded-sm bg-ink-muted/35" />{tr(fr, "Clair = prévu", "Light = planned")}</span>
          <span>{tr(fr, "Cliquez un mois pour l’ouvrir.", "Click a month to open it.")}</span>
        </p>
      </Panel>

      <div className="grid gap-4 lg:grid-cols-[1.25fr_.75fr]">
        <Panel title={tr(fr, "Tableau de l’année", "Year table")} icon={<Wallet className="size-4" />}>
          <div className="-mx-4 overflow-x-auto px-4">
            <table className="w-full min-w-[34rem] text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wide text-ink-muted">
                  <th className="py-2 font-semibold">{tr(fr, "Mois", "Month")}</th>
                  <th className="py-2 text-right font-semibold">{tr(fr, "Reçu", "Received")}</th>
                  <th className="py-2 text-right font-semibold">{tr(fr, "Dépensé", "Spent")}</th>
                  <th className="py-2 text-right font-semibold">{tr(fr, "Reste", "Left")}</th>
                  <th className="py-2 text-right font-semibold">{tr(fr, "Cumul", "Running")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {data.months.map((row) => (
                  <tr key={row.month} className={`cursor-pointer hover:bg-surface-2 ${row.month === current ? "bg-brand/[.05]" : ""}`} onClick={() => onOpenMonth(row.month)}>
                    <td className="py-2 font-medium capitalize text-ink">{monthName(row.month, "long")}</td>
                    <td className="py-2 text-right tabular-nums text-good">
                      {show(row.totalInUsd)}
                      {row.plannedInUsd > 0 ? <span className="block text-[11px] text-ink-muted">{tr(fr, "dont prévu", "incl. planned")} {show(row.plannedInUsd)}</span> : null}
                    </td>
                    <td className="py-2 text-right tabular-nums text-ink">
                      {show(row.totalOutUsd)}
                      {row.plannedOutUsd > 0 ? <span className="block text-[11px] text-ink-muted">{tr(fr, "dont prévu", "incl. planned")} {show(row.plannedOutUsd)}</span> : null}
                    </td>
                    <td className={`py-2 text-right font-semibold tabular-nums ${row.balanceUsd >= 0 ? "text-good" : "text-critical"}`}>{show(row.balanceUsd)}</td>
                    <td className={`py-2 text-right tabular-nums ${row.cumulativeUsd >= 0 ? "text-ink-secondary" : "text-critical"}`}>{show(row.cumulativeUsd)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-border-strong font-semibold">
                  <td className="py-2 text-ink">{tr(fr, "Total", "Total")}</td>
                  <td className="py-2 text-right tabular-nums text-good">{show(totals.inUsd)}</td>
                  <td className="py-2 text-right tabular-nums text-ink">{show(totals.outUsd)}</td>
                  <td className={`py-2 text-right tabular-nums ${totals.balanceUsd >= 0 ? "text-good" : "text-critical"}`}>{show(totals.balanceUsd)}</td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        </Panel>

        <div className="space-y-4">
          <Panel title={tr(fr, "Calendrier des paies", "Pay calendar")} icon={<CalendarDays className="size-4" />}>
            {data.paydays.length === 0 ? (
              <p className="text-sm text-ink-secondary">{tr(fr, "Ajoutez votre paie avec « Ajouter » → Revenu → Toutes les 2 semaines.", "Add your paycheck with “Add” → Income → Every 2 weeks.")}</p>
            ) : (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-2 xl:grid-cols-3">
                {data.months.map((row) => {
                  const days = data.paydays.filter((item) => item.on.startsWith(row.month));
                  return (
                    <div key={row.month} className="rounded-xl border border-border p-2">
                      <p className="text-[11px] font-semibold uppercase text-ink-muted">{monthName(row.month)}</p>
                      <div className="mt-1 flex flex-wrap gap-1">
                        {days.length ? (
                          days.map((item) => (
                            <span
                              key={`${item.on}-${item.label}`}
                              title={`${item.label} · ${show(item.amountUsd)}`}
                              className={`grid size-7 place-items-center rounded-full text-xs font-bold tabular-nums ${item.recorded ? "bg-good text-white" : "bg-good/15 text-good"}`}
                            >
                              {Number(item.on.slice(8, 10))}
                            </span>
                          ))
                        ) : (
                          <span className="text-xs text-ink-muted">—</span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Panel>
          {topCategories.length ? (
            <Panel title={tr(fr, "Où va l’argent", "Where the money goes")} icon={<PiggyBank className="size-4" />}>
              <ul className="space-y-2">
                {topCategories.map((row) => (
                  <li key={row.name} className="text-xs">
                    <div className="flex justify-between text-ink">
                      <span className="truncate">{row.name === "—" ? tr(fr, "Sans catégorie", "Uncategorised") : row.name}</span>
                      <span className="tabular-nums text-ink-secondary">{show(row.usd)}</span>
                    </div>
                    <div className="mt-1 h-1.5 rounded-full" style={{ width: `${(row.usd / categoryMax) * 100}%`, background: row.color ?? "#94a3b8" }} />
                  </li>
                ))}
              </ul>
            </Panel>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function SettingsButton({ fr, base, settings, onSaved }: { fr: boolean; base: string; settings: Summary["settings"]; onSaved: () => void }) {
  const [open, setOpen] = useState(false);
  const [rate, setRate] = useState(String(settings.cdfPerUsd));
  const save = useMutation({
    mutationFn: (input: { cdfPerUsd?: number; displayCurrency?: Currency }) => put(`${base}/settings`, input),
    onSuccess: () => {
      setOpen(false);
      onSaved();
    },
    onError: (error) => toast.error(errorMessage(error)),
  });
  return (
    <div className="relative flex items-center gap-1">
      <div className="flex rounded-xl border border-border bg-surface-1 p-1">
        {(["USD", "CDF"] as const).map((value) => (
          <button
            key={value}
            type="button"
            onClick={() => save.mutate({ displayCurrency: value })}
            className={`rounded-lg px-2.5 py-1 text-xs font-bold ${settings.displayCurrency === value ? "bg-surface-3 text-ink" : "text-ink-muted"}`}
          >
            {value === "USD" ? "$" : "FC"}
          </button>
        ))}
      </div>
      <button type="button" className="rounded-xl border border-border bg-surface-1 p-2 text-ink-secondary hover:text-ink" aria-label={tr(fr, "Taux", "Rate")} onClick={() => setOpen((value) => !value)}>
        <Settings2 className="size-4" />
      </button>
      {open ? (
        <form
          className="absolute right-0 top-11 z-20 w-64 space-y-2 rounded-xl border border-border bg-surface-1 p-3 shadow-xl"
          onSubmit={(event) => {
            event.preventDefault();
            const value = Number(rate.replace(",", "."));
            if (value > 0) save.mutate({ cdfPerUsd: value });
          }}
        >
          <Field label={tr(fr, "Taux : FC pour 1 $", "Rate: FC for $1")} hint={tr(fr, "Utilisé pour les nouveaux mouvements.", "Used for new entries.")}>
            <Input inputMode="decimal" value={rate} onChange={(event) => setRate(event.target.value)} />
          </Field>
          <Button type="submit" size="sm" className="w-full" loading={save.isPending}>
            {tr(fr, "Enregistrer", "Save")}
          </Button>
        </form>
      ) : null}
    </div>
  );
}
