import type { Metadata } from "next";
import PeoplePage from "../components/PeoplePage";

export const metadata: Metadata = {
  title: "People — Mainak Dey",
  description:
    "Step into Mainak's 3D room, meet the host and visitors, and join the room chat.",
};

export default function PeopleRoutePage() {
  return (
    <main className="fixed inset-0 overflow-hidden bg-[#17191d] font-sans text-white">
      <PeoplePage />
    </main>
  );
}
