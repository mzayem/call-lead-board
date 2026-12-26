"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowDown,
  ArrowUp,
  BarChart3,
  Columns3,
  Download,
  ListPlus,
  Loader2,
  Mail,
  Pencil,
  Plus,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
import type { Lead } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { Checkbox } from "@/components/ui/checkbox";
import { toast } from "@/components/app/toast";
import { EMAIL_FULL, useEmailFull } from "@/lib/mail-queue";
import { api, patchLead, toQuery } from "@/lib/client";
import { notifyChanged, onChanged, useSettings, useStore } from "@/lib/store";
import {
  Cell,
  COLS,
  colLabel,
  scopeCols,
  defaultVisible,
  type CellCtx,
} from "./columns";
import { DEFAULT_QUICK, QuickBar, SidePanel, type F } from "./filters";
import {
  AddCarrierModal,
  BulkEditModal,
  BulkEmailModal,
  ChartModal,
  ColumnsModal,
  SequenceModal,
  type Target,
} from "./modals";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { buttonVariants } from "@/components/ui/button";
import { confirmAsk, fetchAll, Sel } from "./util";

export type Scope = "accounts" | "opportunities" | "closed_lost" | "customers";
const EMPTY_TAGS: { tag: string; count: number }[] = [];

function readWidths(scope: string): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem("dd:colw:" + scope) || "{}");
  } catch {
    return {};
  }
}

