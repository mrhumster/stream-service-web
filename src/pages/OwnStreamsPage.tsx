import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { StreamCard } from "@/components/stream-card";
import { StreamThumbnail } from "@/components/stream/stream-thumbnail";
import { useAuth } from "@/hooks/useAuth";
import {
  useListOwnStreamsQuery,
  useDetectFacesBatchMutation,
  useForceStreamErrorBatchMutation,
  useReprocessStreamMutation,
  useReprocessStreamBatchMutation,
} from "@/services/streams";
import { toast } from "sonner";
import {
  formatDate,
  formatDuration,
  hasThumbnail,
  statusConfig,
  defaultStatus,
  thumbnailUrl,
} from "@/lib/stream-format";
import { cn, getErrorMessage } from "@/lib/utils";
import { Plus, Loader2, LayoutGrid, List, ChevronUp, ChevronDown, Image, Filter, User, Siren, RefreshCw, CopyX } from "lucide-react";
import { Reload } from "pixelarticons/react";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuItem,
} from "@/components/ui/8bit/dropdown-menu";
import type {
  StreamResponse,
  StreamStatus,
  StreamStatusFilter,
  FacesFilterValue,
  StreamSortBy,
  StreamSortOrder,
} from "@/types/stream.types";
import { ShareButton } from "@/components/stream/share-button";
import { ExportDownloadButton } from "@/components/stream/export-download-button";
import { DuplicatesDialog } from "@/components/stream/duplicates-dialog";
import { useAppDispatch, useAppSelector } from "@/hooks";
import {
  selectOwnStreamsFilters,
  setStatusFilter,
  setFacesFilter,
  setSortField,
  setSortDir,
  setViewMode,
} from "@/feature/ownStreams/ownStreamsFiltersSlice";

const PAGE_SIZE = 50;

// Must match the cap the stream-service batch endpoints enforce.
const BATCH_CHUNK = 100;

const STATUS_OPTIONS: StreamStatus[] = ["draft", "processing", "ready", "published", "error"];

// The batch endpoint reports why a stream refused. The raw reasons are written
// for the API, so they are translated before they reach a toast.
const REPROCESS_REASON_TEXT: Record<string, string> = {
  forbidden: "forbidden",
  "not found": "not found",
  "not failed": "already processing",
  "source removed": "source removed, re-upload required",
  "internal error": "internal error",
};

const reprocessReasonText = (reason: string) =>
  REPROCESS_REASON_TEXT[reason] ?? reason;

function ThumbCell({ stream }: { stream: StreamResponse }) {
  const [broken, setBroken] = useState(false);
  if (!hasThumbnail(stream.status) || broken) {
    return (
      <div className="w-10 h-10 bg-muted border-2 border-foreground/10 flex items-center justify-center">
        <Image className="size-4 text-muted-foreground/60" />
      </div>
    );
  }
  return (
    <StreamThumbnail
      src={thumbnailUrl(stream.id)}
      alt=""
      rotation={stream.metadata?.rotation}
      className="w-10 h-10 object-cover border-2 border-foreground/10"
      loading="lazy"
      onError={() => setBroken(true)}
    />
  );
}

function SortIcon({
  field,
  activeField,
  direction,
}: {
  field: StreamSortBy;
  activeField: StreamSortBy;
  direction: StreamSortOrder;
}) {
  if (activeField !== field) return null;
  return direction === "asc" ? (
    <ChevronUp className="size-3 inline ml-0.5" />
  ) : (
    <ChevronDown className="size-3 inline ml-0.5" />
  );
}

function PixelFilterButton({
  label,
  className,
}: {
  label: string;
  className?: string;
}) {
  return (
    <button
      type="button"
      className={cn(
        "inline-flex items-center gap-1.5 h-9 px-3 border-4 uppercase text-xs font-bold transition-colors",
        className,
      )}
    >
      <Filter className="size-3.5" />
      {label}
    </button>
  );
}

