# English 8.0 — lịch học tiếng Anh mỗi sáng

Mục tiêu: IELTS 8.0 ở cả 4 kỹ năng. Mỗi sáng thứ Hai–thứ Sáu lúc 05:00, một agent Claude chạy trên
cloud: chấm bài bạn đã nộp, rồi tạo bài học của ngày hôm đó và đẩy lên GitHub.

## Mỗi buổi học (07:30)

1. Lấy bài mới:
   ```bash
   ./sync.sh
   ```
2. Mở `index.html` bằng **Chrome** (nhấn đúp file hoặc kéo vào Chrome).
3. Học bài hôm nay, bấm **Nộp bài**. Bài làm được lưu vào `answers/<id>.json`.
4. Đẩy bài làm lên để agent chấm vào sáng mai:
   ```bash
   ./sync.sh
   ```

Nhận xét và band sẽ hiện ở đầu trang bài học (và ở trang **Tiến độ**) sau lần chạy 05:00 kế tiếp.

## Cài đặt một lần

- Trên trang bài học, bấm **Kết nối thư mục** và chọn thư mục `english` này. Chrome có thể hỏi lại
  quyền mỗi lần mở — chỉ cần bấm đồng ý.
- Lần đầu làm bài Nói, Chrome sẽ hỏi quyền dùng micro — chọn Cho phép.
- **Chấm bài Nói từ ghi âm thật (đã cài trên máy này):** `brew install whisper-cpp ffmpeg` và model
  `~/.cache/whisper/ggml-small.en.bin` (tải từ huggingface.co/ggerganov/whisper.cpp). Mỗi câu trả lời
  được ghi âm thật; khi nộp bài, file ghi âm lưu ở `recordings/` (**không bao giờ đẩy lên GitHub**).
  `./sync.sh` chạy Whisper trên máy bạn và chỉ đẩy lên transcript + số đo (tốc độ nói, số lần ngừng,
  từ đệm, từ phát âm chưa rõ) ở `answers/speech/`. Thiếu Whisper thì bài vẫn được chấm theo transcript
  của Chrome.
- Nếu không kết nối thư mục, nút Nộp bài sẽ tải file `.json` về — chép file đó vào `answers/`.

## Lịch học

| | Tuần 1 | Tuần 2 |
|---|---|---|
| T2 | Nghe | Nghe |
| T3 | Đọc | Đọc |
| T4 | Viết | Viết |
| T5 | Nói | Đánh giá phần 1: Nghe + Đọc |
| T6 | Kỹ năng yếu nhất | Đánh giá phần 2: Viết + Nói |

Sửa lịch trong `data/plan.js`. Đánh giá đầu vào: cả 2 phần ngày 06/12 (Nghe + Đọc, rồi Viết + Nói); bài học thường bắt đầu từ 07/12.

## Cho người phát triển

- `AGENT.md` — hướng dẫn cho agent chạy hằng ngày. `docs/schema.md` — định dạng dữ liệu.
- `npm test` — kiểm thử logic lịch, chấm điểm và các script.
