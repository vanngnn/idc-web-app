/** Document folders created automatically for every job, by service type (Tài liệu tab). */
export const DOC_FOLDERS: Record<string, [string, string, string][]> = {
  AGY: [
    ["vessel", "Hồ sơ tàu", "Vessel documents"],
    ["crew", "Hồ sơ thuyền viên", "Crew documents"],
    ["cargo", "Hồ sơ hàng hóa", "Cargo documents"],
    ["port", "Cảng & cầu bến", "Port & berth"],
    ["operations", "Báo cáo khai thác", "Operations reports"],
    ["delivery", "Chứng từ giao nhận", "Delivery documents"],
    ["permits", "Giấy phép & thủ tục", "Permits & formalities"],
    ["letters", "Công văn & thư từ", "Letters & correspondence"],
    ["other", "Hồ sơ khác", "Other documents"],
  ],
  CC: [
    ["passports", "Hộ chiếu · Passports", "Passports"],
    ["border", "Công văn biên phòng", "Border guard letters"],
    ["harbour", "Công văn cảng vụ", "Port authority letters"],
    ["tickets", "Vé máy bay", "Flight tickets"],
    ["hotels", "Xác nhận khách sạn", "Hotel confirmations"],
    ["crewlists", "Crew List", "Crew List"],
    ["seamanbooks", "Sổ thuyền viên", "Seaman's books"],
    ["immigration", "Hồ sơ xuất nhập cảnh", "Immigration documents"],
    ["flagcerts", "Chứng chỉ quốc tịch tàu (Flag Certs.)", "Flag certificates"],
    ["formalities", "Công văn & thủ tục", "Official letters & formalities"],
    ["transfer", "Điều phối & đưa đón thuyền viên", "Crew coordination & transfers"],
    ["completion", "Hồ sơ hoàn thành dịch vụ", "Service completion"],
    ["letters", "Công văn & thư từ", "Letters & correspondence"],
    ["other", "Tài liệu khác", "Other documents"],
  ],
  DN: [
    ["request", "Yêu cầu vật tư", "Material requests"],
    ["labour", "Nhân công & nhân sự", "Labour & staffing"],
    ["holdplan", "Sơ đồ hầm hàng", "Hold plans"],
    ["plans", "Kế hoạch & báo cáo công việc", "Work plans & reports"],
    ["acceptance", "Hồ sơ nghiệm thu & hoàn thành", "Acceptance & completion"],
    ["letters", "Công văn & thư từ", "Letters & correspondence"],
    ["other", "Hồ sơ khác", "Other documents"],
  ],
  SPP: [
    ["documents", "Hồ sơ chứng từ liên quan", "Related documents"],
    ["import", "Hồ sơ hải quan nhập khẩu", "Import customs"],
    ["export", "Hồ sơ hải quan xuất khẩu", "Export customs"],
    ["shipping", "Kế hoạch giao hàng & vận chuyển", "Delivery & shipping plans"],
    ["handover", "Xác nhận giao nhận hàng hóa", "Delivery confirmations"],
    ["letters", "Công văn & thư từ", "Letters & correspondence"],
    ["other", "Hồ sơ khác", "Other documents"],
  ],
};

/** Older crew change folders: no longer offered, but shown while they still hold files. */
export const OLD_FOLDERS: Record<string, string[]> = {
  CC: ["seamanbooks", "immigration", "flagcerts", "formalities", "transfer", "completion", "letters"],
};

export const foldersFor = (service: string | null) => DOC_FOLDERS[service ?? ""] ?? DOC_FOLDERS.AGY;
export const folderName = (service: string | null, key: string, vi: boolean) => {
  const f = foldersFor(service).find((x) => x[0] === key);
  return f ? (vi ? f[1] : f[2]) : key;
};
