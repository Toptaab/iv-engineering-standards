# Architecture Decision Records

ที่เก็บข้อยกเว้นจากมาตรฐาน IV Engineering Standard และการตัดสินใจทางสถาปัตยกรรมของโปรเจกต์

- ตั้งชื่อ `ADR-NNN-<ชื่อสั้น>.md` (เลข 3 หลักขึ้นไป เรียงต่อกัน) คัดลอกจาก `ADR-000-template.md`
- สถานะ: `proposed` → `accepted` (Tech Lead อนุมัติใน PR) / `rejected` / `superseded`
- โค้ดที่ใช้ข้อยกเว้นอ้างเลข ADR ในบรรทัดนั้น เช่น `// eslint-disable-next-line no-console -- ADR-012` pre-push จะเช็กว่า ADR มีอยู่จริงและเป็น `accepted`
- AI ร่าง ADR สถานะ `proposed` ได้ แต่ห้ามเปลี่ยนเป็น `accepted` เอง (C-EXC-04)
