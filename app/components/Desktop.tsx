"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AppIcon,
  IconPackProvider,
  StartGlyph,
  type IconPackId,
} from "./Icon";
import { useOnlinePresence } from "./OnlinePresence";
import Terminal from "./Terminal";
import Window from "./Window";
import { AboutApp, ContactApp, ProjectsApp, SettingsApp } from "./apps";
import { profile } from "../lib/content";
import {
  PEOPLE_FROM_DESKTOP_KEY,
  PEOPLE_PATH,
} from "../lib/peopleRoute";
import {
  APP_DEFS,
  DEFAULT_ICON_PACK,
  DEFAULT_WALLPAPER,
  DESKTOP_APPS,
  ICON_PACKS,
  WALLPAPERS,
  type AppId,
} from "../lib/desktop";

interface WindowState {
  id: AppId;
  x: number;
  y: number;
  w: number;
  h: number;
  minimized: boolean;
  z: number;
}

const TASKBAR_HEIGHT = 44;
const WALLPAPER_KEY = "mdey:wallpaper";
const ICON_PACK_KEY = "mdey:icon-pack";

const INITIAL_WINDOWS: WindowState[] = [
  { id: "chat", x: 340, y: 96, w: APP_DEFS.chat.w, h: APP_DEFS.chat.h, minimized: false, z: 10 },
];

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), Math.max(min, max));
}

