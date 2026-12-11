---
title: IV Engineering Standard — Backend (NestJS)
version: 1.0.0-draft
applies_to: NestJS API
---
# IV Engineering Standard — Backend (NestJS)

> ใช้คู่กับ [common.md](common.md) ข้อในไฟล์นี้ขึ้นต้นด้วย `B-`
> ทุกข้อ MUST ทำได้ด้วย baseline stack (app server + DB 1 ตัว) ไม่ต้องเพิ่ม infra

## 1. Security

### 1.1 Input validation
- `B-SEC-01` **MUST** validate ทุก input จากภายนอก (body, query, params, header) ด้วย DTO + `class-validator` หรือ zod
- `B-SEC-02` **MUST** เปิด `ValidationPipe` แบบ global พร้อม `whitelist` และ `forbidNonWhitelisted`
- `B-SEC-03` **MUST** ห้ามต่อ string เป็น SQL ใช้ Prisma/TypeORM query builder หรือ parameterized query เท่านั้น (`$queryRawUnsafe` / `query(\`...${x}\`)` = ผิด)

```ts
// main.ts
app.useGlobalPipes(new ValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: true,
  transform: true,
}));
```

### 1.2 HTTP hardening
- `B-SEC-04` **MUST** ใช้ `helmet`
- `B-SEC-05` **MUST** กำหนด CORS แบบระบุ origin ห้าม `*` บน staging/production

### 1.3 Rate limiting
- `B-SEC-06` **MUST** มี rate limit ที่ endpoint login, OTP, forgot password และ public API ด้วย `@nestjs/throttler` (เก็บใน memory ไม่ต้องมี Redis)
- `B-SEC-07` **SHOULD** ค่าเริ่มต้น: public 100 req/นาที/IP, auth 5 req/นาที/IP
- **MAY** ถ้ารันหลาย instance ใช้ storage ของ throttler ที่เก็บใน DB เดิม หรือยอมรับว่า limit นับแยกต่อ instance
- *Optional (ถ้าลูกค้ามี):* AWS WAF / Cloudflare

### 1.4 Authentication & authorization
- `B-SEC-08` **MUST** ตรวจสิทธิ์ที่ backend ทุก endpoint (guard) endpoint ที่ public ต้องติด decorator ชัดเจน เช่น `@Public()`
- `B-SEC-09` **MUST** ตรวจ ownership ของ resource (กัน IDOR) เช่น user A เปิด `/orders/:id` ของ user B ไม่ได้ ให้ query ด้วย `where: { id, ownerId }` ไม่ใช่ดึงมาก่อนแล้วค่อยเช็ก
- `B-SEC-10` **MUST** access token อายุสั้น (≤ 15 นาที) + refresh token; ฝั่ง web ส่งเป็น `httpOnly`, `secure`, `sameSite` cookie
- `B-SEC-11` **MUST** hash password ด้วย bcrypt (cost ≥ 10) หรือ argon2
- `B-SEC-12` **MUST** ห้ามส่ง field อ่อนไหว (password hash, token, internal id ที่ไม่จำเป็น) ใน response ใช้ response DTO / serializer เลือก field

---

## 2. Performance

### 2.1 API budget
| ประเภท | p95 | p99 |
|---|---|---|
| Read (GET ทั่วไป) | ≤ 300 ms | ≤ 800 ms |
| Write (POST/PUT) | ≤ 500 ms | ≤ 1,500 ms |
| Report / export | ทำเป็น async job ถ้า > 5 วินาที | – |

- `B-PERF-01` **MUST** วัด p95 ได้จริงจาก log (`durationMs`) หรือ metric
- `B-PERF-02` **SHOULD** งานที่เกิน 5 วินาทีทำแบบ async ด้วย **job table ใน DB เดิม** + worker ใน app (`@nestjs/schedule` poll, ล็อกแถวด้วย `SELECT … FOR UPDATE SKIP LOCKED`) แล้วให้ client poll สถานะ
- *Optional (ถ้าลูกค้ามี):* SQS / Redis + BullMQ

```ts
// jobs table: id, type, payload, status(pending|running|done|failed), attempts, run_after
@Cron('*/10 * * * * *')
async processJobs() {
  const job = await this.repo.claimNext(); // FOR UPDATE SKIP LOCKED
  if (!job) return;
  try { await this.handlers[job.type](job.payload); await this.repo.done(job.id); }
  catch (e) { await this.repo.fail(job.id, e); } // retry ตาม attempts
}
```

