import { useState } from "react"
import { Link, useNavigate } from "react-router-dom"
import { Image } from "lucide-react"
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  CardFooter,
} from "@/components/ui/card"
import { MarqueeTitle } from "@/components/marquee-title"
import { StreamThumbnail } from "@/components/stream/stream-thumbnail"
import { cn } from "@/lib/utils"
import {
  defaultStatus,
  formatDate,
  formatDuration,
  hasThumbnail,
  statusConfig,
  thumbnailUrl,
} from "@/lib/stream-format"
import type { StreamResponse } from "@/types/stream.types"

export function StreamCard({
  stream,
  showMeta = true,
  selectable = false,
  selected = false,
  dateField = "created_at",
  onToggle,
}: {
  stream: StreamResponse
  showMeta?: boolean
  selectable?: boolean
  selected?: boolean
  dateField?: "created_at" | "recorded_at"
  onToggle?: (id: string) => void
}) {
  const status = statusConfig[stream.status] ?? defaultStatus
  const [thumbnailError, setThumbnailError] = useState(false)
  const showThumbnail = hasThumbnail(stream.status) && !thumbnailError
  const navigate = useNavigate()
  const cardDate =
    dateField === "recorded_at"
      ? stream.metadata?.recorded_at
      : stream.created_at

  return (
    <Link to={`/streams/${stream.id}`} className="block">
    <Card className="rounded-none border-4 border-foreground/20 shadow-[4px_4px_0_0_rgba(0,0,0,0.3)] gap-4 py-0 overflow-hidden cursor-pointer transition-colors hover:border-primary">
      <div className="relative aspect-square bg-muted border-b-2 border-foreground/10 overflow-hidden">
        {selectable && onToggle && (
          <label
            className="absolute top-1.5 left-1.5 z-20 inline-flex cursor-pointer items-center bg-black/70 p-0.5"
            onClick={(e) => {
              e.preventDefault()
              e.stopPropagation()
            }}
          >
            <input
              type="checkbox"
              checked={selected}
              onChange={() => onToggle(stream.id)}
              className="size-4 accent-[#ffcc00]"
            />
          </label>
        )}
        {showThumbnail ? (
          <>
            <StreamThumbnail
              src={thumbnailUrl(stream.id)}
              alt={stream.title}
              rotation={stream.metadata?.rotation}
              loading="lazy"
              className="w-full h-full object-cover aspect-square"
              onError={() => setThumbnailError(true)}
            />
            {stream.metadata?.duration != null && stream.metadata.duration > 0 && (
              <span className="absolute bottom-1.5 right-1.5 z-10 bg-black/80 px-1.5 py-0.5 text-[8px] font-['Press_Start_2P'] text-white uppercase tracking-wider">
                {formatDuration(stream.metadata.duration)}
              </span>
            )}
            {!showMeta && stream.tags && stream.tags.length > 0 && (
              <div className="absolute bottom-1.5 left-1.5 z-10 flex gap-1">
                {stream.tags.map((tag) => (
                  <span
                    key={tag}
                    onClick={(e) => {
                      e.preventDefault()
                      e.stopPropagation()
                      navigate(`/streams?tag=${encodeURIComponent(tag)}`)
                    }}
                    className="bg-black/80 px-1.5 py-0.5 text-[8px] text-white font-bold uppercase cursor-pointer hover:bg-black/90 transition-colors"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            )}
          </>
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-2">
            <Image className="size-8 text-muted-foreground/60" />
            <span className="text-[10px] uppercase tracking-wider text-muted-foreground/60">
              No Preview
            </span>
          </div>
        )}
      </div>
      <CardHeader className="border-b-2 border-foreground/10 bg-muted/30 px-4 py-3">
        <CardTitle className="text-sm uppercase tracking-tight min-w-0">
          <MarqueeTitle text={stream.title} />
        </CardTitle>
        <CardDescription className="text-xs line-clamp-2">
          {stream.description}
        </CardDescription>
      </CardHeader>

      {showMeta && (
        <CardContent className="px-4 py-0">
          <div className="flex items-center gap-2 text-[10px] uppercase text-muted-foreground">
            <span className="font-bold">Visibility:</span>
            <span>{stream.visibility}</span>
          </div>

          {stream.tags && stream.tags.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1">
              {stream.tags.map((tag) => (
                <span
                  key={tag}
                  onClick={(e) => {
                    e.preventDefault()
                    e.stopPropagation()
                    navigate(`/streams?tag=${encodeURIComponent(tag)}`)
                  }}
                  className="bg-primary/10 text-primary px-2 py-0.5 text-[10px] font-bold uppercase cursor-pointer hover:bg-primary/20 transition-colors"
                >
                  {tag}
                </span>
              ))}
            </div>
          )}
        </CardContent>
      )}

      {showMeta && (
        <CardFooter className="flex items-center justify-between border-t-2 border-foreground/10 px-4 py-2 text-[10px] text-muted-foreground">
          <span>{cardDate ? formatDate(cardDate) : "—"}</span>
          <span
            className={cn(
              "shrink-0 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider",
              status.className,
            )}
          >
            {status.label}
          </span>
        </CardFooter>
      )}
    </Card>
    </Link>
  )
}
