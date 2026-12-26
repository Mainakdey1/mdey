import type { Metadata } from "next";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import AdminShell from "../../components/AdminShell";
import { getAdminSession } from "../../lib/adminAuth";

export const metadata: Metadata = {
  title: "Admin — Mainak Dey",
  robots: { index: false, follow: false },
};

// Blocking request-time render: the session is checked on the server and
// anonymous requests are redirected before any dashboard HTML is sent.
export const instant = false;

export default async function AdminLayout({
  children,
}: {
  children: ReactNode;
}) {
  const admin = await getAdminSession();
  if (!admin) redirect("/admin/login");
  return <AdminShell adminEmail={admin.email}>{children}</AdminShell>;
}
