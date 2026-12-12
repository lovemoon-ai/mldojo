"use client";

import * as React from "react";
import { Check, Copy } from "lucide-react";
import { useApi } from "@/lib/hooks";
import { useT } from "@/lib/i18n";
import type { QueueJob, QueueResource, QueueResources } from "@/lib/types";
import { cn, formatDuration, formatTime } from "@/lib/utils";
import { Empty, ErrorBox, Loading, Mono, Section } from "@/components/common";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

/** Copies `text`; falls back to execCommand where navigator.clipboard is missing (plain-http intranet). */
function CopyButton({ text, label }: { text: string; label: string }) {
  const [done, setDone] = React.useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
    }
    setDone(true);
    setTimeout(() => setDone(false), 1500);
  };
  return (
    <button type="button" title={label} aria-label={label} onClick={copy} className="shrink-0 rounded-sm p-0.5 text-muted-foreground hover:bg-accent hover:text-foreground">
      {done ? <Check className="size-3.5 text-emerald-600" /> : <Copy className="size-3.5" />}
    </button>
  );
}

function UsageBar({ q }: { q: QueueResource }) {
  const pct = q.total > 0 ? Math.min(100, (q.used / q.total) * 100) : 0;
  const full = q.total > 0 && q.free <= 0;
  return (
    <div className="flex min-w-32 items-center gap-2">
      <div
        className={cn("h-1.5 flex-1 overflow-hidden rounded-full", full ? "bg-amber-500/20" : "bg-[color-mix(in_srgb,var(--chart-1)_18%,transparent)]")}
        role="meter"
        aria-valuemin={0}
        aria-valuemax={q.total}
        aria-valuenow={q.used}
      >
        <div className={cn("h-full rounded-full", full && "bg-amber-500")} style={{ width: `${pct}%`, background: full ? undefined : "var(--chart-1)" }} />
      </div>
      <span className="whitespace-nowrap text-xs tabular-nums text-muted-foreground">
        {q.used}/{q.total}
      </span>
    </div>
  );
}

type Phase = "running" | "queued";

