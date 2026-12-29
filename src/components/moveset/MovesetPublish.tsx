import { useEffect, useRef } from "react";

import { loadMovesetScript } from "@/feature/moveset/loadScript";

type MovesetPublishElement = HTMLElement & { live?: boolean };

type MovesetPublishProps = {
  heading?: string;
  line?: string;
  /** Show the post as already live (no publish animation). */
  live?: boolean;
  disabled?: boolean;
  theme?: "light" | "dark";
  holdMs?: number;
  quiet?: boolean;
  onPublish?: () => void | Promise<void>;
  onUndo?: () => void | Promise<void>;
  onError?: (error: unknown) => void;
};

/**
 * React wrapper for <moveset-publish> from Moveset UI (MIT).
 *
 * The control is a vanilla custom element registered by a plain script from
 * /moveset-ui/publish.js; it is loaded lazily on first mount. Events are
 * subscribed imperatively because custom events do not bubble through React.
 */
export function MovesetPublish({
  heading,
  line,
  live = false,
  disabled = false,
  theme,
  holdMs,
  quiet = false,
  onPublish,
  onUndo,
  onError,
}: MovesetPublishProps) {
  const ref = useRef<MovesetPublishElement | null>(null);
  const callbacks = useRef({ onPublish, onUndo, onError });
  const liveRef = useRef(live);

  useEffect(() => {
    callbacks.current = { onPublish, onUndo, onError };
    liveRef.current = live;
  }, [onPublish, onUndo, onError, live]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const resync = (value: boolean) => {
      // Let the control finish its own transition before forcing its state
      // back (its `live` setter ignores updates while an animation runs).
      window.setTimeout(() => {
        const target = ref.current;
        if (target && "live" in target) target.live = value;
      }, 520);
    };

    const handleEvent = (
      callback: (() => void | Promise<void>) | undefined,
      resyncTo: () => boolean,
    ) => {
      const result = callback?.();
      if (result && typeof result.catch === "function") {
        result.catch(() => resync(resyncTo()));
      }
    };

    const handlePublish = () =>
      handleEvent(callbacks.current.onPublish, () => liveRef.current);
    const handleUndo = () =>
      handleEvent(callbacks.current.onUndo, () => liveRef.current);

    el.addEventListener("publish", handlePublish);
    el.addEventListener("undo", handleUndo);

    let cancelled = false;
    loadMovesetScript("publish").catch((err: unknown) => {
      if (!cancelled) callbacks.current.onError?.(err);
    });

    return () => {
      cancelled = true;
      el.removeEventListener("publish", handlePublish);
      el.removeEventListener("undo", handleUndo);
    };
  }, []);

  return (
    <moveset-publish
      ref={ref}
      heading={heading}
      line={line}
      live={live}
      disabled={disabled}
      theme={theme}
      hold-ms={holdMs}
      quiet={quiet}
    />
  );
}