export function LeadList({
  scope,
  initialFilters,
}: {
  scope: Scope;
  initialFilters?: F;
}) {
  const colScope = scope === "closed_lost" ? "opportunities" : scope;
  const [settings] = useSettings();
  const [extras, setExtras] = useStore("extras");
  const [colStore] = useStore("columns");
  const [savedAll, setSaved] = useStore("savedFilters");
  const [f, setF] = useState<F>(initialFilters ?? {});
  const [page, setPage] = useState(1);
  const [per, setPer] = useState(50);
  const [rows, setRows] = useState<Lead[]>([]);
  const [total, setTotal] = useState(0);
  const [tick, setTick] = useState(0);
  const [tags, setTags] = useState(EMPTY_TAGS);
  const [sel, setSel] = useState<Map<string, Lead>>(new Map());
  const [allMatching, setAllMatching] = useState(false);
  const [panel, setPanel] = useState(false);
  const [modal, setModal] = useState<
    "" | "email" | "seq" | "edit" | "chart" | "add" | "cols"
  >("");
  const [compose, setCompose] = useState<Lead[] | null>(null);
  const [naming, setNaming] = useState(false);
  const [fName, setFName] = useState("");
  const [owners, setOwners] = useState<string[]>([]);
  const [widths, setWidths] = useState(() => readWidths(colScope));
  const [widthScope, setWidthScope] = useState(colScope);
  if (widthScope !== colScope) {
    setWidthScope(colScope);
    setWidths(readWidths(colScope));
  }
  const reqId = useRef(0);
  const emailFull = useEmailFull();

  const setFilters = useCallback((p: F) => {
    setF((x) => ({ ...x, ...p }));
    setPage(1);
    setSel(new Map());
    setAllMatching(false);
  }, []);
  const baseQuery = useMemo(
    () =>
      toQuery({
        view: scope,
        ...(scope === "accounts" && !f.sort
          ? { sort: "score", dir: "desc" }
          : {}),
        ...f,
      }),
    [scope, f],
  );
  const query = useMemo(
    () => `${baseQuery}&${toQuery({ page, per })}`,
    [baseQuery, page, per],
  );

  useEffect(() => onChanged(() => setTick((t) => t + 1)), []);
  // loading until the latest request (query + refetch tick) has finished
  const request = `${query}#${tick}`;
  const [doneRequest, setDoneRequest] = useState("");
  const loading = doneRequest !== request;
  useEffect(() => {
    const id = ++reqId.current;
    api<{ rows: Lead[]; total: number }>(`/api/leads?${query}`)
      .then((r) => {
        if (id !== reqId.current) return;
        setRows(r.rows);
        setTotal(r.total);
        setOwners((o) =>
          [
            ...new Set([
              ...o,
              ...r.rows.map((x) => x.owner).filter((x): x is string => !!x),
            ]),
          ].sort(),
        );
      })
      .catch((e) => toast.error(e.message))
      .finally(() => {
        if (id === reqId.current) setDoneRequest(request);
      });
  }, [query, request]);
  useEffect(() => {
    api<{ tags: { tag: string; count: number }[] }>("/api/leads/stats")
      .then((s) => setTags(s.tags ?? []))
      .catch(() => {});
  }, [tick]);

  const cfg = colStore[colScope];
  const all = scopeCols(colScope).map((c) => c.id);
  const order = cfg
    ? [
        ...cfg.order.filter((i) => all.includes(i)),
        ...all.filter((i) => !cfg.order.includes(i)),
      ]
    : all;
  const dv = defaultVisible(colScope);
  const visible = order.filter((id) =>
    cfg
      ? cfg.visible.includes(id) || (!cfg.order.includes(id) && dv.includes(id))
      : dv.includes(id),
  );
  const quick =
    cfg?.quick ??
    (scope === "customers" ? [...DEFAULT_QUICK, "owner"] : DEFAULT_QUICK);
  const saved = savedAll.filter((s) => s.scope === colScope);
  const wOf = (id: string) =>
    widths[id] ?? COLS.find((c) => c.id === id)!.width;

  const ctx: CellCtx = {
    scope,
    research: settings.researchLinks,
    targetRpm: (id) => extras[id]?.targetRpm,
    setTargetRpm: (id, v) =>
      setExtras((e) => ({ ...e, [id]: { ...e[id], targetRpm: v } })),
    patch: (l, set) => {
      setRows((rs) =>
        rs.map((r) => (r.id === l.id ? ({ ...r, ...set } as Lead) : r)),
      );
      patchLead(l.id, { set }).catch((e) => {
        toast.error(e.message);
        setTick((t) => t + 1);
      });
    },
    tag: (l, add, remove) => {
      setRows((rs) =>
        rs.map((r) =>
          r.id === l.id
            ? {
                ...r,
                tags: add
                  ? [...new Set([...r.tags, add])]
                  : r.tags.filter((t) => t !== remove),
              }
            : r,
        ),
      );
      patchLead(
        l.id,
        add ? { addTags: [add] } : { removeTags: [remove!] },
      ).catch((e) => {
        toast.error(e.message);
        setTick((t) => t + 1);
      });
    },
    compose: (l) => setCompose([l]),
  };

  const startResize = (id: string, e: React.MouseEvent) => {
    e.preventDefault();
    const x0 = e.clientX,
      w0 = wOf(id);
    const mv = (ev: MouseEvent) =>
      setWidths((w) => ({ ...w, [id]: Math.max(50, w0 + ev.clientX - x0) }));
    const up = () => {
      window.removeEventListener("mousemove", mv);
      window.removeEventListener("mouseup", up);
      setWidths((w) => {
        localStorage.setItem("dd:colw:" + colScope, JSON.stringify(w));
        return w;
      });
    };
    window.addEventListener("mousemove", mv);
    window.addEventListener("mouseup", up);
  };
  const sortBy = (key?: string) => {
    if (!key) return;
    setFilters({
      sort: key,
      dir: f.sort === key && f.dir !== "asc" ? "asc" : "desc",
    });
  };

  const pageAllSelected = rows.length > 0 && rows.every((r) => sel.has(r.id));
  const togglePage = () => {
    setAllMatching(false);
    setSel((m) => {
      const n = new Map(m);
      if (pageAllSelected) rows.forEach((r) => n.delete(r.id));
      else rows.forEach((r) => n.set(r.id, r));
      return n;
    });
  };
  const toggle = (l: Lead) => {
    setAllMatching(false);
    setSel((m) => {
      const n = new Map(m);
      if (n.has(l.id)) n.delete(l.id);
      else n.set(l.id, l);
      return n;
    });
  };
  const count = allMatching ? total : sel.size;
  const target: Target = allMatching
    ? { query: baseQuery, count: total }
    : { ids: [...sel.keys()], count: sel.size };
  const resolve = async () =>
    allMatching ? fetchAll(baseQuery, 5000) : [...sel.values()];

  async function del() {
    if (!(await confirmAsk(`Delete ${count} lead(s)? This cannot be undone.`)))
      return;
    const t = toast.loading(`Deleting ${count} lead(s)…`);
    try {
      await api("/api/leads/bulk", {
        method: "DELETE",
        json:
          target.query !== undefined
            ? { query: target.query }
            : { ids: target.ids },
      });
      notifyChanged();
      t.success(`Deleted ${count} lead(s)`);
      setSel(new Map());
      setAllMatching(false);
    } catch (e) {
      t.error((e as Error).message);
    }
  }
  function saveFilter() {
    setFName("");
    setNaming(true);
  }
  function commitSave() {
    const name = fName;
    setNaming(false);
    if (!name.trim()) return;
    setSaved((s) => [
      ...s.filter((x) => !(x.scope === colScope && x.name === name.trim())),
      { name: name.trim(), scope: colScope, query: toQuery(f) },
    ]);
  }
  const applySaved = (name: string) => {
    const s = saved.find((x) => x.name === name);
    if (s) {
      const o: F = {};
      new URLSearchParams(s.query).forEach((v, k) => {
        o[k] = v;
      });
      setF(o);
      setPage(1);
      setSel(new Map());
    }
  };
  const resetAll = () => {
    setF({});
    setPage(1);
    setSel(new Map());
  };

  const hasFilters = Object.values(f).some(Boolean);
  const pages = Math.max(1, Math.ceil(total / per));
  const sortLabel = (key?: string) =>
    key && f.sort === key ? (
      f.dir === "asc" ? (
        <ArrowUp className="size-3" />
      ) : (
        <ArrowDown className="size-3" />
      )
    ) : null;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          variant="outline"
          disabled={!count || emailFull}
          onClick={() => setModal("email")}
        >
          <Mail />
          {emailFull ? EMAIL_FULL : "Email selected"}
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={!count}
          onClick={() => setModal("seq")}
        >
          <ListPlus />
          Add to sequence
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={!count}
          onClick={() => setModal("edit")}
        >
          <Pencil />
          Bulk edit
        </Button>
        <Button size="sm" variant="destructive" disabled={!count} onClick={del}>
          <Trash2 />
          Delete selected
        </Button>
        <span className="mx-1 h-5 w-px bg-border" />
        <Button size="sm" variant="outline" onClick={() => setModal("chart")}>
          <BarChart3 />
          Chart
        </Button>
        <Button
          size="sm"
          variant="outline"
          nativeButton={false}
          render={<a href={`/api/leads/export?${baseQuery}`} />}
          onClick={() => {
            toast.info("Preparing CSV download…");
            return new Promise((r) => setTimeout(r, 3000));
          }}
        >
          <Download />
          CSV
        </Button>
        <Button size="sm" variant="outline" onClick={() => setModal("cols")}>
          <Columns3 />
          Columns
        </Button>
        <Chip size="sm" active={panel} onClick={() => setPanel((p) => !p)}>
          <SlidersHorizontal />
          Filters
        </Chip>
        <Button size="sm" className="ml-auto" onClick={() => setModal("add")}>
          <Plus />
          Add carrier
        </Button>
      </div>
      <QuickBar
        f={f}
        set={setFilters}
        tags={tags}
        quick={quick}
        saved={saved}
        owners={owners}
        onSave={saveFilter}
        onApplySaved={applySaved}
        onDeleteSaved={(n) =>
          setSaved((s) =>
            s.filter((x) => !(x.scope === colScope && x.name === n)),
          )
        }
      />
      {hasFilters && (
        <div>
          <Button
            variant="link"
            size="xs"
            className="h-auto px-0"
            onClick={resetAll}
          >
            Clear all filters
          </Button>
        </div>
      )}
      {count > 0 && (
        <div className="rounded-lg bg-primary/10 px-3 py-1.5 text-sm">
          {allMatching
            ? `All ${total} matching selected.`
            : `${sel.size} selected.`}{" "}
          {!allMatching && pageAllSelected && total > rows.length && (
            <Button
              variant="link"
              size="xs"
              className="h-auto px-0 font-medium"
              onClick={() => setAllMatching(true)}
            >
              Select all {total} matching
            </Button>
          )}{" "}
          <Button
            variant="link"
            size="xs"
            className="h-auto px-0"
            onClick={() => {
              setSel(new Map());
              setAllMatching(false);
            }}
          >
            Clear
          </Button>
        </div>
      )}
      <div className="flex items-start gap-3">
        {panel && (
          <SidePanel
            key={baseQuery}
            scope={colScope}
            f={f}
            set={(p) => setFilters(p)}
            tags={tags}
            owners={owners}
            onClose={() => setPanel(false)}
            onReset={resetAll}
          />
        )}
        <div className="min-w-0 flex-1">
          <div
            aria-busy={loading}
            className={`overflow-auto rounded-xl border border-border transition-opacity ${loading && rows.length ? "opacity-60" : ""}`}
          >
            <Table
              className="table-fixed border-collapse text-sm"
              style={{ width: 40 + visible.reduce((a, id) => a + wOf(id), 0) }}
            >
              <TableHeader className="sticky top-0 z-10 bg-card">
                <TableRow>
                  <TableHead style={{ width: 40 }} className="h-auto p-2">
                    <Checkbox
                      aria-label="Select page"
                      checked={pageAllSelected}
                      onCheckedChange={togglePage}
                    />
                  </TableHead>
                  {visible.map((id) => {
                    const c = COLS.find((x) => x.id === id)!;
                    return (
                      <TableHead
                        key={id}
                        style={{ width: wOf(id) }}
                        className="relative h-auto border-l border-border p-2 text-left text-xs font-medium text-muted-foreground"
                        aria-sort={
                          f.sort === c.sort && c.sort
                            ? f.dir === "asc"
                              ? "ascending"
                              : "descending"
                            : undefined
                        }
                      >
                        {c.sort ? (
                          <Button
                            variant="ghost"
                            size="xs"
                            className="h-auto gap-1 px-1 text-xs font-medium"
                            onClick={() => sortBy(c.sort)}
                          >
                            {colLabel(id, colScope)}
                            {sortLabel(c.sort)}
                          </Button>
                        ) : (
                          colLabel(id, colScope)
                        )}
                        <span
                          role="separator"
                          aria-label="Resize column"
                          className="absolute top-0 right-0 h-full w-1.5 cursor-col-resize hover:bg-primary/50"
                          onMouseDown={(e) => startResize(id, e)}
                        />
                      </TableHead>
                    );
                  })}
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((l) => (
                  <TableRow
                    key={l.id}
                    className={`border-t border-border align-top ${sel.has(l.id) || allMatching ? "bg-primary/5" : ""}`}
                  >
                    <TableCell className="p-2">
                      <Checkbox
                        aria-label={`Select ${l.company}`}
                        checked={sel.has(l.id) || allMatching}
                        onCheckedChange={() => toggle(l)}
                      />
                    </TableCell>
                    {visible.map((id) => (
                      <TableCell
                        key={id}
                        className="overflow-hidden whitespace-normal p-2"
                        style={{ width: wOf(id) }}
                      >
                        <Cell id={id} l={l} ctx={ctx} />
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            {!loading && rows.length === 0 && (
              <div className="flex flex-col items-center gap-3 p-10 text-center">
                <p className="text-muted-foreground">
                  {hasFilters
                    ? "No accounts match these filters."
                    : "Nothing here yet."}
                </p>
                <div className="flex gap-2">
                  <Button onClick={() => setModal("add")}>
                    <Plus />
                    Add carrier
                  </Button>
                  <Link
                    href="/import"
                    className={buttonVariants({ variant: "outline" })}
                  >
                    Find Leads
                  </Link>
                </div>
              </div>
            )}
            {loading && rows.length === 0 && (
              <p className="p-6 text-center text-sm text-muted-foreground">
                Loading…
              </p>
            )}
          </div>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-sm">
            <span className="flex items-center gap-1.5 text-muted-foreground">
              {total} total
              {loading && (
                <Loader2
                  className="size-3.5 animate-spin"
                  aria-label="Loading"
                />
              )}
            </span>
            <div className="flex items-center gap-2">
              <label className="flex items-center gap-1 text-xs">
                Per page{" "}
                <Sel
                  label="Per page"
                  value={String(per)}
                  onChange={(v) => {
                    setPer(Number(v));
                    setPage(1);
                  }}
                  options={[25, 50, 100, 150].map((n) => ({
                    value: String(n),
                    label: String(n),
                  }))}
                />
              </label>
              <Button
                size="sm"
                variant="outline"
                disabled={loading || page <= 1}
                onClick={() => setPage((p) => p - 1)}
              >
                Prev
              </Button>
              <span>
                {page} / {pages}
              </span>
              <Button
                size="sm"
                variant="outline"
                disabled={loading || page >= pages}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </Button>
            </div>
          </div>
        </div>
      </div>
      <Dialog open={naming} onOpenChange={setNaming}>
        <DialogContent className="sm:max-w-sm">
          <form
            className="grid gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              commitSave();
            }}
          >
            <DialogHeader>
              <DialogTitle>Name this filter</DialogTitle>
              <DialogDescription>Saved for this list.</DialogDescription>
            </DialogHeader>
            <Input
              autoFocus
              aria-label="Filter name"
              value={fName}
              onChange={(e) => setFName(e.target.value)}
            />
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setNaming(false)}
              >
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={!fName.trim()}>
                Save
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {modal === "email" && (
        <BulkEmailModal open onClose={() => setModal("")} resolve={resolve} />
      )}
      {compose && (
        <BulkEmailModal
          open
          onClose={() => setCompose(null)}
          resolve={async () => compose}
          preset={compose}
        />
      )}
      {modal === "seq" && (
        <SequenceModal open onClose={() => setModal("")} resolve={resolve} />
      )}
      {modal === "edit" && (
        <BulkEditModal
          open
          onClose={() => setModal("")}
          target={target}
          owners={owners}
        />
      )}
      {modal === "chart" && (
        <ChartModal open onClose={() => setModal("")} query={baseQuery} />
      )}
      {modal === "add" && (
        <AddCarrierModal open onClose={() => setModal("")} scope={scope} />
      )}
      {modal === "cols" && (
        <ColumnsModal open onClose={() => setModal("")} scope={colScope} />
      )}
    </div>
  );
}
