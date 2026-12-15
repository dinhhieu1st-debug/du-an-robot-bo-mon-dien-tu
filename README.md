# Dự án Robot Bộ môn Điện tử — ROBO 2026

> Mô phỏng 3D cuộc thi robot tự hành logistics giữa hai đội, dùng chung một vùng hàng và bảy kho nhận hàng C1–C7.

## Mục lục

- [Tổng quan cuộc thi](#tổng-quan-cuộc-thi)
- [Sơ đồ sân và vị trí kho](#sơ-đồ-sân-và-vị-trí-kho)
- [Hàng hóa](#hàng-hóa)
- [Cách tính điểm](#cách-tính-điểm)
- [Vật cản và Retry](#vật-cản-và-retry)
- [Kết thúc trận và phân định thắng thua](#kết-thúc-trận-và-phân-định-thắng-thua)
- [Chạy mô phỏng](#chạy-mô-phỏng)

## Tổng quan cuộc thi

- Hai robot tự hành, Đội A và Đội B, tranh tài đồng thời.
- Thời lượng mặc định của trận đấu là **5 phút (300 giây)**.
- Hai đội dùng chung khu vực lấy hàng và cùng giao hàng vào hệ thống bảy kho.
- Mỗi robot chỉ được mang **một kiện hàng trong một lượt**.
- Robot lấy kiện trong vùng hàng trung tâm và phải giao vào đúng kho có màu tương ứng.
- Đội A xuất phát ở phía dưới bên trái sân; Đội B xuất phát ở phía dưới bên phải. Khi Retry, robot trở về đúng vị trí xuất phát của đội mình.

## Sơ đồ sân và vị trí kho

![Sơ đồ sân ROBO 2026](SAN_ROBO2026.svg)

| Mã kho | Màu hàng | Vị trí trên sân | Điểm cơ bản |
|---|---|---|---:|
| **C1** | Cam | Chính giữa cạnh trên | 10 |
| **C2** | Đỏ | Góc trên bên trái | 15 |
| **C3** | Vàng | Góc trên bên phải | 15 |
| **C4** | Xanh lá | Chính giữa cạnh phải | 10 |
| **C5** | Xanh dương | Góc dưới bên phải | 15 |
| **C6** | Hồng | Chính giữa cạnh trái | 10 |
| **C7** | Tím | Góc dưới bên trái | 15 |

## Hàng hóa

Vùng hàng nằm ở trung tâm sân và có tổng cộng **32 kiện hợp lệ**:

- **C1:** 2 kiện màu cam. Hai kiện cam luôn được đặt gần chính giữa vùng hàng.
- **C2–C7:** mỗi kho có 5 kiện cùng màu với kho, tổng cộng 30 kiện. Vị trí các kiện này được xáo trộn ngẫu nhiên trong vùng hàng khi tạo trận.
- Robot chỉ có thể giữ tối đa một kiện tại một thời điểm. Sau khi giao hoặc Retry, robot mới tiếp tục lượt lấy hàng kế tiếp.

## Cách tính điểm

### Giao đúng kho

- Giao kiện C1, C4 hoặc C6 vào đúng kho: **+10 điểm**.
- Giao kiện C2, C3, C5 hoặc C7 vào đúng kho: **+15 điểm**.
- Trong **30 giây cuối của trận**, điểm giao đúng được nhân đôi (**Golden Rush ×2**): tương ứng +20 hoặc +30 điểm.

### Giao sai kho

- Giao kiện vào kho sai màu được **0 điểm** cho lượt giao đó.
- Kiện giao sai được đưa trở lại vùng hàng để các robot có thể tiếp tục tranh lấy.

## Vật cản và Retry

- Sân có thể được bố trí vật cản. Robot cần tự hành nhận biết, tránh vật cản và tránh robot đối phương.
- Nếu robot bị kẹt liên tục quá **5 giây**, lượt Retry được kích hoạt.
- Khi Retry, kiện robot đang mang (nếu có) được trả về vùng hàng; robot được đưa về vị trí xuất phát ban đầu của đội.
- Mỗi đội có tối đa **5 lần Retry** trong một trận. Mỗi lần Retry trừ **10 điểm**.
- Khi đã dùng đủ 5 lần, đội không còn lượt Retry để sử dụng.

## Kết thúc trận và phân định thắng thua

Trận kết thúc khi hết 5 phút, hoặc kết thúc sớm nếu một đội giao đúng ít nhất một kiện vào **từng kho C1–C7**. Đội hoàn thành điều kiện này đầu tiên giành **chiến thắng tuyệt đối**.

Nếu hết giờ mà chưa có đội chiến thắng tuyệt đối, đội có tổng điểm cao hơn thắng. Nếu hai đội bằng điểm, lần lượt xét:

1. Đội giao đúng nhiều kiện hơn.
2. Đội có tổng điểm Retry cao hơn (chịu ít điểm trừ do Retry hơn).
3. Đội giao kiện đúng cuối cùng sớm hơn.

## Chạy mô phỏng

Cần cài Node.js để chạy ứng dụng. Tại thư mục dự án, dùng:

```bash
npm install
npm run dev
```

Vite sẽ hiển thị địa chỉ cục bộ trong terminal. Để tạo bản build triển khai:

```bash
npm run build
```

## Tài liệu và tài sản

- [Luật thi đấu](LUAT_CHOI.md)
- [Sơ đồ sân SVG](SAN_ROBO2026.svg)
- Tài liệu tham khảo và bảng vật tư: `ROBO2026_THE_LE_THI_DAU.pdf`, `BOM_ROBO2026.xlsx`
