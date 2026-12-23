import { X } from "lucide-react";
import { useState } from "react";
import { Dialog } from "../../ui/overlays";
import type { Attachment } from "./turn";

function size(bytes: number) {
  if (bytes < 1024) return String(bytes) + " B";
  return bytes < 1048576 ? (bytes / 1024).toFixed(1) + " KB" : (bytes / 1048576).toFixed(1) + " MB";
}

export function AttachmentCard({ file, remove, className }: { file: Attachment; remove?: () => void; className?: string | undefined }) {
  const { name, url, sizeBytes } = file;
  const [failed, setFailed] = useState(false);
  // Only embed local raster data. A restored attachment can contain a remote URL.
  const image = !failed && url && /^data:image\/(png|jpe?g|webp|gif|avif|bmp);base64,/i.test(url);
  const ext = name.includes(".") && name.split(".").pop()?.slice(0, 5).toUpperCase() || "FILE";
  const details = (image ? ext + " · " : "") + size(sizeBytes);
  const content = <>
    {image ? <img src={url} alt="Preview" onError={() => { setFailed(true); }} /> :
      <span data-slot="oc-file-icon">{ext}</span>}
    <span data-slot="oc-file-info"><strong title={name}>{name}</strong><small>{details}</small></span>
  </>;
  return <div className={className} data-slot="oc-attachment">
    {image ? <Dialog title={name} className="oc-file-dialog" asChild
      trigger={<button type="button">{content}</button>}>
      <img src={url} alt={name} />
    </Dialog> : content}
    {remove && <button type="button" aria-label={"Remove " + name} onClick={remove}><X size={16} aria-hidden /></button>}
  </div>;
}