export default function Desktop() {
  const { online, totalVisitors } = useOnlinePresence();
  const [windows, setWindows] = useState<WindowState[]>(INITIAL_WINDOWS);
  const [activeId, setActiveId] = useState<AppId | null>("chat");
  const [startOpen, setStartOpen] = useState(false);
  const [poweredOff, setPoweredOff] = useState(false);
  const router = useRouter();
  const [wallpaper, setWallpaper] = useState(DEFAULT_WALLPAPER);
  const [iconPack, setIconPack] = useState<IconPackId>(DEFAULT_ICON_PACK);
  const [now, setNow] = useState<Date | null>(null);

  const zRef = useRef(20);
  const cascadeRef = useRef(0);
  const userMovedRef = useRef(false);

  // Centre the chat window on first load (desktop sizes only).
  useEffect(() => {
    if (window.matchMedia("(max-width: 639px)").matches) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    setWindows((prev) =>
      prev.map((w) =>
        w.id === "chat" && !userMovedRef.current
          ? {
              ...w,
              x: Math.max(104, Math.round((vw - w.w) / 2)),
              y: Math.max(20, Math.round((vh - TASKBAR_HEIGHT - w.h) / 2)),
            }
          : w,
      ),
    );
  }, []);

  // Remember the chosen wallpaper and icon style.
  useEffect(() => {
    const savedWallpaper = window.localStorage.getItem(WALLPAPER_KEY);
    if (
      savedWallpaper &&
      WALLPAPERS.some((item) => item.id === savedWallpaper)
    ) {
      // Reading browser storage after mount keeps server/client markup in sync.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setWallpaper(savedWallpaper);
    }
    const savedIconPack = window.localStorage.getItem(ICON_PACK_KEY);
    if (
      savedIconPack &&
      ICON_PACKS.some((item) => item.id === savedIconPack)
    ) {
      setIconPack(savedIconPack as IconPackId);
    }
  }, []);

  // Clear the "came from desktop" marker once the desktop is showing again.
  useEffect(() => {
    try {
      window.sessionStorage.removeItem(PEOPLE_FROM_DESKTOP_KEY);
    } catch {
      // Session storage may be unavailable; the fallback still returns home.
    }
  }, []);

  // Live taskbar clock (rendered only after mount to avoid hydration mismatch).
  useEffect(() => {
    const tick = () => setNow(new Date());
    tick();
    const timer = window.setInterval(tick, 10_000);
    return () => window.clearInterval(timer);
  }, []);

  // Escape closes the Start menu.
  useEffect(() => {
    if (!startOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setStartOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [startOpen]);

  const changeWallpaper = (id: string) => {
    setWallpaper(id);
    window.localStorage.setItem(WALLPAPER_KEY, id);
  };

  const changeIconPack = (id: IconPackId) => {
    setIconPack(id);
    window.localStorage.setItem(ICON_PACK_KEY, id);
  };

  const focusWindow = useCallback((id: AppId) => {
    setWindows((prev) =>
      prev.map((w) =>
        w.id === id ? { ...w, minimized: false, z: ++zRef.current } : w,
      ),
    );
    setActiveId(id);
  }, []);

  const openApp = (id: AppId) => {
    setStartOpen(false);

    // The People space has its own full-screen route, not a desktop window.
    if (id === "people") {
      try {
        window.sessionStorage.setItem(PEOPLE_FROM_DESKTOP_KEY, "1");
      } catch {
        // Session storage can be unavailable; exit will still return home.
      }
      router.push(PEOPLE_PATH);
      return;
    }

    const vw = window.innerWidth;
    const vh = window.innerHeight;
    setWindows((prev) => {
      const z = ++zRef.current;
      const existing = prev.find((w) => w.id === id);
      if (existing) {
        return prev.map((w) =>
          w.id === id ? { ...w, minimized: false, z } : w,
        );
      }

      const def = APP_DEFS[id];
      const step = (cascadeRef.current++ % 5) * 28;
      const x = clamp(
        Math.round((vw - def.w) / 2) + 48 + step,
        8,
        vw - def.w - 8,
      );
      const y = clamp(
        Math.round((vh - TASKBAR_HEIGHT - def.h) / 2) + step,
        8,
        vh - TASKBAR_HEIGHT - def.h - 8,
      );
      return [
        ...prev,
        { id, x, y, w: def.w, h: def.h, minimized: false, z },
      ];
    });
    setActiveId(id);
  };

  const minimizeWindow = (id: AppId) => {
    const next = windows.map((w) =>
      w.id === id ? { ...w, minimized: true } : w,
    );
    setWindows(next);
    if (activeId === id) {
      const visible = next.filter((w) => !w.minimized);
      setActiveId(
        visible.length
          ? visible.reduce((a, b) => (a.z > b.z ? a : b)).id
          : null,
      );
    }
  };

  const closeWindow = (id: AppId) => {
    const next = windows.filter((w) => w.id !== id);
    setWindows(next);
    if (activeId === id) {
      const visible = next.filter((w) => !w.minimized);
      setActiveId(
        visible.length
          ? visible.reduce((a, b) => (a.z > b.z ? a : b)).id
          : null,
      );
    }
  };

  const moveWindow = (id: AppId, x: number, y: number) => {
    userMovedRef.current = true;
    setWindows((prev) =>
      prev.map((w) => (w.id === id ? { ...w, x, y } : w)),
    );
  };

  const toggleFromTaskbar = (id: AppId) => {
    const win = windows.find((w) => w.id === id);
    if (!win) return;
    setStartOpen(false);
    if (win.minimized) {
      focusWindow(id);
    } else if (activeId === id) {
      minimizeWindow(id);
    } else {
      focusWindow(id);
    }
  };

  const shutdown = () => {
    setStartOpen(false);
    setPoweredOff(true);
  };

  const restart = () => {
    zRef.current = 20;
    cascadeRef.current = 0;
    userMovedRef.current = false;
    setWindows(INITIAL_WINDOWS);
    setActiveId("chat");
    setPoweredOff(false);
    if (!window.matchMedia("(max-width: 639px)").matches) {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      setWindows([
        {
          id: "chat",
          x: Math.max(104, Math.round((vw - APP_DEFS.chat.w) / 2)),
          y: Math.max(
            20,
            Math.round((vh - TASKBAR_HEIGHT - APP_DEFS.chat.h) / 2),
          ),
          w: APP_DEFS.chat.w,
          h: APP_DEFS.chat.h,
          minimized: false,
          z: 10,
        },
      ]);
    }
  };

  const currentWallpaper =
    WALLPAPERS.find((item) => item.id === wallpaper) ??
    WALLPAPERS.find((item) => item.id === DEFAULT_WALLPAPER) ??
    WALLPAPERS[0];

  const timeLabel = now
    ? now.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
    : "--:--";

  const renderApp = (id: AppId) => {
    switch (id) {
      case "chat":
        return <Terminal />;
      case "projects":
        return <ProjectsApp />;
      case "about":
        return <AboutApp />;
      case "contact":
        return <ContactApp />;
      case "settings":
        return (
          <SettingsApp
            wallpaper={wallpaper}
            onWallpaperChange={changeWallpaper}
            iconPack={iconPack}
            onIconPackChange={changeIconPack}
          />
        );
    }
  };

  if (poweredOff) {
    return (
      <main className="flex h-dvh w-full flex-col items-center justify-center gap-10 bg-black px-6 text-center font-mono">
        <p className="text-xl leading-relaxed text-[#f5b841] sm:text-2xl">
          It is now safe to turn off your computer.
        </p>
        <button
          type="button"
          onClick={restart}
          className="bg-[#c0c0c0] px-5 py-2 font-win text-sm font-bold text-black bevel-out hover:bg-[#d4d0c8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f5b841]"
        >
          Restart
        </button>
      </main>
    );
  }

  return (
    <IconPackProvider pack={iconPack}>
      <main
        className="relative h-dvh w-full overflow-hidden font-win text-black"
        style={{ background: currentWallpaper.background }}
      >
      {/* Desktop icons */}
      <div className="absolute inset-x-0 top-0 bottom-11 z-0 overflow-hidden p-4 select-none max-sm:hidden">
        <ul className="flex w-24 flex-col gap-1">
          {DESKTOP_APPS.map((id) => (
            <li key={id}>
              <button
                type="button"
                onClick={() => openApp(id)}
                aria-label={`Open ${APP_DEFS[id].label}`}
                className="group flex w-24 flex-col items-center gap-1 rounded-sm p-2 text-center outline-none hover:bg-white/15 focus-visible:bg-white/15 focus-visible:ring-2 focus-visible:ring-white/80"
              >
                <span className="flex size-11 items-center justify-center rounded-md bg-white/10 shadow-[0_2px_8px_rgba(0,0,0,0.28)] ring-1 ring-black/20">
                  <AppIcon name={APP_DEFS[id].icon} className="size-8" />
                </span>
                <span className="desktop-icon-label text-xs leading-tight text-white">
                  {APP_DEFS[id].label}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>

      {/* Windows */}
      {windows.map((win) => (
        <Window
          key={win.id}
          title={APP_DEFS[win.id].title}
          icon={<AppIcon name={APP_DEFS[win.id].icon} className="size-4" />}
          x={win.x}
          y={win.y}
          width={win.w}
          height={win.h}
          zIndex={win.z}
          active={activeId === win.id}
          minimized={win.minimized}
          onFocus={() => focusWindow(win.id)}
          onClose={() => closeWindow(win.id)}
          onMinimize={() => minimizeWindow(win.id)}
          onMove={(x, y) => moveWindow(win.id, x, y)}
        >
          {renderApp(win.id)}
        </Window>
      ))}

      {/* Start menu */}
      {startOpen && (
        <>
          <div
            className="fixed inset-0 z-[550]"
            aria-hidden="true"
            onClick={() => setStartOpen(false)}
          />
          <div
            role="menu"
            aria-label="Start menu"
            className="fixed bottom-11 left-1.5 z-[600] w-64 bg-[#c0c0c0] p-1 select-none bevel-out"
          >
            <div className="mb-1 flex items-center gap-3 bg-gradient-to-r from-[#000080] to-[#1084d0] px-3 py-2.5 text-white">
              <AppIcon name="computer" className="size-7 shrink-0" />
              <div className="min-w-0">
                <p className="truncate text-sm font-bold leading-tight">
                  {profile.name}
                </p>
                <p className="text-[11px] text-white/80">mdeyOS 95</p>
              </div>
            </div>

            <ul className="flex flex-col">
              {DESKTOP_APPS.map((id) => (
                <li key={id}>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => openApp(id)}
                    className="flex w-full items-center gap-2.5 px-2.5 py-2 text-left text-sm hover:bg-[#000080] hover:text-white focus-visible:bg-[#000080] focus-visible:text-white focus-visible:outline-none"
                  >
                    <AppIcon name={APP_DEFS[id].icon} className="size-5 shrink-0" />
                    <span>{APP_DEFS[id].label}</span>
                  </button>
                </li>
              ))}
            </ul>

            <div className="my-1 h-px bg-[#808080] shadow-[0_1px_0_#fff]" />

            <button
              type="button"
              role="menuitem"
              onClick={shutdown}
              className="flex w-full items-center gap-2.5 px-2.5 py-2 text-left text-sm hover:bg-[#000080] hover:text-white focus-visible:bg-[#000080] focus-visible:text-white focus-visible:outline-none"
            >
              <AppIcon name="shutdown" className="size-5 shrink-0" />
              <span>Shut Down…</span>
            </button>
          </div>
        </>
      )}

      {/* Taskbar */}
      <footer className="fixed inset-x-0 bottom-0 z-[500] flex h-11 items-center gap-1.5 border-t border-white/80 bg-[#c0c0c0] px-1.5 shadow-[inset_0_1px_0_#fff,inset_0_2px_0_#dfdfdf] select-none">
        <button
          type="button"
          onClick={() => setStartOpen((open) => !open)}
          aria-haspopup="menu"
          aria-expanded={startOpen}
          className={`flex h-8 shrink-0 items-center gap-1.5 px-2.5 text-sm font-bold ${
            startOpen ? "bevel-in bg-[#b9b9b9]" : "bevel-out bg-[#c0c0c0]"
          }`}
        >
          <StartGlyph />
          <span>Start</span>
        </button>

        <div className="h-7 w-px shrink-0 bg-[#808080] shadow-[1px_0_0_#fff]" />

        <nav
          aria-label="Open windows"
          className="flex min-w-0 flex-1 items-center gap-1 overflow-hidden"
        >
          {windows.map((win) => {
            const isActive = activeId === win.id && !win.minimized;
            return (
              <button
                key={win.id}
                type="button"
                onClick={() => toggleFromTaskbar(win.id)}
                aria-pressed={isActive}
                className={`flex h-8 min-w-0 flex-1 items-center gap-1.5 px-2 text-left text-xs sm:max-w-44 sm:flex-none sm:basis-40 ${
                  isActive
                    ? "bevel-in bg-[#d6d2c4] font-bold"
                    : "bevel-out bg-[#c0c0c0] hover:bg-[#d4d0c8]"
                }`}
              >
                <AppIcon
                  name={APP_DEFS[win.id].icon}
                  className="size-4 shrink-0"
                />
                <span className="truncate">{APP_DEFS[win.id].title}</span>
              </button>
            );
          })}
        </nav>

        {online !== null && (
          <div
            data-testid="desktop-online-count"
            title={
              totalVisitors !== null
                ? `${online} online now · ${totalVisitors} visitors all time`
                : "People on the site right now"
            }
            className="bevel-thin-in flex h-8 shrink-0 items-center gap-1.5 px-2.5 text-xs tabular-nums"
          >
            <span aria-hidden="true" className="relative flex size-2 shrink-0">
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-[#1f9d55] opacity-60 motion-reduce:hidden" />
              <span className="relative inline-flex size-2 rounded-full bg-[#1f9d55] shadow-[inset_0_0_0_1px_rgba(0,0,0,0.25)]" />
            </span>
            <span>{online}</span>
            {totalVisitors !== null && (
              <>
                <span aria-hidden="true" className="text-black/35">
                  ·
                </span>
                <span>{totalVisitors}</span>
              </>
            )}
            <span className="sr-only">
              {totalVisitors !== null
                ? `online now · ${totalVisitors} visitors all time`
                : "online now"}
            </span>
          </div>
        )}

        <div className="bevel-thin-in flex h-8 shrink-0 items-center px-3 text-xs tabular-nums">
          {timeLabel}
        </div>
      </footer>
      </main>
    </IconPackProvider>
  );
}
