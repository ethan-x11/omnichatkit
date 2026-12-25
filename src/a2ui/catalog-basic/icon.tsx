import {
  ArrowLeft, ArrowRight, Bell, BellOff, CalendarCheck, CalendarDays, Camera, Check, CircleAlert,
  CircleQuestionMark, CircleUserRound, CreditCard, Download, Ellipsis, EllipsisVertical, Eye, EyeOff,
  FastForward, Folder, Heart, HeartOff, House, Image, Info, Lock, LockOpen, Mail, MapPin, Menu,
  Paperclip, Pause, Pencil, Phone, Play, Plus, Printer, RefreshCw, Rewind, Search, Send, Settings,
  Share2, ShoppingCart, SkipBack, SkipForward, Square, Star, StarHalf, StarOff, Trash2, TriangleAlert,
  Upload, User, Volume, Volume1, Volume2, VolumeX, X,
} from "lucide-react";
import { useControl, type ContentProps } from "./binding";
import { useParts } from "./class-names";
import { Feedback } from "./feedback";

const icons = {
  accountCircle: CircleUserRound, add: Plus, arrowBack: ArrowLeft, arrowForward: ArrowRight,
  attachFile: Paperclip, calendarToday: CalendarDays, call: Phone, camera: Camera, check: Check,
  close: X, delete: Trash2, download: Download, edit: Pencil, event: CalendarCheck, error: CircleAlert,
  fastForward: FastForward, favorite: Heart, favoriteOff: HeartOff, folder: Folder, help: CircleQuestionMark,
  home: House, info: Info, locationOn: MapPin, lock: Lock, lockOpen: LockOpen, mail: Mail, menu: Menu,
  moreVert: EllipsisVertical, moreHoriz: Ellipsis, notificationsOff: BellOff, notifications: Bell,
  pause: Pause, payment: CreditCard, person: User, phone: Phone, photo: Image, play: Play,
  print: Printer, refresh: RefreshCw, rewind: Rewind, search: Search, send: Send, settings: Settings,
  share: Share2, shoppingCart: ShoppingCart, skipNext: SkipForward, skipPrevious: SkipBack,
  star: Star, starHalf: StarHalf, starOff: StarOff, stop: Square, upload: Upload, visibility: Eye,
  visibilityOff: EyeOff, volumeDown: Volume1, volumeMute: Volume, volumeOff: VolumeX, volumeUp: Volume2,
  warning: TriangleAlert,
};

export type IconName = keyof typeof icons;
export interface IconProps extends ContentProps {
  name: IconName | { svgPath: string };
}

export function Icon(props: IconProps) {
  const { name } = props;
  const control = useControl(props);
  const parts = useParts("Icon");
  const { inert: hidden, ...attributes } = control.aria;
  const labeled = attributes["aria-label"] || control.error;
  const aria = { ...attributes, ...(labeled && { role: "img" }), "aria-hidden": labeled ? hidden ?? false : true,
    "data-slot": "oc-icon", "data-a2ui": "Icon", className: parts.root };
  const feedback = <Feedback {...control} className={parts.error} />;
  if (typeof name !== "string") {
    const path = name.svgPath;
    if (typeof path !== "string" || !/^[Mm][MmZzLlHhVvCcSsQqTtAaEe0-9.,+\s-]+$/u.test(path)) return null;
    return <><svg {...aria} viewBox="0 0 24 24" width="24" height="24" fill="currentColor"><path d={path} /></svg>{feedback}</>;
  }
  if (!Object.hasOwn(icons, name)) return null;
  const Glyph = icons[name];
  return <><Glyph {...aria} />{feedback}</>;
}
