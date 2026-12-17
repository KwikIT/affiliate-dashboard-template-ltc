import type { Metadata } from "next";
import { getData } from "@/lib/data";
import { VolumesClient } from "./VolumesClient";

export const metadata: Metadata = { title: "Volume Totals" };

export default function Page() {
  const ds = getData();
  const lastUpdated = ds.volumes.reduce((max, v) => (v.updated > max ? v.updated : max), ds.volumes[0]?.updated ?? ds.today);
  return (
    <VolumesClient
      rows={ds.volumes}
      lastUpdated={lastUpdated}
      counts={{ summary: ds.weekly.length, details: ds.details.length, volumes: ds.volumes.length }}
    />
  );
}
