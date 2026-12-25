import type { Metadata } from "next";
import ThoughtsApp from "../components/ThoughtsApp";

export const metadata: Metadata = {
  title: "My thoughts — Mainak Dey",
  description:
    "Notes, essays and half-formed thoughts from Mainak Dey. Page coming soon.",
};

export default function ThoughtsPage() {
  return <ThoughtsApp />;
}
