import type { Metadata } from "next";
import { redirect } from "next/navigation";
import AdminLogin from "../../components/AdminLogin";
import { getAdminSession } from "../../lib/adminAuth";

export const metadata: Metadata = {
  title: "Admin sign in — Mainak Dey",
  robots: { index: false, follow: false },
};

export const instant = false;

export default async function AdminLoginPage() {
  const admin = await getAdminSession();
  if (admin) redirect("/admin");
  return <AdminLogin />;
}
