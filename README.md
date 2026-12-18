# Tốc Đố — Web Game Giải Đố Đua Tốc Độ Thời Gian Thực

Web game giải đố nhiều người chơi theo thời gian thực (tiếng Việt có dấu). Mọi người trong cùng phòng nhận bộ đề giống hệt nhau từ **seed chung** do server phát và đua xem ai giải nhanh nhất.

## Tính năng nổi bật

- **2 chế độ chơi**:
  - **Game lẻ**: Chọn 1 trong 5 trò, giới hạn 10 phút/ván.
  - **Series**: Chọn 3 trong 5 trò và sắp thứ tự chơi, cộng dồn thời gian, thất bại 1 màn = bị loại (chuyển sang chỉ xem).
- **5 trò chơi tự sinh theo seed (`mulberry32`), đảm bảo giải được**:
  1. **Ghép tranh trượt 4×4** (bấm/vuốt, tranh tự sinh, bật/tắt số & hình mẫu).
  2. **Rót nước màu (Water Sort)** (10 ống thủy tinh 2×5, 8 màu + 2 ống trống, nền lưới công nghệ, bọt khí, mặt nước gợn, hiệu ứng rót mượt, Hoàn tác).
  3. **Pikachu (Nối hình Onet 12×8)** (48 cặp emoji, tối đa 2 góc rẽ đi qua viền ngoài, tự động xáo miễn phí khi bế tắc, Gợi ý & Xáo trộn không cộng phạt giờ).
  4. **Ghép tranh Jigsaw 8×8** (64 mảnh răng cưa cổ điển, kéo thả bằng Pointer Events, tự khớp & khóa, xem hình mẫu, phóng to trên điện thoại).
  5. **Lật thẻ ghi nhớ 8×6** (24 cặp emoji, hiệu ứng lật 3D, tự úp sau 0,8 giây nếu sai).
- **Realtime chuẩn Server-Authoritative (Socket.IO)**: Server quản lý thời gian, xếp hạng, quyền chủ phòng (chuyển tự động cho người vào lâu nhất khi chủ phòng thoát), hỗ trợ kết nối lại trong **30 giây** và khôi phục đúng trạng thái bàn chơi đang giải dở.
- **Âm thanh Web Audio API**: Tự tổng hợp, không cần file âm thanh ngoài, có nút bật/tắt.

## Cài đặt

Yêu cầu: **Node.js 22+** và **npm**.

```bash
npm install
```

## Cách chạy

### Cách 1: Chạy 1 lệnh tích hợp (khuyên dùng, cổng 3000)

Chạy cả Express + Socket.IO server và giao diện React (Vite) trên cùng địa chỉ `http://localhost:3000`:

```bash
npm run dev
```

### Cách 2: Chạy tách 2 lệnh local (client & server riêng)

Mở **2 cửa sổ terminal**:

- **Terminal 1 (Backend Socket.IO — cổng 3001)**:
  ```bash
  npm run start:server
  ```
- **Terminal 2 (Frontend Vite — cổng 5173)**:
  ```bash
  VITE_SERVER_URL=http://localhost:3001 npm run dev:client
  ```

### Build & chạy bản Production

```bash
npm run build
npm start
```

> Lưu ý: Để kiểm tra nhanh nhiều người chơi trên cùng một máy, hãy mở **2 tab ẩn danh** (hoặc 2 trình duyệt khác nhau) vì `playerId` được lưu trong `localStorage`. Phòng **1 người** cũng được phép bấm **Bắt đầu** ngay để chơi thử.
