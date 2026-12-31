import type { Metadata } from "next";
import { redirect } from "next/navigation";
import AdminVisitorsPanel from "../../../components/AdminVisitorsPanel";
import { getAdminSession } from "../../../lib/adminAuth";
import {
  getVisitStats,
  hasDatabase,
  pruneOldSiteVisits,
} from "../../../lib/db";
import type { VisitStats } from "../../../lib/tracking";

export const instant = false;

export const metadata: Metadata = {
  title: "Visitors — Admin — Mainak Dey",
  robots: { index: false, follow: false },
};

export default async function AdminVisitorsPage() {
  const admin = await getAdminSession();
  if (!admin) redirect("/admin/login");

  let initial: VisitStats | null = null;
  if (hasDatabase()) {
    try {
      await pruneOldSiteVisits();
      initial = await getVisitStats("7d");
    } catch (error) {
      console.error("Admin visitors initial load failed:", error);
    }
  }

  return <AdminVisitorsPanel initial={initial} />;
}
