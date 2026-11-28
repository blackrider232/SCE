# Hướng dẫn Triển khai Hệ thống Quản lý Đấu thầu & Tổ chức Sự kiện SCE (GitHub Pages + Synology NAS)

Hệ thống được thiết kế theo kiến trúc **Frontend tĩnh trên GitHub Pages** (`https://blackrider232.github.io/SCE/`) kết nối trực tiếp về **Backend + PostgreSQL 16 + Lưu trữ tệp trên Synology DS224+ NAS (`192.168.128.73`)** qua Cloudflare Quick Tunnel (tự động cập nhật URL khi khởi động lại).

---

## Phần 1: Đưa mã nguồn lên GitHub và bật GitHub Pages

1. Tạo repository mới trên GitHub với tên **`SCE`** (thuộc tài khoản `blackrider232`).
2. Đẩy toàn bộ mã nguồn lên nhánh `main`:
   ```bash
   git init
   git add .
   git commit -m "feat: unified SCE bidding and events platform (GitHub Pages + NAS)"
   git branch -M main
   git remote add origin https://github.com/blackrider232/SCE.git
   git push -u origin main
   ```
3. Bật GitHub Pages tự động:
   - Vào **Settings -> Pages** trong repo `blackrider232/SCE`.
   - Tại mục **Build and deployment -> Source**, chọn **GitHub Actions**.
   - Workflow [deploy.yml](./.github/workflows/deploy.yml) sẽ tự build Vite SPA với `VITE_BASE_PATH=/SCE/` và xuất bản tại `https://blackrider232.github.io/SCE/`.
4. Tạo **Fine-grained Personal Access Token (PAT)** để NAS tự cập nhật `tunnel-url.json`:
   - Vào GitHub **Settings -> Developer settings -> Personal access tokens -> Fine-grained tokens**.
   - Chọn **Only select repositories -> `SCE`**.
   - Cấp quyền **Repository permissions -> Contents: Read and write**.
   - Sao chép token này để điền vào `GITHUB_TOKEN` trong tệp `.env` trên NAS.

---

## Phần 2: Triển khai Backend & PostgreSQL trên Synology NAS DS224+

> **Lưu ý an toàn với hệ thống V2 đang chạy:** Cổng mặc định của hệ thống mới là **`3010`** (không đụng cổng `3000` và CSDL của bản V2 đang hoạt động).

1. Sao chép hoặc `git clone` repo `SCE` lên NAS (ví dụ `/volume1/docker/sce-v3`).
2. Tạo tệp cấu hình `.env` từ mẫu [nas-backend/.env.example](./nas-backend/.env.example):
   ```bash
   cd /volume1/docker/sce-v3/nas-backend
   cp .env.example .env
   ```
3. Chỉnh sửa `.env`:
   - `POSTGRES_PASSWORD`: mật khẩu PostgreSQL mới.
   - `JWT_SECRET`: chuỗi bí mật ngẫu nhiên dài tối thiểu 32 ký tự.
   - `FIRST_ADMIN_EMAIL` / `FIRST_ADMIN_PASSWORD`: tài khoản quản trị viên đầu tiên (tự tạo khi CSDL trống).
   - `GITHUB_TOKEN`: PAT vừa tạo ở Phần 1 để `sce-api` tự đẩy link Cloudflare Tunnel mới về `tunnel-url.json` và `public/tunnel-url.json`.
4. Khởi chạy Docker Compose (từ thư mục `nas-backend`):
   ```bash
   docker compose up -d --build
   ```
   Ba container sẽ khởi chạy:
   - `sce-v3-db`: PostgreSQL 16 (dữ liệu lưu tại volume `sce_v3_pgdata`).
   - `sce-v3-api`: Express + PostgreSQL + Auth JWT/TOTP + Lưu trữ tệp `./uploads/{dauthau,sukien}` trên cổng **`3010`**.
   - `sce-v3-cloudflared`: Cloudflare Quick Tunnel trỏ về `http://sce-api:3010`.
5. Kiểm tra hoạt động:
   - Trong mạng LAN: mở `http://192.168.128.73:3010/api/health` -> trả về `{"ok":true,"db":"connected",...}`.
   - Sau khoảng 15–20 giây, kiểm tra `tunnel-url.json` trên repo GitHub `blackrider232/SCE` sẽ tự có URL `https://...trycloudflare.com`.

---

## Phần 3: Chuyển toàn bộ dữ liệu & mật khẩu từ Phần mềm Đấu thầu SCE v2 sang hệ thống mới

Công cụ `migrate-from-v2.mjs` giữ nguyên mật khẩu bcrypt hiện có của cán bộ, nhiệm vụ chính, gói thầu, bước thực hiện, tệp đính kèm và ngày nghỉ lễ.

### Cách A: Đọc trực tiếp từ PostgreSQL của SCE v2
Chạy lệnh ngay trên NAS sau khi stack `sce-v3` đã khởi động:
```bash
docker exec -it \
  -e OLD_DATABASE_URL="postgres://<user_v2>:<pass_v2>@host.docker.internal:5432/sce_dauthau" \
  sce-v3-api \
  node dist/migrate-from-v2.mjs
```
*(Nếu có thư mục uploads của V2 cần sao chép sang `/app/uploads/dauthau`, gắn thêm tham số `--copy-uploads <thu_muc_v2> /app/uploads`.)*

### Cách B: Nhập từ tệp JSON sao lưu của V2
```bash
docker cp ./v2_backup.json sce-v3-api:/tmp/v2_backup.json
docker exec -it sce-v3-api node dist/migrate-from-v2.mjs --from-json /tmp/v2_backup.json
```

---

## Phần 4: Vận hành & Xử lý tình huống hàng ngày

- **Truy cập bình thường (qua Internet hoặc văn phòng):** Mở `https://blackrider232.github.io/SCE/`. Trình duyệt tự đọc URL Cloudflare Tunnel mới nhất từ `tunnel-url.json` trên GitHub để kết nối về NAS.
- **Khi đang ở mạng LAN cơ quan hoặc vừa khởi động lại NAS:** Có thể bấm **"Cấu hình / Demo"** trên màn hình Đăng nhập và nhập thẳng `http://192.168.128.73:3010` (nếu truy cập HTTP nội bộ hoặc qua reverse proxy HTTPS nội bộ) hoặc dán URL Tunnel thủ công.
- **Chế độ Demo không cần NAS:** Trên màn hình Đăng nhập, chọn **"Cấu hình / Demo" -> "Dùng thử Chế độ Demo"** để dùng thử đầy đủ 3 trụ cột trên dữ liệu mẫu ngay trong trình duyệt.
- **Đồng bộ Google Form RSVP tự động:** Khi cần bật job quét Form mỗi 5 phút trên NAS, điền `CRON_SECRET` dài tối thiểu 32 ký tự vào `.env` và giữ `ENABLE_RSVP_CRON=true`.
