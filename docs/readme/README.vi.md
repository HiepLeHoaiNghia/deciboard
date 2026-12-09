<p align="left">
  <a href="https://hieplehoainghia.github.io/deciboard/">
    <img src="https://raw.githubusercontent.com/HiepLeHoaiNghia/deciboard/main/docs/assets/deciboard-logo.svg" width="68" height="68" alt="Deciboard logo" />
  </a>
</p>

# deciboard

[![Deciboard MCP server](https://glama.ai/mcp/servers/HiepLeHoaiNghia/deciboard/badges/score.svg)](https://glama.ai/mcp/servers/HiepLeHoaiNghia/deciboard)
[![npm version](https://img.shields.io/npm/v/deciboard.svg)](https://www.npmjs.com/package/deciboard)
[![MIT License](https://img.shields.io/badge/license-MIT-blue.svg)](../../LICENSE)

> **Bảng chốt quyết định trực quan cho AI Coding Agents.**
> Ngừng trả lời các danh sách trắc nghiệm `1A, 2B, 3C` dài dằng dặc trong terminal — xem trước thay đổi UI ngay trên trang web đang chạy thật, so sánh trực quan sơ đồ kiến trúc & ERD cạnh nhau, và gửi quyết định về cho agent chỉ bằng một cú bấm.

<p>
  <a href="https://hieplehoainghia.github.io/deciboard/"><strong>Dùng thử trên trình duyệt (không cần cài)</strong></a> &nbsp;·&nbsp;
  <a href="#cài-đặt-dưới-1-phút">Cài đặt</a> &nbsp;·&nbsp;
  <a href="#1-xem-trước-ui--dom-ngay-trên-app-thật">Xem trước UI thật</a> &nbsp;·&nbsp;
  <a href="#2-so-sánh-sơ-đồ-kiến-trúc--erd-compare-options">So sánh sơ đồ</a> &nbsp;·&nbsp;
  <a href="https://glama.ai/mcp/servers/HiepLeHoaiNghia/deciboard">Glama MCP</a>
</p>

<p>
  <sub>
    <a href="../../README.md">English</a> &nbsp;·&nbsp;
    <a href="README.zh-CN.md">简体中文</a> &nbsp;·&nbsp;
    <a href="README.ja.md">日本語</a> &nbsp;·&nbsp;
    <strong>Tiếng Việt</strong>
  </sub>
</p>

Chạy ngay với **Claude Code**, **Codex**, **Gemini CLI**, **Cursor**, và **omp** (qua MCP tool hoặc CLI dạng blocking).

![Xem trước UI trực tiếp cạnh bảng quyết định Deciboard: Show me khoanh vùng phần tử thật, bấm chọn áp dụng thay đổi lên DOM và Submit gửi kết quả về agent](https://raw.githubusercontent.com/HiepLeHoaiNghia/deciboard/main/docs/assets/demo-ui-live.gif)

---

## Cài đặt dưới 1 phút

Yêu cầu **Node.js 22+**. Cài nhanh qua **npm**:

```sh
npm install -g deciboard
deciboard setup           # tự phát hiện mọi AI agent trên máy, hỏi 1 lần và cài rules + skill + MCP
```

Hoặc chạy nhanh không cần cài global: `npx deciboard setup`.

**Nâng cấp** lên bản mới nhất (trang npm: [npmjs.com/package/deciboard](https://www.npmjs.com/package/deciboard)), rồi chạy lại `setup` để quy tắc và skill mà agent đọc được cập nhật theo (cái nào đã mới thì không đổi gì):

```sh
npm install -g deciboard@latest
deciboard --version       # phiên bản đang dùng
deciboard setup
```

Với `npx` thì luôn lấy bản mới nhất: `npx deciboard@latest setup`. Danh sách phiên bản và thay đổi ở [trang npm](https://www.npmjs.com/package/deciboard?activeTab=versions) và [CHANGELOG.md](../../CHANGELOG.md).

### 3 lệnh: cài xong và tạo link gửi PM xem trực tiếp

```sh
npm install -g deciboard
deciboard doctor          # kiểm tra Node, bản build, các agent và gợi ý đúng 1 lệnh cho phần còn thiếu
deciboard example ui > round.json
deciboard open round.json --target http://127.0.0.1:3000 --share
```

Lệnh cuối mở bảng cạnh app local của bạn, tạo tunnel tạm và in link `Share: https://….trycloudflare.com/s/<token>` (**chỉ xem, hiệu lực 7 ngày**) để gửi PM. Khi tắt bảng, tunnel tự đóng.

**Điều sẽ xảy ra trên máy sạch** (cần **Node.js 22 trở lên**; đã kiểm trên Windows, Ubuntu và macOS sạch):

1. Lần `--share` đầu tiên hỏi `Proceed? [y/N]` **trước khi tải** cloudflared (khoảng 20 MB trên macOS, 38–40 MB trên Linux, 56 MB trên Windows). Trả lời `y`. Bản tải về nằm trong `~/.deciboard/bin`, được **kiểm sha256**, không cần `sudo`. Không có terminal để hỏi (agent, script) hoặc bạn trả lời `n`: không tải gì.
2. Lệnh in ra các dòng `Board:`, `Public:`, `Share:`. Không có link thì địa chỉ công khai trả **401** (đóng); có link thì PM xem được bảng, chỉ xem.
3. **Địa chỉ mới có thể mất một hai phút mới mở được** với người nhận (DNS của tên `trycloudflare.com` mới): nếu link chưa mở, chờ rồi thử lại.
4. Tunnel chạy qua http2 (TCP), nên dùng được cả ở mạng chặn UDP.
5. Cloudflare giới hạn số tunnel nhanh mở liên tiếp (HTTP 429): chờ vài phút, hoặc dùng `--share-cmd "<lệnh tunnel của bạn, có {port}>"`.
6. **Không cần tunnel:** `deciboard share round.json --answerable` tạo **một tệp HTML** chứa cả bảng và vòng quyết định. Gửi qua email hoặc chat; người nhận mở tệp bằng trình duyệt ngay từ ổ đĩa (không cần internet, tài khoản hay cài đặt), chọn, bấm Gửi rồi gửi lại một tệp trả lời nhỏ. Bạn chạy `deciboard receive reply.json round.json` rồi `deciboard ask round.json --reuse` để lấy quyết định. Tệp không hiện được trang đang chạy (`--target`): dùng `--share` cho trường hợp đó.

Chi tiết đầy đủ: [README tiếng Anh](../../README.md) và [docs/sharing.md](../sharing.md).

---

## Tính năng chính

### 1. Xem trước UI & DOM ngay trên app thật

Không vẽ mockup giả. Trỏ Deciboard vào dev server đang chạy (`--target http://127.0.0.1:3000`):

- **Show me** khoanh vùng đúng phần tử mục tiêu trên trang thật.
- Bấm từng phương án để áp dụng thay đổi DOM trực tiếp (`setText`, `setAttr`, `addClass`, `removeClass`, `insert`, `hide`, `show`, `reorder`, `replaceWith`) — tự giữ nguyên kể cả khi React re-render.
- Hỗ trợ trang sau đăng nhập (`--cookie`, `--header`, `--inject-cookie`) và chia sẻ qua tunnel (`--public-url`, `--public-frame-url`).
- Tự báo lại các CSS selector bị lệch (`unmatched`) để agent sửa trước khi viết code.

### 2. So sánh sơ đồ kiến trúc & ERD (`Compare options`)

Gắn sơ đồ `flow` hoặc `er` cho từng phương án và bấm **Compare options** để thấy rõ phần thêm mới (`+`), xóa (`−`), thay đổi (`~`) trên từng node, cạnh nối và cột dữ liệu:

![So sánh sơ đồ kiến trúc và ERD kèm nhãn diff trực quan trong Deciboard](https://raw.githubusercontent.com/HiepLeHoaiNghia/deciboard/main/docs/assets/demo-diagram-compare.gif)

### 3. Chặn xung đột, yêu cầu sửa lại & lưu vết quyết định

- **Conflict Guard**: tự động tô đỏ 2 lựa chọn mâu thuẫn nhau và khóa nút Submit cho tới khi xử lý xong.
- **Trạng thái từng mục**: mỗi thẻ hỗ trợ `✓ Decided`, `✎ Decided + note`, và `↻ Request change` (trả về `status: "revision-requested"` / exit code `6` để agent không code vội mà chỉ sửa lại đúng mục bị gắn cờ).
- **Tự lưu & xuất báo cáo**: lưu toàn bộ thay đổi trong `<round>.answers.json`, quản lý qua `deciboard hub`, `deciboard history`, `deciboard export` (Markdown / HTML) và `deciboard share`.

---

## Chạy thử local trong 30 giây

```sh
npx deciboard example architecture > round.json
npx deciboard validate round.json --strict
npx deciboard open round.json --port 0 --open
```

Khi AI agent gọi tự động (hoặc dùng MCP tool `deciboard_present_round`):

```sh
npx deciboard ask round.json --target http://127.0.0.1:3000
```

---

## Tài liệu đầy đủ

- Tham khảo đầy đủ CLI flags, bảng exit code và tích hợp React component: [English README](../../README.md)
- Tài liệu chi tiết: [Kiến trúc](../architecture.md) · [So sánh sơ đồ](../diagram-compare.md) · [Chia sẻ & Tunnel](../sharing.md) · [Bảo mật](../../SECURITY.md)
- Đã niêm yết trên [Official MCP Registry](https://registry.modelcontextprotocol.io/v0.1/servers/io.github.HiepLeHoaiNghia%2Fdeciboard/versions/latest) và [Glama MCP](https://glama.ai/mcp/servers/HiepLeHoaiNghia/deciboard)

## License

MIT © [HiepLeHoaiNghia](https://github.com/HiepLeHoaiNghia). Xem [LICENSE](../../LICENSE).
