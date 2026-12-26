import { redirect } from "next/navigation";
import AdminCheckinsPanel from "../../components/AdminCheckinsPanel";
import { getAdminSession } from "../../lib/adminAuth";
import { hasDatabase, listWorkingCheckinDays } from "../../lib/db";
import {
  dateKeyFromParts,
  istToday,
  monthKeyFromParts,
  monthLabelFor,
} from "../../lib/consistency";
import { buildCheckinTiles } from "../../lib/workingCheckins";
import type { AdminCheckinsResponse } from "../../lib/working";

export const instant = false;

export default async function AdminPage() {
  const admin = await getAdminSession();
  if (!admin) redirect("/admin/login");

  const today = istToday();
  const todayKey = dateKeyFromParts(today.year, today.monthIndex, today.day);
  const month = monthKeyFromParts(today.year, today.monthIndex);
  let tiles = buildCheckinTiles(
    { "rag-architectures": [], "system-design": [] },
    today,
  );

  if (hasDatabase()) {
    try {
      const dates = await listWorkingCheckinDays(todayKey);
      tiles = buildCheckinTiles(dates, today);
    } catch (error) {
      console.error("Admin check-ins initial load failed:", error);
    }
  }

  const initial: AdminCheckinsResponse = {
    month,
    monthLabel: monthLabelFor(today.year, today.monthIndex),
    today: todayKey,
    tiles,
  };

  return <AdminCheckinsPanel initial={initial} />;
}
