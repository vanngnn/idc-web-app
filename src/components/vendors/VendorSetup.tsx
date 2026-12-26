export const VendorSetup = ({ vi }: { vi: boolean }) => (
  <p className="card">
    {vi
      ? "Danh mục nhà cung cấp chưa được cài đặt: các bảng dữ liệu mới chưa có trong cơ sở dữ liệu (npm run db:migrate)."
      : "Suppliers aren't set up yet: their new tables are not in the database (npm run db:migrate)."}
  </p>
);
