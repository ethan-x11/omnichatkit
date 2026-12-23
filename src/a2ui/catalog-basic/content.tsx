import { createElement, useCallback, useState } from "react";
import { Skeleton } from "../../ui/skeleton";
import { sanitizeMediaUrl } from "../security/media-url";
import { useControl, type ContentProps } from "./binding";
import { Feedback } from "./feedback";

export interface TextProps extends ContentProps {
  text: string;
  variant?: "body" | "caption";
}

// Basic Text accepts simple formatting only. Never create links, images, or raw HTML from text.
function inline(text: string) {
  return text.split(/(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|~~[^~]+~~)/u).map((part, i) => {
    if (i % 2 === 0) return part;
    if (part.startsWith("**")) return <strong key={i}>{part.slice(2, -2)}</strong>;
    if (part.startsWith("~~")) return <del key={i}>{part.slice(2, -2)}</del>;
    if (part.startsWith("`")) return <code key={i}>{part.slice(1, -1)}</code>;
    return <em key={i}>{part.slice(1, -1)}</em>;
  });
}

export function Text(props: TextProps) {
  const { text, variant } = props;
  const control = useControl(props);
  const caption = variant === "caption";
  return (
    <div data-slot="oc-markdown-view" role={control.aria["aria-label"] ? "group" : undefined}
      {...control.aria} data-variant={caption ? "caption" : "body"}
      style={{ fontSize: caption ? "0.8125rem" : "1rem", whiteSpace: "pre-wrap" }}>
      {text.split(/\r?\n/u).map((line, i) => {
        const heading = /^ {0,3}(#{1,5})[ \t]+/u.exec(line);
        if (heading) return createElement("h" + String(heading[1]?.length), { key: i }, inline(line.slice(heading[0].length)));
        return <div key={i}>{line ? inline(line) : <br />}</div>;
      })}
      <Feedback {...control} />
    </div>
  );
}

interface MediaProps extends ContentProps {
  url: string;
  /** The host can further restrict allowed media locations. */
  urlPolicy?: (url: string) => boolean;
  allowSvg?: boolean;
}

function source(url: string | undefined, props: MediaProps) {
  const safe = sanitizeMediaUrl(url, props);
  return safe && (!props.urlPolicy || props.urlPolicy(safe)) ? safe : undefined;
}

const sizes = {
  icon: ["1.5rem", "1"], avatar: ["3rem", "1"], smallFeature: ["8rem", "4 / 3"],
  mediumFeature: ["16rem", "4 / 3"], largeFeature: ["100%", "16 / 9"], header: ["100%", "3 / 1"],
} as const;

export interface ImageProps extends MediaProps {
  description?: string;
  variant?: keyof typeof sizes;
  fit?: "contain" | "cover" | "fill" | "none" | "scaleDown";
}

export function Image(props: ImageProps) {
  const url = source(props.url, props);
  return url ? <ImageFrame key={url} {...props} url={url} /> : null;
}

function ImageFrame(props: ImageProps) {
  const { url, variant = "mediumFeature", fit = "fill", description } = props;
  const control = useControl(props);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  // Cached responses can finish before React attaches the load and error handlers.
  const checkImage = useCallback((image: HTMLImageElement | null) => {
    if (image?.complete) setState(image.naturalWidth > 0 ? "ready" : "failed");
  }, []);
  if (state === "failed") return null;
  const [width, aspectRatio] = sizes[variant];
  return (
    <><div style={{ position: "relative", width, aspectRatio, maxWidth: "100%", overflow: "hidden",
      borderRadius: variant === "avatar" ? "50%" : undefined }}>
      {state === "loading" && <Skeleton style={{ position: "absolute", inset: 0, height: "100%" }} />}
      <img ref={checkImage} {...control.aria} src={url} alt={control.aria["aria-label"] ?? description ?? ""} referrerPolicy="no-referrer" data-slot="oc-catalog-image"
        onLoad={() => { setState("ready"); }} onError={() => { setState("failed"); }}
        style={{ display: "block", width: "100%", height: "100%", objectFit: fit === "scaleDown" ? "scale-down" : fit,
          opacity: state === "ready" ? 1 : 0 }} />
    </div><Feedback {...control} /></>
  );
}

export interface VideoProps extends MediaProps {
  posterUrl?: string;
  /** Optional host-provided captions, separate from the wire component. */
  captions?: { url: string; language: string; label: string };
}

export function Video(props: VideoProps) {
  const control = useControl(props);
  const url = source(props.url, props);
  if (!url) return null;
  const { captions } = props;
  const track = source(captions?.url, props);
  return (
    <><video controls playsInline preload="metadata" src={url} poster={source(props.posterUrl, props)}
      style={{ width: "100%" }} {...control.aria}>
      {captions && track && <track kind="captions" src={track} srcLang={captions.language} label={captions.label} />}
    </video><Feedback {...control} /></>
  );
}

export interface AudioPlayerProps extends MediaProps {
  description?: string;
}

export function AudioPlayer(props: AudioPlayerProps) {
  const control = useControl(props);
  const url = source(props.url, props);
  return url ? <>
    <audio controls preload="metadata" src={url} style={{ width: "100%" }} {...control.aria}
      aria-label={control.aria["aria-label"] ?? props.description} />
    <Feedback {...control} />
  </> : null;
}