### 2.2 Database
- `B-DB-01` **MUST** ห้าม N+1 query (query ใน loop) ใช้ `include` / `join` / `IN (...)` หรือ batch (DataLoader)
- `B-DB-02` **MUST** ทุก list endpoint มี pagination และ `limit` สูงสุด (เช่น 100)
- `B-DB-03` **MUST** มี index สำหรับ column ที่ใช้ `WHERE`, `ORDER BY`, foreign key
- `B-DB-04` **MUST** งานที่เขียนหลายตารางให้อยู่ใน transaction เดียว
- `B-DB-05` **SHOULD** ใช้ cursor pagination กับตารางที่โตเร็ว
- `B-DB-06` **SHOULD** select เฉพาะ column ที่ใช้ ไม่ดึงทั้งแถวเมื่อไม่จำเป็น

```ts
@Get()
findAll(@Query() q: PaginationDto) {        // page, limit (max 100)
  return this.service.findAll({ skip: (q.page - 1) * q.limit, take: q.limit });
}
```

### 2.3 Caching
- **MAY** cache master data ใน memory ของ app (`@nestjs/cache-manager` ค่าเริ่มต้น in-memory) พร้อม TTL ชัดเจน
- *Optional (ถ้าลูกค้ามี):* Redis, CDN

---

## 3. Observability

### 3.1 Logging
- `B-OBS-01` **MUST** log เป็น JSON (pino / `nestjs-pino`) ห้าม `console.log`
- `B-OBS-02` **MUST** ทุก request มี `requestId` (รับจาก header `x-request-id` หรือสร้างใหม่) และส่งกลับใน response header
- `B-OBS-03` **MUST** redact ข้อมูลอ่อนไหวใน log (ดู `C-DATA-02`)
- `B-OBS-04` **SHOULD** field มาตรฐาน: `timestamp`, `level`, `requestId`, `userId`, `method`, `path`, `statusCode`, `durationMs`

```ts
const logger = pino({
  redact: ['req.headers.authorization', 'req.headers.cookie', '*.password', '*.idCard', '*.phone'],
});
```

| Level | ใช้เมื่อ |
|---|---|
| error | ระบบทำงานผิด ต้องมีคนดู |
| warn | ผิดปกติแต่ระบบยังไปต่อได้ |
| info | เหตุการณ์ธุรกิจสำคัญ, request log |
| debug | ปิดใน production |

### 3.2 Health check
- `B-OBS-05` **MUST** มี `GET /health` (liveness) และ `GET /health/ready` (readiness ตรวจ DB และ dependency ที่ใช้จริง) ด้วย `@nestjs/terminus`
- `B-OBS-06` **SHOULD** ให้ load balancer / container / process manager ใช้ health check นี้ ถ้า host รองรับ

### 3.3 Alerting
- `B-OBS-07` **MUST** มีคนรู้เมื่อระบบล่ม อย่างน้อยหนึ่งทาง โดยไม่ต้องเพิ่ม service เสียเงิน:
  - uptime check ฟรียิง `/health` (UptimeRobot / Better Stack free tier หรือ cron บน server เดิม) แจ้งเข้า LINE / Slack / email
  - global exception filter แจ้ง error 5xx เข้า LINE / Slack webhook แบบ throttle (ไม่เกิน 1 ครั้ง/นาทีต่อ error code)
- `B-OBS-08` **MUST** ระบุผู้รับแจ้งเตือนในเอกสารโปรเจกต์
- *Optional (ถ้าลูกค้ามี):* CloudWatch alarm, Sentry / APM

---

## 4. Reliability

### 4.1 Errors
- `B-REL-01` **MUST** มี global exception filter ตัวเดียว แปลง error ทุกชนิดเป็น format มาตรฐาน
- `B-REL-02` **MUST** ห้ามส่ง stack trace หรือข้อความ DB error ไปถึง client ใน production
- `B-REL-03` **MUST** ทุก error ใช้ format เดียวกัน และ `code` เป็น UPPER_SNAKE_CASE คงที่
- `B-REL-04` **SHOULD** รวม error code ของโปรเจกต์ไว้ไฟล์เดียว (เช่น `error-codes.ts`)
- `B-REL-05` **MUST** ห้าม catch แล้วกลืน error เงียบ ๆ ต้อง log หรือ throw ต่อ

