import type { Metadata } from "next";
import Link from "next/link";
import Desktop from "../components/Desktop";

export const metadata: Metadata = {
  title: "Desktop — Mainak Dey",
  description:
    "The interactive Windows 95 desktop version of Mainak Dey's portfolio — terminal chat, project windows, display settings and the 3D people room.",
};

export default function DesktopPage() {
  return (
    <>
      <Desktop />
      <Link
        href="/"
        className="bevel-out fixed top-2 right-2 z-[700] flex items-center gap-1.5 bg-[#c0c0c0] px-2.5 py-1 font-win text-xs font-bold text-black hover:bg-[#d4d0c8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
      >
        <span aria-hidden="true">←</span> Mainak Dey
      </Link>
    </>
  );
}
