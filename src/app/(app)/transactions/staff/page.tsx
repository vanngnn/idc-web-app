import { GroupPage, type GroupSearch } from "@/components/finance/GroupPage";

export const metadata = { title: "Giao dịch nhân viên" };

export default function Page({ searchParams }: { searchParams: GroupSearch }) {
  return <GroupPage group="staff" searchParams={searchParams} />;
}
