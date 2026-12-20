import type { IconName, IconPackId } from "../components/Icon";

export type AppId = "chat" | "projects" | "about" | "contact" | "settings";

export interface Wallpaper {
  id: string;
  name: string;
  background: string;
}

/** Icon style shown to first-time visitors (before they pick one in Settings). */
export const DEFAULT_ICON_PACK: IconPackId = "pixel";

export interface IconPackOption {
  id: IconPackId;
  name: string;
  description: string;
}

export const ICON_PACKS: IconPackOption[] = [
  {
    id: "pixel",
    name: "Pixel Art",
    description: "Chunky 8-bit icons with crisp edges.",
  },
  {
    id: "tron",
    name: "Tron",
    description: "Glowing cyan circuit icons on dark chips.",
  },
  {
    id: "classic",
    name: "Classic",
    description: "Colorful outlined icons.",
  },
];

/** Wallpaper shown to first-time visitors (before they pick one in Settings). */
export const DEFAULT_WALLPAPER = "sunset-grid";

/** Look applied by the `tron` command in the chat terminal. */
export const TRON_WALLPAPER = "tron-grid";
export const TRON_ICON_PACK: IconPackId = "tron";

export const WALLPAPERS: Wallpaper[] = [
  {
    id: "sunset-grid",
    name: "Sunset Grid",
    background:
      '#1a0b36 url("/wallpapers/sunset-grid.svg") center / cover no-repeat',
  },
  {
    id: "tron-grid",
    name: "Tron Grid",
    background:
      '#02070c url("/wallpapers/tron-grid.svg") center / cover no-repeat',
  },
  {
    id: "teal",
    name: "Classic Teal",
    background:
      "radial-gradient(circle at 50% 35%, #0e8f8f 0%, #007a7a 45%, #005f5f 100%)",
  },
  {
    id: "paper",
    name: "Warm Paper",
    background:
      "radial-gradient(circle at 20% 20%, #fffdf8 0%, #f3eee2 55%, #e7dfcf 100%)",
  },
  {
    id: "midnight",
    name: "Midnight",
    background:
      "radial-gradient(circle at 75% 20%, #1e3a5f 0%, #0f172a 55%, #070b14 100%)",
  },
  {
    id: "paper-grid",
    name: "Paper Grid",
    background:
      '#faf9f6 url("/wallpapers/paper-grid.svg") center / cover no-repeat',
  },
  {
    id: "space",
    name: "Deep Space",
    background:
      '#0b1033 url("/wallpapers/space.svg") center / cover no-repeat',
  },
  {
    id: "clouds",
    name: "Sky Clouds",
    background:
      '#5fa8e6 url("/wallpapers/clouds.svg") center / cover no-repeat',
  },
  {
    id: "mountains",
    name: "Dusk Mountains",
    background:
      '#3a2f63 url("/wallpapers/mountains.svg") center / cover no-repeat',
  },
];

export interface AppDef {
  label: string;
  title: string;
  icon: IconName;
  w: number;
  h: number;
}

export const APP_DEFS: Record<AppId, AppDef> = {
  chat: {
    label: "Chat",
    title: "Chat — visitor@mdey",
    icon: "chat",
    w: 560,
    h: 480,
  },
  projects: {
    label: "Projects",
    title: "Projects — C:\\mdey\\work",
    icon: "projects",
    w: 600,
    h: 370,
  },
  about: {
    label: "About Me",
    title: "About Me — whoami.txt",
    icon: "about",
    w: 560,
    h: 540,
  },
  contact: {
    label: "Contact",
    title: "Contact — let's talk",
    icon: "contact",
    w: 440,
    h: 400,
  },
  settings: {
    label: "Settings",
    title: "Display Properties",
    icon: "settings",
    w: 500,
    h: 500,
  },
};

/** Order shown on the desktop and in the Start menu. */
export const DESKTOP_APPS: AppId[] = [
  "chat",
  "projects",
  "about",
  "contact",
  "settings",
];
