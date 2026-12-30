import { GroupPage, type GroupSearch } from "@/components/finance/GroupPage";

export const metadata = { title: "Giao dịch Vendor" };

export default function Page({ searchParams }: { searchParams: GroupSearch }) {
  return <GroupPage group="vendors" searchParams={searchParams} />;
}
