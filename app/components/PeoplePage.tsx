"use client";

import { useCallback } from "react";
import { useRouter } from "next/navigation";
import PeopleRoom from "./PeopleRoom";
import { PEOPLE_FROM_DESKTOP_KEY } from "../lib/peopleRoute";

/** Full-screen People route wrapper that returns to the desktop on exit. */
export default function PeoplePage() {
  const router = useRouter();

  const handleExit = useCallback(() => {
    let cameFromDesktop = false;
    try {
      cameFromDesktop =
        window.sessionStorage.getItem(PEOPLE_FROM_DESKTOP_KEY) === "1";
      window.sessionStorage.removeItem(PEOPLE_FROM_DESKTOP_KEY);
    } catch {
      // Session storage can be unavailable in privacy-restricted browsers.
    }

    if (cameFromDesktop) router.back();
    else router.replace("/");
  }, [router]);

  return <PeopleRoom onExit={handleExit} />;
}
