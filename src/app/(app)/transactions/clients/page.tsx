import { GroupPage, type GroupSearch } from "@/components/finance/GroupPage";

export const metadata = { title: "Giao dịch khách hàng" };

export default function Page({ searchParams }: { searchParams: GroupSearch }) {
  return <GroupPage group="clients" searchParams={searchParams} />;
}
