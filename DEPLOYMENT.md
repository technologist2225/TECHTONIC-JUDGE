# TechTonic Judge — Hướng Dẫn Triển Khai, Bảo Mật Sandbox & Mở Rộng

## 1. Triển khai nhanh lên Vercel (Khuyên dùng)
Dự án đã được cấu hình sẵn `vercel.json` và **Vercel Python Serverless API** (`api/index.py`) kèm toàn bộ bộ test mặc định (bao gồm 40 test của contest **Ôn tập cuối khoá**):

1. Đẩy mã nguồn lên GitHub (hoặc tải mã nguồn về rồi chạy `npx vercel --prod`).
2. Vào [vercel.com](https://vercel.com) → **Add New Project** → chọn repository.
3. **Cấu hình Environment Variables trên Vercel** (**Settings → Environment Variables**) nếu bạn dùng dự án Firebase riêng (ví dụ `tectonicjudge`):
   - `VITE_FIREBASE_API_KEY`
   - `VITE_FIREBASE_AUTH_DOMAIN` (ví dụ `tectonicjudge.firebaseapp.com`)
   - `VITE_FIREBASE_PROJECT_ID` (ví dụ `tectonicjudge`)
   - `VITE_FIREBASE_STORAGE_BUCKET` (ví dụ `tectonicjudge.firebasestorage.app`)
   - `VITE_FIREBASE_MESSAGING_SENDER_ID`
   - `VITE_FIREBASE_APP_ID`
   - *(Tùy chọn)* `VITE_FIREBASE_DATABASE_ID` — chỉ thêm nếu Firestore của bạn không dùng tên `(default)`.
   - Sau khi lưu biến môi trường, bấm **Redeploy** để Vite và Python Serverless API nhận cấu hình mới.
4. **Bắt buộc để đăng nhập Google hoạt động trên tên miền Vercel**:
   - Mở **Firebase Console** → chọn dự án → **Authentication** → **Settings** → **Authorized domains** → bấm **Add domain** và thêm tên miền Vercel của bạn (ví dụ `techtonic-judge.vercel.app`).
   - Kiểm tra đã bật **Google** và **Email/Password** trong **Authentication → Sign-in method** và đã triển khai file `firestore.rules` cho dự án đó.
5. *(Tùy chọn cho quy mô lớn / lưu lâu dài test case do Admin tải thêm)*:
   - Triển khai thêm Judge Engine từ `Dockerfile` lên Render / Railway / Cloud Run với biến `CORS_ORIGIN=https://<ten-mien-vercel>`.
   - Trên Vercel → **Settings** → **Environment Variables**, thêm `VITE_JUDGE_API_URL=https://<ten-mien-judge-engine>` rồi Redeploy.

## 2. Cài đặt và Chạy thử bằng Docker Compose
```bash
# Bước 1: Build image sandbox Python cô lập
docker compose --profile sandbox-build build python-sandbox

# Bước 2: Khởi chạy hệ thống TechTonic Judge tại cổng 3000
docker compose up -d --build
```
Truy cập ứng dụng tại `http://localhost:3000`.

## 3. Kiến trúc Bảo mật Sandbox Đa Lớp & Rủi ro Còn lại
Hệ thống chấm bài áp dụng phòng thủ chiều sâu:
1. **Lớp 1 — Phân tích tĩnh AST (`server/sandbox/pythonRunner.ts`)**: Kiểm tra cú pháp (`CE`) và chặn trước các module hệ thống/mạng (`os`, `subprocess`, `socket`, `ctypes`, `shutil`, `http`, `urllib`, `multiprocessing`...) cùng các hàm/thuộc tính vượt thoát (`eval`, `exec`, `open`, `__import__`, `__subclasses__`, `__globals__`).
2. **Lớp 2 — Giới hạn Tài nguyên OS (`resource.setrlimit`)**: Ép giới hạn `RLIMIT_CPU`, `RLIMIT_AS` (RAM), `RLIMIT_FSIZE=0` (chặn ghi đĩa), `RLIMIT_CORE=0`, tách biệt biến môi trường nhạy cảm, giới hạn stdout/stderr 256KB và bộ đếm thời gian cứng (`SIGKILL`).
3. **Lớp 3 — Container Sandbox Production (`docker/Dockerfile.sandbox`)**: Khi chạy trên VPS riêng, khuyến nghị bật chạy từng test case qua container `--network=none --read-only --cap-drop=ALL --pids-limit=32 --memory=256m --cpus=1 --user=65534:65534`.

**Rủi ro còn lại cần lưu ý**:
- Ở chế độ chạy trực tiếp bằng tiến trình `python3` trên host (không có Docker lồng nhau hoặc `isolate`/`nsjail`), lớp AST + `setrlimit` ngăn tốt các lỗi vô ý, vòng lặp vô hạn, tràn RAM và các lời gọi hệ thống phổ biến, nhưng không thay thế hoàn toàn cơ chế cô lập nhân hệ điều hành (Linux namespaces, seccomp-bpf, cgroups v2).
- Khi tổ chức kỳ thi công khai hoặc quy mô lớn, nên chạy mỗi worker trong **Docker Sandbox** hoặc sử dụng **`isolate` (IOI)** / **`nsjail`** trên máy chủ Linux chuyên biệt tách khỏi máy chủ web.

## 4. Gợi ý Mở rộng Sau MVP (Phase 2)
- **Đa ngôn ngữ (C++, Java, PyPy)**: Bổ sung bước biên dịch riêng trong container sandbox và ánh xạ lệnh chạy theo trường `language`.
- **Trình chấm tùy biến (Special Judge / Checker)**: Cho phép giáo viên tải file `checker.py` hoặc sử dụng thư viện `testlib` cho bài toán nhiều đáp án đúng hoặc sai số số thực (`1e-6`).
- **Phát hiện đạo văn code**: Chuẩn hóa AST Python và tính độ tương đồng (Winnowing / Moss) giữa các bài AC trong cùng kỳ thi.
- **Đóng băng bảng xếp hạng (ICPC Freeze) & Virtual Contest**: Ẩn cập nhật bảng xếp hạng trong 60 phút cuối giải đấu chính thức.
