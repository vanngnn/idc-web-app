export const FleetSetup = ({ vi }: { vi: boolean }) => (
  <p className="card">
    {vi
      ? "Danh mục tàu và chủ tàu chưa được cài đặt: các bảng dữ liệu mới chưa có trong cơ sở dữ liệu (npm run db:migrate)."
      : "Vessels and owners aren't set up yet: their new tables are not in the database (npm run db:migrate)."}
  </p>
);