/** The running or queued jobs of one queue, fetched when opened. */
function ResourceJobsDialog({ q, phase, onClose }: { q: QueueResource; phase: Phase; onClose: () => void }) {
  const { t } = useT();
  const qs = new URLSearchParams({ plugin: q.plugin, cluster: q.cluster, queue: q.name, phase });
  const { data, error, loading, reload } = useApi<{ jobs: QueueJob[] }>(`/queues/resources/jobs?${qs}`);
  const jobs = data?.jobs ?? [];
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} className="max-w-4xl">
      <DialogHeader>
        <DialogTitle>
          {phase === "running" ? t("Running jobs") : t("Queued jobs")} · <Mono>{q.name}</Mono>
        </DialogTitle>
      </DialogHeader>
      <ErrorBox error={error} onRetry={reload} />
      {loading && !data ? (
        <Loading />
      ) : jobs.length === 0 ? (
        !error && <Empty>{t("No jobs")}</Empty>
      ) : (
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              {phase === "queued" && <TableHead className="text-right">#</TableHead>}
              <TableHead>{t("Name")}</TableHead>
              <TableHead>{t("User")}</TableHead>
              <TableHead>{t("Resources")}</TableHead>
              <TableHead>{phase === "running" ? t("Started") : t("Created")}</TableHead>
              {phase === "queued" && <TableHead className="text-right">{t("Waiting")}</TableHead>}
            </TableRow>
          </TableHeader>
          <TableBody>
            {jobs.map((j) => (
              <TableRow key={j.id}>
                {phase === "queued" && <TableCell className="text-right tabular-nums">{j.rank ?? ""}</TableCell>}
                <TableCell className="max-w-xs">
                  {j.url ? (
                    <div className="flex items-center gap-1">
                      <a href={j.url} target="_blank" rel="noreferrer" className="truncate font-mono text-xs hover:underline">
                        {j.name}
                      </a>
                      <CopyButton text={j.url} label={t("Copy link")} />
                    </div>
                  ) : (
                    <div className="truncate font-mono text-xs">{j.name}</div>
                  )}
                  {j.priority && <div className="text-xs text-muted-foreground">{j.priority}</div>}
                </TableCell>
                <TableCell className="text-xs">{j.user}</TableCell>
                <TableCell className="text-xs">{j.resource?.replaceAll("_", " ") ?? "—"}</TableCell>
                <TableCell className="whitespace-nowrap text-xs">{formatTime(phase === "running" ? j.started_at : j.created_at)}</TableCell>
                {phase === "queued" && (
                  <TableCell className="whitespace-nowrap text-right text-xs">{j.queued_sec ? formatDuration(j.queued_sec * 1000) : "—"}</TableCell>
                )}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </Dialog>
  );
}

/** Live capacity of the scheduler queues behind the queue plugins (GET /queues/resources). */
export function QueueResourcesCard() {
  const { data, error, reload } = useApi<QueueResources>("/queues/resources", { interval: 30000 });
  const [showAll, setShowAll] = React.useState(false);
  const [open, setOpen] = React.useState<{ q: QueueResource; phase: Phase } | null>(null);
  const { t } = useT();
  const all = data?.queues ?? [];
  const errors = Object.entries(data?.errors ?? {});
  if (!error && all.length === 0 && errors.length === 0) return null;
  const hidden = all.filter((q) => !q.usable).length;
  const rows = showAll ? all : all.filter((q) => q.usable);
  return (
    <Section
      title={t("Cluster resources")}
      actions={
        hidden > 0 && (
          <Button variant="ghost" size="xs" onClick={() => setShowAll(!showAll)}>
            {showAll ? t("Hide queues without permission") : t("Show {n} queues without permission", { n: hidden })}
          </Button>
        )
      }
    >
      <ErrorBox error={error} onRetry={reload} />
      {errors.map(([plugin, msg]) => (
        <div key={plugin} className="text-xs text-amber-700 dark:text-amber-400">
          {plugin}: {msg}
        </div>
      ))}
      {rows.length > 0 && (
        <Card>
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>{t("Queue")}</TableHead>
                <TableHead>{t("Accelerator")}</TableHead>
                <TableHead>{t("Used / total")}</TableHead>
                <TableHead className="text-right">{t("Free")}</TableHead>
                <TableHead className="text-right">{t("Running / queued jobs")}</TableHead>
                <TableHead className="hidden text-right md:table-cell">{t("Utilization")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((q) => (
                <TableRow key={`${q.plugin}/${q.name}`} className={cn(!q.usable && "opacity-60")}>
                  <TableCell className="max-w-md">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate font-mono text-xs font-medium">{q.name}</span>
                      {q.queue_id && <Badge variant="info">{t("registered")}</Badge>}
                      {!q.usable && <Badge variant="muted">{t("no permission")}</Badge>}
                    </div>
                    <div className="truncate text-xs text-muted-foreground">
                      {q.plugin} · {q.cluster}
                    </div>
                  </TableCell>
                  <TableCell className="text-xs">
                    {q.accelerator.replaceAll("_", " ")}
                    {q.unit === "cpu" && <span className="text-muted-foreground"> ({t("cores")})</span>}
                  </TableCell>
                  <TableCell>
                    <UsageBar q={q} />
                  </TableCell>
                  <TableCell className={cn("text-right tabular-nums", q.free > 0 ? "text-emerald-700 dark:text-emerald-400" : "text-muted-foreground")}>
                    {q.free}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    <button type="button" disabled={!q.usable} className="enabled:cursor-pointer enabled:hover:underline" onClick={() => setOpen({ q, phase: "running" })}>
                      {q.running_jobs}
                    </button>
                    {" / "}
                    <button
                      type="button"
                      disabled={!q.usable}
                      className={cn("enabled:cursor-pointer enabled:hover:underline", q.queued_jobs > 0 && "text-amber-700 dark:text-amber-400")}
                      onClick={() => setOpen({ q, phase: "queued" })}
                    >
                      {q.queued_jobs}
                    </button>
                    {q.queued_jobs > 0 && q.queued_wait_sec > 0 && (
                      <div className="text-xs text-muted-foreground">{t("oldest waiting {d}", { d: formatDuration(q.queued_wait_sec * 1000) })}</div>
                    )}
                  </TableCell>
                  <TableCell className="hidden text-right tabular-nums md:table-cell">
                    {q.utilization == null ? "—" : `${Math.round(q.utilization * 100)}%`}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}
      {open && <ResourceJobsDialog key={`${open.q.plugin}/${open.q.name}/${open.phase}`} q={open.q} phase={open.phase} onClose={() => setOpen(null)} />}
    </Section>
  );
}