```json
{
  "statusCode": 400,
  "code": "ORDER_NOT_FOUND",
  "message": "ไม่พบคำสั่งซื้อ",
  "details": [{ "field": "orderId", "reason": "not found" }],
  "requestId": "a1b2",
  "timestamp": "2026-12-10T10:00:00Z"
}
```

### 4.2 Timeout & retry
- `B-REL-06` **MUST** ทุก call ไป external service มี timeout (ค่าเริ่มต้น 10 วินาที)
- `B-REL-07` **SHOULD** retry เฉพาะ error ชั่วคราว (network, 429, 5xx) แบบ exponential backoff สูงสุด 3 ครั้ง
- `B-REL-08` **MUST** retry เฉพาะ operation ที่ idempotent หรือมี idempotency key (เช่น การจ่ายเงิน)

### 4.3 Database migration
- `B-REL-09` **MUST** เปลี่ยน schema ผ่าน migration file เท่านั้น ห้ามแก้ DB มือบน staging/production และห้ามใช้ `synchronize: true` นอก local
- `B-REL-10` **MUST** ทุก migration มีแผน rollback (down migration หรือเขียนวิธีย้อนใน PR)
- `B-REL-11` **SHOULD** เปลี่ยน schema แบบ backward-compatible (expand → migrate data → contract)

### 4.4 Graceful shutdown
- `B-REL-12` **SHOULD** เปิด `app.enableShutdownHooks()`

---

## 5. Maintainability

### 5.1 Structure
```
src/
├─ modules/
│  └─ order/
│     ├─ order.controller.ts
│     ├─ order.service.ts
│     ├─ order.repository.ts
│     ├─ dto/
│     └─ order.module.ts
├─ common/        # filters, guards, interceptors, decorators
├─ config/        # env schema + config module
└─ main.ts
```
- `B-MNT-01` **MUST** แยกตาม feature module ไม่แยกตามประเภทไฟล์
- `B-MNT-02` **MUST** controller บาง ไม่มี business logic และไม่เรียก ORM ตรง
- `B-MNT-03` **MUST** อ่าน config ผ่าน config module ที่ validate แล้ว ไม่อ่าน `process.env` กระจายในโค้ด

### 5.2 Testing
| ระดับ | เป้า |
|---|---|
| Unit test (service / business logic) | **MUST** coverage ≥ 70% (`B-TEST-01`) |
| Integration / e2e (API หลัก) | **SHOULD** ครอบ happy path ของทุก module (`B-TEST-02`) |

### 5.3 API documentation
- `B-DOC-01` **MUST** API มี Swagger / OpenAPI ที่ generate จากโค้ด endpoint ใหม่ต้องมี `@ApiTags`, response type และ error ที่เป็นไปได้

---

## 6. Data
- `B-DATA-01` **MUST** production มี backup DB อัตโนมัติรายวัน เก็บอย่างน้อย 7 วัน (SHOULD 30 วัน) ใช้ automated backup ที่ลูกค้ามี หรือ `pg_dump` / `mysqldump` ด้วย cron เก็บไว้นอกเครื่อง DB ถ้าเป็นหน้าที่ลูกค้า ต้องเขียนไว้ใน SOW
- `B-DATA-02` **MUST** ทดสอบ restore อย่างน้อยปีละครั้ง และบันทึกผล
- `B-DATA-03` **MUST** ทุกตารางธุรกิจมี `created_at`, `updated_at`, `created_by`, `updated_by`
- `B-DATA-04` **SHOULD** ข้อมูลธุรกิจใช้ soft delete (`deleted_at`) และ query ปกติกรองออกอัตโนมัติ
- `B-DATA-05` **MUST** ข้อมูลส่วนบุคคลที่ต้องลบตามคำขอ ต้องลบจริงหรือ anonymize ได้
- `B-DATA-06` **SHOULD** encrypt at rest ด้วยความสามารถที่ DB / storage ของลูกค้ามี
- `B-DATA-07` **SHOULD** ข้อมูลอ่อนไหวพิเศษ (เลขบัตร, ข้อมูลสุขภาพ) encrypt ระดับ column (Node `crypto` AES-256-GCM, key อยู่ใน env)
- `B-DATA-08` **SHOULD** กำหนด RPO / RTO ในเอกสารโปรเจกต์ (ค่าเริ่มต้น RPO ≤ 24 ชม., RTO ≤ 4 ชม.)
