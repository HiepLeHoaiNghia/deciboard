---
id: review-board-intentional-exceptions
type: reference
status: active
tags: [exceptions, traps, invariants]
---

# Intentional Exceptions Ledger — Review Board

> Danh sách các logic đặc biệt có chủ đích, Agent tuyệt đối không tự ý refactor nếu chưa được yêu cầu.

1. **Storage Blocking Graceful Fallback (`src/core/storage.ts`):**
   - Khi localStorage bị block (SecurityError hoặc Private Browsing), review-board lưu tạm câu trả lời vào URL hash và in cảnh báo console thay vì throw exception làm sập ứng dụng.
2. **Ephemeral Server Zero-Keepalive:**
   - Server local trong `src/cli/server.ts` tự động `close()` ngay sau khi nhận payload `/api/answers` để giải phóng port lập tức, không duy trì kết nối nền.