export const OwnStreamsPage = () => {
  const { isAuth } = useAuth();
  const navigate = useNavigate();
  const dispatch = useAppDispatch();
  const sentinelRef = useRef<HTMLDivElement>(null);
  const [offset, setOffset] = useState(0);

  const filters = useAppSelector(selectOwnStreamsFilters);
  const { viewMode, statusFilter, facesFilter, sortField, sortDir } = filters;
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const [detectFacesBatch, { isLoading: isBatchLoading }] =
    useDetectFacesBatchMutation();
  const [forceErrorBatch, { isLoading: isForceBatchLoading }] =
    useForceStreamErrorBatchMutation();
  const [reprocessBatch, { isLoading: isReprocessBatchLoading }] =
    useReprocessStreamBatchMutation();
  const [reprocessStream] = useReprocessStreamMutation();
  const [confirmForceError, setConfirmForceError] = useState(false);
  const [duplicatesOpen, setDuplicatesOpen] = useState(false);
  // A mutation hook has a single isLoading for the whole page, so the row that
  // was clicked is tracked by id instead.
  const [reprocessingId, setReprocessingId] = useState<string | null>(null);

  const { data, isLoading, isFetching, error } = useListOwnStreamsQuery({
    limit: PAGE_SIZE,
    offset,
    status: statusFilter === "all" ? undefined : statusFilter,
    faces_detected:
      facesFilter === "all"
        ? undefined
        : facesFilter === "detected",
    sort: sortField,
    order: sortDir,
  });

  const streams = data?.items ?? [];

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    setSelectedIds((prev) => {
      const allSelected =
        streams.length > 0 && streams.every((s) => prev.has(s.id));
      if (allSelected) return new Set();
      return new Set(streams.map((s) => s.id));
    });
  };

  const selectedStreams = streams.filter((s) => selectedIds.has(s.id));
  const eligibleIds = selectedStreams
    .filter((s) => !s.faces_detected)
    .map((s) => s.id);

  // Selection spans infinite-scroll pages, so a batch can be longer than the
  // server-side cap of 100. Only streams still processing can be forced.
  const stuckIds = selectedStreams
    .filter((s) => s.status === "processing")
    .map((s) => s.id);

  // The other end of the round trip: a stream that failed can be sent back to
  // the workers straight from the list.
  const errorIds = selectedStreams
    .filter((s) => s.status === "error")
    .map((s) => s.id);

  const clearSelection = () => setSelectedIds(new Set());

  const handleDetectFacesBatch = async () => {
    if (eligibleIds.length === 0) return;
    try {
      const res = await detectFacesBatch({ ids: eligibleIds }).unwrap();
      const processed = res.processed.length;
      toast.success(
        `Face detection started for ${processed} stream${processed === 1 ? "" : "s"}`,
      );
      clearSelection();
    } catch {
      toast.error("Failed to start face detection");
    }
  };

  const handleForceErrorBatch = async () => {
    if (stuckIds.length === 0) return;
    setConfirmForceError(false);
    try {
      let processed = 0;
      const failures = new Set<string>();
      for (let i = 0; i < stuckIds.length; i += BATCH_CHUNK) {
        const chunk = stuckIds.slice(i, i + BATCH_CHUNK);
        const res = await forceErrorBatch({ ids: chunk }).unwrap();
        processed += res.processed.length;
        res.failed.forEach((f) => failures.add(f.reason));
      }
      if (failures.size > 0) {
        toast.error(
          `Marked ${processed} stream${processed === 1 ? "" : "s"} as failed. Skipped: ${[...failures].join(", ")}`,
        );
      } else {
        toast.success(
          `Marked ${processed} stream${processed === 1 ? "" : "s"} as failed`,
        );
      }
      clearSelection();
    } catch {
      toast.error("Failed to mark streams as failed");
    }
  };

  const handleReprocess = async (id: string) => {
    setReprocessingId(id);
    try {
      await reprocessStream({ id }).unwrap();
      toast.success("Processing restarted");
    } catch (err) {
      // The service explains a refusal, e.g. the source file was removed and
      // the stream has to be uploaded again.
      toast.error(getErrorMessage(err));
    } finally {
      setReprocessingId(null);
    }
  };

  const handleReprocessBatch = async () => {
    if (errorIds.length === 0) return;
    try {
      let processed = 0;
      const failures = new Set<string>();
      for (let i = 0; i < errorIds.length; i += BATCH_CHUNK) {
        const chunk = errorIds.slice(i, i + BATCH_CHUNK);
        const res = await reprocessBatch({ ids: chunk }).unwrap();
        processed += res.processed.length;
        res.failed.forEach((f) => failures.add(reprocessReasonText(f.reason)));
      }
      if (failures.size > 0) {
        toast.error(
          `Restarted ${processed} stream${processed === 1 ? "" : "s"}. Skipped: ${[...failures].join(", ")}`,
        );
      } else {
        toast.success(
          `Restarted processing for ${processed} stream${processed === 1 ? "" : "s"}`,
        );
      }
      clearSelection();
    } catch {
      toast.error("Failed to restart processing");
    }
  };

  const itemCount = streams.length;
  const hasMore = data ? itemCount < data.total : false;

  const loadMore = useCallback(() => {
    if (!isFetching && hasMore && data) {
      setOffset(itemCount);
    }
  }, [isFetching, hasMore, data, itemCount]);

  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) loadMore();
      },
      { threshold: 0.1 },
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [loadMore]);

  const handleSort = (field: StreamSortBy) => {
    if (sortField === field) {
      dispatch(setSortDir(sortDir === "asc" ? "desc" : "asc"));
    } else {
      dispatch(setSortField(field));
      dispatch(setSortDir("asc"));
    }
    setOffset(0);
  };

  const applyStatusFilter = (status: StreamStatusFilter) => {
    dispatch(setStatusFilter(status));
    setOffset(0);
  };

  const applyFacesFilter = (faces: FacesFilterValue) => {
    dispatch(setFacesFilter(faces));
    setOffset(0);
  };

  const clearAllFilters = () => {
    dispatch(setStatusFilter("all"));
    dispatch(setFacesFilter("all"));
    dispatch(setSortField("created_at"));
    dispatch(setSortDir("desc"));
    setOffset(0);
  };

  const isFiltering = statusFilter !== "all" || facesFilter !== "all";

  return (
    <div>
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <h2 className="text-2xl font-bold uppercase tracking-tighter select-none cursor-default whitespace-nowrap">
          My Streams
        </h2>
        <div className="flex items-center gap-2">
          {/* Status filter */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <div>
                <PixelFilterButton
                  className={cn(
                    statusFilter === "all"
                      ? "bg-muted text-muted-foreground hover:bg-muted/80"
                      : "bg-primary text-primary-foreground",
                  )}
                  label={
                    statusFilter === "all"
                      ? "All statuses"
                      : (statusConfig[statusFilter]?.label ?? statusFilter)
                  }
                />
              </div>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" font="retro">
              <DropdownMenuLabel>Status</DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => applyStatusFilter("all")}>
                All statuses
              </DropdownMenuItem>
              {STATUS_OPTIONS.map((status) => (
                <DropdownMenuItem
                  key={status}
                  onClick={() => applyStatusFilter(status)}
                >
                  {statusConfig[status]?.label ?? status}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>

          {/* Faces filter */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <div>
                <PixelFilterButton
                  className={cn(
                    facesFilter === "all"
                      ? "bg-muted text-muted-foreground hover:bg-muted/80"
                      : "bg-primary text-primary-foreground",
                  )}
                  label={
                    facesFilter === "all"
                      ? "All faces"
                      : facesFilter === "detected"
                        ? "Faces detected"
                        : "No faces"
                  }
                />
              </div>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" font="retro">
              <DropdownMenuLabel>Faces detection</DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => applyFacesFilter("all")}>
                All streams
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => applyFacesFilter("detected")}>
                Faces detected
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => applyFacesFilter("not_detected")}>
                No faces
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          {/* View toggle */}
          <div className="flex border-4 border-foreground/20">
            <button
              type="button"
              onClick={() => dispatch(setViewMode("table"))}
              className={cn(
                "p-1.5 transition-colors",
                viewMode === "table"
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted text-muted-foreground hover:bg-muted/80",
              )}
              title="Table view"
            >
              <List className="size-4" />
            </button>
            <button
              type="button"
              onClick={() => dispatch(setViewMode("grid"))}
              className={cn(
                "p-1.5 transition-colors",
                viewMode === "grid"
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted text-muted-foreground hover:bg-muted/80",
              )}
              title="Grid view"
            >
              <LayoutGrid className="size-4" />
            </button>
          </div>

          {isAuth && (
            <button
              type="button"
              onClick={() => setDuplicatesOpen(true)}
              className="inline-flex items-center gap-2 bg-card text-card-foreground hover:bg-accent border-4 border-black shadow-[4px_4px_0_0_rgba(0,0,0,1)] active:shadow-none active:translate-x-1 active:translate-y-1 rounded-none uppercase text-xs h-9 px-4 font-bold"
            >
              <CopyX className="size-4" />
              Find duplicates
            </button>
          )}

          {isAuth && (
            <Link
              to="/streams/create"
              className="inline-flex items-center gap-2 bg-primary text-primary-foreground hover:bg-primary/90 border-4 border-black shadow-[4px_4px_0_0_rgba(0,0,0,1)] active:shadow-none active:translate-x-1 active:translate-y-1 rounded-none uppercase text-xs h-9 px-4 font-bold"
            >
              <Plus className="size-4" />
              New Stream
            </Link>
          )}
        </div>
      </div>

      {/* Batch toolbar */}
      {selectedIds.size > 0 && data && streams.length > 0 && (
        <div className="mb-6 flex flex-wrap items-center gap-3 border-4 border-foreground/20 bg-card p-3 shadow-[4px_4px_0_0_rgba(0,0,0,0.3)]">
          <span className="text-xs uppercase font-bold text-muted-foreground">
            {selectedIds.size} selected
            {eligibleIds.length !== selectedIds.size && (
              <>
                {" "}
                · {eligibleIds.length} ready for detection
              </>
            )}
            {stuckIds.length > 0 && (
              <>
                {" "}
                · {stuckIds.length} stuck processing
              </>
            )}
            {errorIds.length > 0 && (
              <>
                {" "}
                · {errorIds.length} failed
              </>
            )}
          </span>
          <button
            type="button"
            disabled={eligibleIds.length === 0 || isBatchLoading}
            onClick={handleDetectFacesBatch}
            className={cn(
              "inline-flex items-center gap-2 bg-primary text-primary-foreground hover:bg-primary/90 border-4 border-black shadow-[4px_4px_0_0_rgba(0,0,0,1)] active:shadow-none active:translate-x-1 active:translate-y-1 rounded-none uppercase text-xs h-9 px-4 font-bold disabled:opacity-50 disabled:pointer-events-none",
            )}
          >
            {isBatchLoading ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <User className="size-4" />
            )}
            Detect Faces
            {eligibleIds.length > 0 && ` (${eligibleIds.length})`}
          </button>
          <button
            type="button"
            disabled={stuckIds.length === 0 || isForceBatchLoading}
            onClick={() => setConfirmForceError(true)}
            className={cn(
              "inline-flex items-center gap-2 bg-destructive text-destructive-foreground hover:bg-destructive/90 border-4 border-black shadow-[4px_4px_0_0_rgba(0,0,0,1)] active:shadow-none active:translate-x-1 active:translate-y-1 rounded-none uppercase text-xs h-9 px-4 font-bold disabled:opacity-50 disabled:pointer-events-none",
            )}
          >
            {isForceBatchLoading ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Siren className="size-4" />
            )}
            Mark As Failed
            {stuckIds.length > 0 && ` (${stuckIds.length})`}
          </button>
          <button
            type="button"
            disabled={errorIds.length === 0 || isReprocessBatchLoading}
            onClick={handleReprocessBatch}
            className={cn(
              "inline-flex items-center gap-2 bg-accent text-accent-foreground hover:bg-accent/90 border-4 border-black shadow-[4px_4px_0_0_rgba(0,0,0,1)] active:shadow-none active:translate-x-1 active:translate-y-1 rounded-none uppercase text-xs h-9 px-4 font-bold disabled:opacity-50 disabled:pointer-events-none",
            )}
          >
            {isReprocessBatchLoading ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <RefreshCw className="size-4" />
            )}
            Reprocess
            {errorIds.length > 0 && ` (${errorIds.length})`}
          </button>
          <button
            type="button"
            onClick={clearSelection}
            className="inline-flex items-center gap-2 bg-card text-card-foreground hover:bg-accent border-4 border-black shadow-[4px_4px_0_0_rgba(0,0,0,1)] active:shadow-none active:translate-x-1 active:translate-y-1 rounded-none uppercase text-xs h-9 px-4 font-bold"
          >
            Clear
          </button>
        </div>
      )}

      <Dialog open={confirmForceError} onOpenChange={setConfirmForceError}>
        <DialogContent className="border-4 border-destructive shadow-[8px_8px_0_0_rgba(0,0,0,1)] rounded-none max-w-sm">
          <DialogHeader>
            <DialogTitle className="text-sm uppercase tracking-wider">
              Mark {stuckIds.length} stream{stuckIds.length === 1 ? "" : "s"} as
              failed?
            </DialogTitle>
            <DialogDescription className="text-xs uppercase tracking-wider">
              This stops the running tasks and marks the selected streams as
              failed, so you can reprocess them.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <button
              type="button"
              className="inline-flex items-center gap-2 bg-card text-card-foreground hover:bg-accent border-4 border-black shadow-[4px_4px_0_0_rgba(0,0,0,1)] active:shadow-none active:translate-x-1 active:translate-y-1 rounded-none uppercase text-xs h-9 px-4 font-bold"
              onClick={() => setConfirmForceError(false)}
            >
              Cancel
            </button>
            <button
              type="button"
              className="inline-flex items-center gap-2 bg-destructive text-destructive-foreground hover:bg-destructive/90 border-4 border-black shadow-[4px_4px_0_0_rgba(0,0,0,1)] active:shadow-none active:translate-x-1 active:translate-y-1 rounded-none uppercase text-xs h-9 px-4 font-bold"
              disabled={isForceBatchLoading}
              onClick={handleForceErrorBatch}
            >
              Mark As Failed
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Loading */}
      {isLoading && (
        <div className="flex justify-center py-12">
          <Loader2 className="size-8 animate-spin text-muted-foreground" />
        </div>
      )}

      {/* Error */}
      {error && (
        <p className="text-center text-destructive text-sm uppercase font-bold py-12">
          Failed to load streams
        </p>
      )}

      {/* Empty */}
      {data && streams.length === 0 && (
        <div className="flex flex-col items-center gap-4 py-12">
          <p className="text-center text-muted-foreground text-sm uppercase font-bold">
            {isFiltering
              ? "No streams match the selected filters"
              : "No streams yet"}
          </p>
          {isFiltering && (
            <button
              type="button"
              onClick={clearAllFilters}
              className="inline-flex items-center gap-2 bg-card text-card-foreground hover:bg-accent border-4 border-black shadow-[4px_4px_0_0_rgba(0,0,0,1)] active:shadow-none active:translate-x-1 active:translate-y-1 rounded-none uppercase text-xs h-9 px-4 font-bold"
            >
              Reset filters
            </button>
          )}
        </div>
      )}

      {/* Grid view */}
      {data && streams.length > 0 && viewMode === "grid" && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {streams.map((stream) => (
            <StreamCard
              key={stream.id}
              stream={stream}
              selectable
              selected={selectedIds.has(stream.id)}
              dateField="recorded_at"
              onToggle={toggleSelect}
            />
          ))}
        </div>
      )}

      {/* Table view */}
      {data && streams.length > 0 && viewMode === "table" && (
        <Table>
          <TableHeader className="uppercase">
            <TableRow>
              <TableHead className="w-10">
                <label className="inline-flex cursor-pointer items-center">
                  <input
                    type="checkbox"
                    checked={
                      streams.length > 0 &&
                      streams.every((s) => selectedIds.has(s.id))
                    }
                    onChange={toggleSelectAll}
                    className="size-4 accent-[#ffcc00]"
                  />
                </label>
              </TableHead>
              <TableHead className="w-12 hidden sm:table-cell" />
              <TableHead>
                <button
                  type="button"
                  onClick={() => handleSort("title")}
                  className="inline-flex items-center uppercase hover:text-foreground transition-colors"
                >
                  Title <SortIcon field="title" activeField={sortField} direction={sortDir} />
                </button>
              </TableHead>
              <TableHead className="w-28 hidden sm:table-cell">
                <button
                  type="button"
                  onClick={() => handleSort("status")}
                  className="inline-flex items-center uppercase hover:text-foreground transition-colors"
                >
                  Status <SortIcon field="status" activeField={sortField} direction={sortDir} />
                </button>
              </TableHead>
              <TableHead className="w-24 hidden sm:table-cell">Visibility</TableHead>
              <TableHead className="w-20 hidden sm:table-cell">Duration</TableHead>
              <TableHead className="w-36 hidden sm:table-cell">
                <button
                  type="button"
                  onClick={() => handleSort("recorded_at")}
                  className="inline-flex items-center uppercase whitespace-nowrap hover:text-foreground transition-colors"
                >
                  Recorded date <SortIcon field="recorded_at" activeField={sortField} direction={sortDir} />
                </button>
              </TableHead>
              <TableHead className="w-32">
                <button
                  type="button"
                  onClick={() => handleSort("created_at")}
                  className="inline-flex items-center uppercase hover:text-foreground transition-colors"
                >
                  Created <SortIcon field="created_at" activeField={sortField} direction={sortDir} />
                </button>
              </TableHead>
              <TableHead className="w-16 hidden md:table-cell">Link</TableHead>
              {/* The actions column has no label, but it still needs a head: a
                  body cell with no column to land in becomes an anonymous one,
                  which takes its width from content and leaves the header one
                  cell short of the row. */}
              <TableHead className="w-14 hidden sm:table-cell" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {streams.map((stream) => {
              const status = statusConfig[stream.status] ?? defaultStatus;
              return (
                <TableRow
                  key={stream.id}
                  className="cursor-pointer"
                  onClick={() => navigate(`/streams/${stream.id}`)}
                >
                  {/* Select */}
                  <TableCell
                    className="p-1.5"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <label className="inline-flex cursor-pointer items-center">
                      <input
                        type="checkbox"
                        checked={selectedIds.has(stream.id)}
                        onChange={() => toggleSelect(stream.id)}
                        className="size-4 accent-[#ffcc00]"
                      />
                    </label>
                  </TableCell>

                  {/* Thumbnail */}
                  <TableCell className="p-1.5 hidden sm:table-cell">
                    <ThumbCell stream={stream} />
                  </TableCell>

                  {/* Title */}
                  <TableCell className="py-2">
                    <span className="text-xs font-bold uppercase tracking-tight truncate block max-w-[120px] sm:max-w-[200px]">
                      {stream.title}
                    </span>
                  </TableCell>

                  {/* Status */}
                  <TableCell className="hidden sm:table-cell">
                    <span
                      className={cn(
                        "inline-block px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider",
                        status.className,
                      )}
                    >
                      {status.label}
                    </span>
                  </TableCell>

                  {/* Visibility */}
                  <TableCell className="hidden sm:table-cell">
                    <span className="text-[10px] uppercase text-muted-foreground">
                      {stream.visibility}
                    </span>
                  </TableCell>

                  {/* Duration */}
                  <TableCell className="hidden sm:table-cell">
                    <span className="text-[10px] uppercase text-muted-foreground tabular-nums">
                      {stream.metadata?.duration
                        ? formatDuration(stream.metadata.duration)
                        : "—"}
                    </span>
                  </TableCell>

                  {/* Recorded date */}
                  <TableCell className="hidden sm:table-cell">
                    <span className="text-[10px] uppercase text-muted-foreground tabular-nums">
                      {stream.metadata?.recorded_at
                        ? formatDate(stream.metadata.recorded_at)
                        : "—"}
                    </span>
                  </TableCell>

                  {/* Created */}
                  <TableCell>
                    <span className="text-[10px] uppercase text-muted-foreground">
                      {formatDate(stream.created_at)}
                    </span>
                  </TableCell>

                  {/* Link (share for unlisted) */}
                  <TableCell className="hidden md:table-cell">
                    {stream.visibility === "unlisted" && (
                      <ShareButton
                        iconOnly
                        className="scale-90"
                        url={`${window.location.origin}/streams/${stream.id}`}
                      />
                    )}
                  </TableCell>

                  {/* Row actions. A failed stream goes back to the workers,
                      a transcoded one gets an MP4 export; the two are mutually
                      exclusive, so they share one cell. */}
                  <TableCell
                    className="hidden sm:table-cell p-1.5"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {stream.status === "error" ? (
                      <button
                        type="button"
                        onClick={() => void handleReprocess(stream.id)}
                        disabled={reprocessingId === stream.id}
                        aria-label="Reprocess"
                        title="Send this stream back to the workers"
                        className="inline-flex items-center justify-center w-9 shrink-0 scale-90 cursor-pointer bg-accent text-accent-foreground hover:bg-accent/90 border-4 border-black shadow-[4px_4px_0_0_rgba(0,0,0,1)] active:shadow-none active:translate-x-1 active:translate-y-1 rounded-none uppercase text-xs h-9 font-bold disabled:opacity-50 disabled:pointer-events-none"
                      >
                        {reprocessingId === stream.id ? (
                          <Loader2 className="size-5 animate-spin" />
                        ) : (
                          <Reload className="size-5" />
                        )}
                      </button>
                    ) : (
                      (stream.status === "ready" ||
                        stream.status === "published") && (
                        <ExportDownloadButton
                          streamId={stream.id}
                          iconOnly
                          className="scale-90"
                        />
                      )
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}

      {/* Sentinel for IntersectionObserver */}
      <div ref={sentinelRef} className="h-1" />

      {isFetching && !isLoading && data && streams.length > 0 && (
        <div className="flex justify-center py-6">
          <Loader2 className="size-6 animate-spin text-muted-foreground" />
        </div>
      )}

      <DuplicatesDialog open={duplicatesOpen} onOpenChange={setDuplicatesOpen} />
    </div>
  );
};
