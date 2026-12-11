## สรุปการเปลี่ยนแปลง
<!-- ทำอะไร เพราะอะไร ลิงก์ ticket -->

## วิธีทดสอบ
<!-- ขั้นตอนที่ reviewer ทำซ้ำได้ -->

## AI review summary
<!--
รัน iv-review ก่อนเปิด PR แล้ววางผลทั้งก้อนที่นี่
- Claude Code: /iv-review
- Cursor: /iv-review
- Copilot (VS Code): /iv-review
- Kiro: พิมพ์ #iv-review ในแชท
- Codex: $iv-review หรือ "run iv-review"
pre-push บังคับให้รีวิวก่อน push อยู่แล้ว ผลล่าสุดอยู่ที่ .iv/last-review.md ก๊อปมาวางได้เลย
ถ้า push ด้วย IV_SKIP_AI=1 ให้เขียน "SKIPPED: <เหตุผล>" แล้วรัน iv-review ให้เสร็จก่อน merge
PR ที่ไม่มีส่วนนี้ หรือยังมี MUST ค้าง จะไม่ถูก review
-->

## Component ใหม่ (frontend)
<!-- ทุก component ที่สร้างใหม่: ชื่อ, ชั้น (primitive / shared / feature), ค้นของเดิมแล้วเจออะไร, ทำไมใช้ / เพิ่ม variant ของเดิมไม่ได้ หรือ "ไม่มี" (F-DS-07, F-DS-10) -->

## ข้อยกเว้น (SHOULD ที่ไม่ได้ทำ / MUST ที่มี ADR)
<!-- SHOULD: Rule ID + เหตุผล · MUST: Rule ID + เลข ADR ที่ accepted แล้ว (เช่น B-SEC-06 → ADR-012) · หรือ "ไม่มี"
ห้ามเขียนเหตุผลไว้ใน comment ในโค้ด (C-EXC-01) -->

## Checklist
- [ ] ผ่าน pre-push (lint, typecheck, test, rule checks) ใน local
- [ ] รัน iv-review แล้ว ไม่มี MUST ค้าง
- [ ] มี / แก้ test สำหรับ logic ที่เปลี่ยน (C-TEST-01)
- [ ] Input ใหม่ทุกตัว validate (B-SEC-01 / F-SEC-09)
- [ ] Endpoint / Server Action ใหม่ตรวจสิทธิ์ + ownership (B-SEC-08, B-SEC-09, F-SEC-02)
- [ ] ไม่มี secret, ไม่มี console.log, ไม่ log ข้อมูลส่วนบุคคล (C-SEC-01, C-MNT-04, C-DATA-02)
- [ ] Error ใช้ format มาตรฐาน + error code (B-REL-03 / F-REL-04)
- [ ] List มี pagination, ไม่มี N+1 (B-DB-01, B-DB-02)
- [ ] Migration มีแผน rollback (B-REL-10)
- [ ] ไม่มี comment แก้ตัว / TODO / eslint-disable / ts-ignore / skip test; ข้อยกเว้นอ้าง ADR ที่ accepted (C-EXC-01..03)
- [ ] ทุก action ที่เปลี่ยนข้อมูลมี confirm dialog 1 ชั้น บอก action + เป้าหมายชัด (F-REL-07)
- [ ] UI ใช้ primitive / shared + design token ไม่ hard-code สีหรือขนาด ไม่ craft component ซ้ำ (F-DS-04, F-DS-07, F-DS-08)
- [ ] อัปเดต Swagger / README / .env.example ถ้าเกี่ยว (B-DOC-01, C-DOC-02)
- [ ] PR ≤ 400 บรรทัด หรือระบุเหตุผล (C-GIT-05)
