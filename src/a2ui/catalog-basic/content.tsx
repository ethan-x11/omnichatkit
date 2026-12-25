import { createElement, useCallback, useState } from "react";
import { Skeleton } from "../../ui/skeleton";
import { sanitizeMediaUrl } from "../security/media-url";
import { useControl, type ContentProps } from "./binding";
import { useParts } from "./class-names";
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
  const parts = useParts("Text");
  return (
    <div data-slot="oc-markdown-view" data-a2ui="Text" role={control.aria["aria-label"] ? "group" : undefined}
      {...control.aria} data-variant={variant === "caption" ? "caption" : "body"}
      data-wrap={/\S{17}/u.test(text) ? "anywhere" : /\S{8}/u.test(text) ? "word" : "short"} className={parts.root}>
      {text.split(/\r?\n/u).map((line, i) => {
        const heading = /^ {0,3}(#{1,5})[ \t]+/u.exec(line);
        if (heading) return createElement("h" + String(heading[1]?.length), { key: i }, inline(line.slice(heading[0].length)));
        return <div key={i}>{line ? inline(line) : <br />}</div>;
      })}
      <Feedback {...control} className={parts.error} />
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

export interface ImageProps extends MediaProps {
  description?: string;
  variant?: "icon" | "avatar" | "smallFeature" | "mediumFeature" | "largeFeature" | "header";
  fit?: "contain" | "cover" | "fill" | "none" | "scaleDown";
}

export function Image(props: ImageProps) {
  const url = source(props.url, props);
  return url ? <ImageFrame key={url} {...props} url={url} /> : null;
}

function ImageFrame(props: ImageProps) {
  const { url, variant = "mediumFeature", fit = "fill", description } = props;
  const control = useControl(props);
  const parts = useParts("Image");
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  // Cached responses can finish before React attaches the load and error handlers.
  const checkImage = useCallback((image: HTMLImageElement | null) => {
    if (image?.complete) setState(image.naturalWidth > 0 ? "ready" : "failed");
  }, []);
  if (state === "failed") return null;
  return (
    <><div data-slot="oc-image" data-a2ui="Image" data-variant={variant} data-state={state} className={parts.root}>
      {state === "loading" && <Skeleton />}
      <img ref={checkImage} {...control.aria} src={url} alt={control.aria["aria-label"] ?? description ?? ""} referrerPolicy="no-referrer"
        data-slot="oc-catalog-image" data-fit={fit} className={parts.image}
        onLoad={() => { setState("ready"); }} onError={() => { setState("failed"); }} />
    </div><Feedback {...control} className={parts.error} /></>
  );
}

export interface VideoProps extends MediaProps {
  posterUrl?: string;
  /** Optional host-provided captions, separate from the wire component. */
  captions?: { url: string; language: string; label: string };
}

export function Video(props: VideoProps) {
  const control = useControl(props);
  const parts = useParts("Video");
  const url = source(props.url, props);
  if (!url) return null;
  const { captions } = props;
  const track = source(captions?.url, props);
  return (
    <><video controls playsInline preload="metadata" src={url} poster={source(props.posterUrl, props)}
      data-slot="oc-video" data-a2ui="Video" className={parts.root} {...control.aria}>
      {captions && track && <track kind="captions" src={track} srcLang={captions.language} label={captions.label} />}
    </video><Feedback {...control} className={parts.error} /></>
  );
}

export interface AudioPlayerProps extends MediaProps {
  description?: string;
}

export function AudioPlayer(props: AudioPlayerProps) {
  const control = useControl(props);
  const parts = useParts("AudioPlayer");
  const url = source(props.url, props);
  return url ? <div data-slot="oc-audio" data-a2ui="AudioPlayer" className={parts.root}>
    {props.description && <span aria-hidden={control.aria["aria-hidden"]} data-slot="oc-audio-title"
      className={parts.title}>{props.description}</span>}
    <audio controls preload="metadata" src={url} data-slot="oc-audio-player" className={parts.player} {...control.aria}
      aria-label={control.aria["aria-label"] ?? props.description} />
    <Feedback {...control} className={parts.error} />
  </div> : null;
}
