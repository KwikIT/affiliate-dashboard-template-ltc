import type { Metadata } from "next";
import { CN_PROVINCE_CODES } from "@kwikit/ebo";
import { requireAuth } from "@/lib/auth";
import { OrderOnBehalfClient } from "./OrderOnBehalfClient";

export const metadata: Metadata = { title: "Order on Behalf" };

// Shopify's China zones for the enrollment form's province list: code plus the Chinese and pinyin names.
const CN_PROVINCES = Object.entries(CN_PROVINCE_CODES).map(([code, [zh, en]]) => ({ code, label: `${en} ${zh}` }));

// The (app) layout already requires a session; the /api/obo routes check it again and scope by its RepDID.
export default async function Page() {
  const { repDid, sessionUser } = await requireAuth();
  const name = [sessionUser.firstName, sessionUser.lastName].filter(Boolean).join(" ") || repDid;
  return <OrderOnBehalfClient cnProvinces={CN_PROVINCES} me={{ repDid, name }} />;
}
