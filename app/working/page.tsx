import type { Metadata } from "next";
import WorkingApp from "../components/WorkingApp";

export const metadata: Metadata = {
  title: "What I'm working on rn — Mainak Dey",
  description:
    "What Mainak Dey is working on and learning right now: RAG architectures and system design.",
};

export default function WorkingPage() {
  return <WorkingApp />;
}
