# 🌐 HƯỚNG DẪN ĐƯA VIETENG STUDIO LÊN WEB ONLINE & GẮN TÊN MIỀN `.xyz`
*(Mô hình 100% Miễn phí vĩnh viễn — Giống hệ thống `E:\TPBD`: GitHub + Neon.tech PostgreSQL + Render.com)*

---

## 🎯 KIẾN TRÚC ĐÃ TÍCH HỢP SẴN TRONG `e:\HocTiengAnh\webapp`
- **Tác giả:** Lê Trí Dũng — **VietEng Studio**
- **Cơ sở dữ liệu thông minh (2 chế độ tự động):**
  - **Chạy Local (máy tính):** Không cần `DATABASE_URL` → tự dùng SQLite (`storage/vieteng_web.db`).
  - **Chạy Online (Render.com):** Có `DATABASE_URL` của **Neon.tech PostgreSQL (Miễn phí vĩnh viễn)** → tự tạo toàn bộ 9 bảng, lưu bền vững 100% tài khoản, từ vựng cá nhân, tiến độ SRS và khóa Push Notification (không bao giờ mất dữ liệu khi Render khởi động lại).
- **Gắn tên miền `.xyz` không cần sửa code:** Mọi API đều dùng đường dẫn tương đối `/api/...` (Domain-Agnostic) và tự bật Cookie `Secure` khi chạy HTTPS.

---

## 📌 BƯỚC 1: TẠO DATABASE MIỄN PHÍ TRÊN NEON.TECH (2 PHÚT)
1. Đăng nhập [https://neon.tech](https://neon.tech) bằng tài khoản GitHub (`ltdung357` giống `TPBD`).
2. Bấm **New Project** (hoặc tạo thêm 1 Database mới tên `vieteng_db` trong project có sẵn):
   - Region chọn **Singapore (`ap-southeast-1`)** cho tốc độ nhanh nhất tại Việt Nam.
3. Bấm **Connect** → copy **Connection String** (dạng `postgresql://neondb_owner:...@...-pooler.ap-southeast-1.aws.neon.tech/vieteng_db?sslmode=require`).

---

## 📌 BƯỚC 2: ĐẨY CODE `e:\HocTiengAnh\webapp` LÊN GITHUB (1 PHÚT)
1. Vào [https://github.com/new](https://github.com/new) (tài khoản `ltdung357`).
2. Tạo kho mới tên **`vieteng-studio`** (để Private hoặc Public đều được, không tick README).
3. Mở PowerShell tại `e:\HocTiengAnh\webapp` và chạy 1 lần duy nhất:
```powershell
cd e:\HocTiengAnh\webapp
git init
git branch -M main
git add .
git commit -m "Khoi tao VietEng Studio WebApp"
git remote add origin https://github.com/ltdung357/vieteng-studio.git
git push -u origin main
```
*(Từ các lần sau, mỗi khi sửa code chỉ cần nhấp đúp **`2_DAY_CODE_LEN_ONLINE.bat`** giống TPBD!)*

---

## 📌 BƯỚC 3: TẠO WEB SERVICE MIỄN PHÍ TRÊN RENDER.COM (2 PHÚT)
1. Truy cập [https://dashboard.render.com](https://dashboard.render.com) (đăng nhập bằng GitHub `ltdung357`).
2. Bấm **New +** → chọn **Web Service** → chọn repo **`vieteng-studio`**.
3. Điền cấu hình (hoặc để Render tự đọc `render.yaml`):
   - **Name:** `vieteng-studio`
   - **Runtime:** `Node`
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - **Instance Type:** **Free (\$0/month)**
4. Kéo xuống phần **Environment Variables** → thêm 4 biến sau:
   - `NODE_VERSION` = `22.14.0`
   - `COOKIE_SECURE` = `1`
   - `DATABASE_URL` = *(dán chuỗi PostgreSQL Neon.tech ở Bước 1)*
   - `CRON_SECRET` = *(tự đặt 1 chuỗi bất kỳ, vd: `vieteng2026secret`)*
5. Bấm **Create Web Service** → đợi ~1–2 phút sẽ có link HTTPS chạy ngay:
   `https://vieteng-studio.onrender.com`

---

## 📌 BƯỚC 4: GẮN TÊN MIỀN `.xyz` CỦA BẠN (HTTPS MIỄN PHÍ)
1. Trong Render → mở Web Service **`vieteng-studio`** → chọn **Settings** → cuộn tới **Custom Domains**.
2. Bấm **Add Custom Domain**:
   - Nhập tên miền của bạn (ví dụ: `tenmien.xyz`) → bấm **Save**.
   - Nhập thêm `www.tenmien.xyz` → bấm **Save**.
3. Đăng nhập trang quản trị DNS nơi bạn đã mua tên miền `.xyz` (Namecheap / Cloudflare / GoDaddy / Tenten / iNET / Mắt Bão...) và thêm 2 bản ghi:

| Loại (Type) | Tên (Host / Name) | Giá trị (Value / Target) | Ghi chú |
| :--- | :--- | :--- | :--- |
| **A** | `@` *(hoặc để trống)* | `216.24.57.1` *(lấy đúng IP hiện trong bảng Custom Domains của Render)* | Trỏ tên miền gốc `tenmien.xyz` |
| **CNAME** | `www` | `vieteng-studio.onrender.com` | Trỏ `www.tenmien.xyz` |

*(Nếu dùng Cloudflare DNS, để tạm **DNS only (mây xám)** trong 5 phút để Render cấp chứng chỉ SSL Let's Encrypt tự động, sau đó bật mây cam thoải mái).*

---

## 📌 BƯỚC 5: BẬT NHẮC HỌC PUSH 24/7 KỂ CẢ KHI TẮT MÁY TÍNH (MIỄN PHÍ)
Render gói Free sẽ tạm ngủ sau 15 phút không có người truy cập. Để thông báo Push SRS luôn gửi đúng giờ mỗi ngày:
1. Vào [https://cron-job.org](https://cron-job.org) (miễn phí 100%) → **Create Cronjob**.
2. **URL:** `https://tenmien.xyz/api/cron/tick?secret=vieteng2026secret` *(thay bằng đúng `CRON_SECRET` ở Bước 3)*.
3. **Schedule:** Mỗi **10 phút** (`*/10 * * * *`) → bấm **Create**.
4. Trên điện thoại **iPhone**: Mở `https://tenmien.xyz` bằng Safari → bấm thanh **`📲 Thêm ngay`** → làm theo 2 chạm để thêm ra Màn hình chính → mở app từ Màn hình chính → vào **Cài đặt → 🔔 Bật thông báo Push**.
