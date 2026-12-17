import type { Metadata } from "next";
import { getData, getMe } from "@/lib/data";
import { buildTreeNodes } from "../tree/nodes";
import { ExplorerClient } from "./ExplorerClient";

export const metadata: Metadata = { title: "Downline Explorer 3D" };

export default function Page() {
  const ds = getData();
  const me = getMe(ds);
  return <ExplorerClient nodes={buildTreeNodes(ds)} meId={me.id} />;
}
