import { requireModule, requireViewer } from "@/lib/auth";
import { getFinance } from "@/lib/data";
import { FinanceClient } from "./finance-client";

export const dynamic = "force-dynamic";

export default async function FinancePage() {
  const viewer = await requireViewer();
  requireModule(viewer, "finance");
  const data = await getFinance(viewer);
  return <FinanceClient data={data} />;
}
