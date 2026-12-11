# QUIZVERSE — Product Requirements Document (PRD)

**Versi:** 1.1  
**Tanggal:** 10 Desember 2026  
**Status:** Revisi baseline produk untuk MVP  
**Tagline:** Beyond Quiz. Beyond Competition.

---

## Catatan Revisi v1.1

- Menghapus Audience Mode dari ruang lingkup QUIZVERSE.
- Menghapus Audience sebagai role pengguna tersendiri.
- Layar presentasi tetap tersedia sebagai tampilan yang dikendalikan Host untuk menampilkan soal, distribusi jawaban, leaderboard, dan podium; bukan mode partisipasi penonton.

## 1. Ringkasan Produk

QUIZVERSE adalah platform SaaS berbasis web untuk membuat, menjalankan, dan mengevaluasi kuis interaktif serta kompetisi real-time. Platform menggabungkan AI Quiz Studio, live game engine, smart reconnect, tournament engine, dan learning analytics.

QUIZVERSE ditujukan untuk pendidikan, perusahaan, komunitas, event organizer, instansi, dan kreator individu.

### Visi
Menjadi platform kuis interaktif yang menggabungkan kecerdasan buatan, kompetisi real-time, dan evaluasi pembelajaran dalam satu ekosistem.

### Pilar diferensiasi
1. **AI Quiz Studio:** pembuatan soal dari topik, dokumen, dan bank soal.
2. **Smart Reconnect:** peserta dapat kembali ke sesi tanpa kehilangan progres.
3. **Flexible Tournament:** qualification dan knockout dengan jumlah finalis yang dapat diatur.
4. **Learning Analytics:** hasil permainan menjadi insight pembelajaran.

## 2. Keputusan Produk yang Dikunci

| Area | Keputusan |
|---|---|
| Nama produk | QUIZVERSE |
| Platform | Web responsif |
| Target | All segments |
| Peserta | Guest; tanpa registrasi |
| Host | Akun wajib |
| Pembuat game | Host |
| Mode | Individual, Team, Tournament |
| Tournament | Qualification dan Knockout |
| Scoring | Ketepatan + bonus kecepatan |
| Jawaban | Pilihan warna atau A/B/C/D |
| AI | Topic, Document, Question Bank |
| Kapasitas target | 500 peserta per sesi |
| Backend | Supabase |
| Database | PostgreSQL |
| Frontend | React + TypeScript |
| Model bisnis | Freemium |

## 3. Target Pengguna dan Peran

| Role | Tanggung jawab |
|---|---|
| Super Admin | Mengelola platform, pengguna, paket, dan monitoring |
| Host | Membuat kuis, menjalankan game, dan mengelola turnamen |
| Co-Host | Fitur pengembangan berikutnya untuk membantu host |
| Guest Player | Bergabung dan bermain tanpa akun |

MVP mewajibkan Host dan Guest Player. Super Admin diperlukan untuk operasi platform; Co-Host dapat dikembangkan setelah MVP. Tidak ada role atau mode Audience.

## 4. Tujuan dan Non-Tujuan MVP

### Tujuan
- Host dapat membuat dan mengelola kuis.
- AI dapat menghasilkan draft soal dari tiga sumber.
- Game dapat dijalankan secara real-time untuk target 500 peserta.
- Guest dapat join dengan PIN/QR dan nickname.
- Progres peserta dapat dipulihkan setelah refresh atau koneksi terputus.
- Host dapat menjalankan individual, team, dan tournament.
- Hasil game dapat dianalisis dan diekspor sesuai paket.

### Bukan prioritas MVP
- Aplikasi native iOS/Android.
- Marketplace kuis publik.
- Adaptive learning kompleks.
- Integrasi LMS/HRIS tingkat lanjut.
- Sertifikasi otomatis.
- White-label multi-tenant penuh.

## 5. Modul Produk

### 5.1 Host Dashboard
- Ringkasan kuis, game, peserta, dan penggunaan AI.
- Navigasi ke My Quizzes, AI Studio, Question Bank, Live Games, Tournament, Reports, Subscription, Settings.
- Riwayat sesi dan status penggunaan paket.

### 5.2 Quiz Builder
- Membuat, mengedit, menggandakan, mengarsipkan, dan mempublikasikan kuis.
- Menambahkan pertanyaan, media, penjelasan, tingkat kesulitan, durasi, poin dasar, dan bonus kecepatan.
- Mendukung pilihan ganda dan true/false.
- Mendukung label A/B/C/D dan opsi warna.
- Validasi sebelum publikasi: opsi mencukupi dan tepat satu jawaban benar untuk single-answer.

### 5.3 AI Quiz Studio
Tiga metode:
- **Topic Generator:** tema, bahasa, jumlah soal, level kesulitan.
- **Document Generator:** PDF, DOCX, PPTX; ekstraksi materi dan pembuatan draft soal.
- **Question Bank:** memilih soal tersimpan, membuat variasi, atau menyusun kuis.

Pengaturan:
- 5–100 soal per permintaan (batas paket dapat lebih rendah).
- Easy, Medium, Hard, Expert.
- Indonesia dan Inggris.
- Multiple choice / true-false.
- Jumlah opsi 2–5.
- Durasi dan penilaian.

AI Quality Control:
- Relevansi terhadap sumber.
- Validitas kunci jawaban.
- Ambiguitas pilihan.
- Konsistensi penjelasan.
- Duplikasi.
- Kesesuaian tingkat kesulitan.

AI menghasilkan draft. Host wajib meninjau dan menyetujui sebelum digunakan.

### 5.4 Live Game Engine
- PIN unik dan QR Code.
- Waiting room dan nickname.
- Batas peserta sesuai paket.
- Timer per pertanyaan.
- Pilihan jawaban warna atau A/B/C/D.
- Urutan soal dan opsi fixed/random.
- Pause/resume.
- Leaderboard live dan final.
- Layar presentasi fullscreen.

### 5.5 Guest Join dan Identitas
- Peserta memasukkan PIN/scan QR dan nickname.
- Server membuat participant ID dan session token.
- Identitas berlaku dalam satu sesi game.
- Tidak perlu akun untuk bermain.
- Token disimpan secara aman; token mentah tidak disimpan di database.
- Game PIN bukan pengganti token sesi.

### 5.6 Smart Reconnect
- Mendeteksi koneksi terputus dan mencoba reconnect otomatis.
- Memvalidasi session token di server.
- Mengambil status game, pertanyaan aktif, status jawaban, dan skor.
- Jawaban yang telah diterima tidak dapat dihitung ulang.
- Peserta yang belum menjawab hanya dapat menjawab jika deadline belum lewat.
- Reconnect tidak menambah waktu.
- Game peserta lain tetap berjalan.
- Mendukung expiry/revocation token dan penggantian perangkat sesuai kebijakan host.

### 5.7 Scoring
Formula:

`Score = BasePoint + floor(MaxSpeedBonus × RemainingTime / TotalTime)`

Ketentuan:
- Jawaban benar mendapat base point dan bonus kecepatan.
- Jawaban salah/tidak dijawab mendapat 0 secara default.
- Timestamp dan deadline berasal dari server.
- Skor dihitung satu kali dalam transaksi server.
- Unique constraint mencegah jawaban ganda.

Contoh: base 1.000, bonus maksimum 500, timer 20 detik, jawaban pada detik ke-5 → skor 1.375.

### 5.8 Individual dan Team
Individual:
- Ranking individu, streak, histori, dan hasil.

Team:
- Tim dapat dibuat manual atau otomatis.
- Nama dan warna tim.
- Skor anggota dan skor tim.
- Metode agregasi dapat berupa total atau rata-rata; host memilih metode agar ukuran tim tidak memberi keunggulan yang tidak diinginkan.

### 5.9 Tournament Engine
Dua format:

**Qualification**
- Peserta mengikuti ronde.
- Ranking dihitung.
- Top N dipilih sesuai konfigurasi.
- Hasil advancement disimpan sebagai snapshot.

**Knockout**
- Peserta dibagi ke grup/bracket.
- Pemenang atau Top N tiap grup maju.
- Mendukung bye untuk jumlah peserta yang tidak genap.

Pengaturan:
- Jumlah ronde.
- Jumlah peserta yang lolos.
- Jumlah peserta per grup.
- Skor reset atau akumulasi.
- Tie-breaker.
- Shared rank jika semua kriteria seri.
- Pengumuman finalis dan podium.

Tie-breaker default:
1. Total skor.
2. Jumlah jawaban benar.
3. Total waktu menjawab paling rendah.
4. Pertanyaan tambahan atau shared rank sesuai aturan host.

### 5.10 Leaderboard dan Finalist Control
- Top 3, 5, 10, 20, All, atau custom N.
- Live ranking dan final ranking.
- Menampilkan/menyembunyikan leaderboard.
- Pengumuman podium bertahap.
- Jumlah finalis dapat diatur per ronde.

### 5.11 Analytics dan Reports
- Total peserta dan peserta aktif.
- Peserta disconnect/reconnect.
- Persentase jawaban benar.
- Soal paling sulit dan tingkat kesalahan.
- Rata-rata waktu menjawab.
- Skor individu/tim.
- Hasil per kategori materi.
- Export PDF/Excel sesuai paket.

## 6. Freemium dan Entitlement

Rancangan paket awal (angka perlu validasi pasar):

| Fitur | Free | Pro | Organization |
|---|---:|---:|---:|
| Peserta per game | 50 | 500 | 500+ sesuai kontrak |
| Topic AI | Kuota terbatas | Kuota lebih besar | Kuota organisasi |
| Document AI | Kuota terbatas | Kuota lebih besar | Kuota organisasi |
| Question Bank | Dasar | Lanjutan | Lanjutan |
| Tournament | Basic | Advanced | Advanced |
| Reports | Basic | Advanced | Advanced |
| Export | Terbatas | Ya | Ya |
| Branding | Quizverse | Custom | Custom |
| Organization admin | Tidak | Tidak | Ya |

Semua entitlement harus diperiksa di backend, bukan hanya frontend. Kuota dan batas paket harus dapat dikonfigurasi.

## 7. Functional Requirements

| ID | Requirement | Prioritas |
|---|---|---|
| FR-001 | Host authentication | Must |
| FR-002 | CRUD quiz dan pertanyaan | Must |
| FR-003 | AI Topic Generator | Must |
| FR-004 | AI Document Generator | Must |
| FR-005 | Question Bank | Must |
| FR-006 | PIN dan QR join | Must |
| FR-007 | Guest identity/session | Must |
| FR-008 | Live game individual | Must |
| FR-009 | Server-side scoring | Must |
| FR-010 | Smart reconnect/state recovery | Must |
| FR-011 | Custom leaderboard/finalist | Must |
| FR-012 | Team Battle | Must |
| FR-013 | Qualification tournament | Must |
| FR-014 | Knockout tournament | Must |
| FR-015 | Tie-breaker dan advancement | Must |
| FR-016 | Analytics dasar | Must |
| FR-017 | Export laporan | Should |
| FR-018 | Subscription dan usage metering | Should |
| FR-019 | Organization management | Later |
| FR-020 | Quiz marketplace | Later |

## 8. Non-Functional Requirements

| Kriteria | Target |
|---|---|
| Concurrent participants | 500 per game |
| Realtime event latency | p95 ≤ 1 detik pada lingkungan uji |
| Reconnect | Pemulihan otomatis untuk sesi valid |
| Answer integrity | Tidak ada jawaban/skor ganda |
| Availability | Disconnect satu peserta tidak menghentikan game |
| Security | RLS, server validation, rate limiting |
| Responsive | Desktop, tablet, mobile browser |
| Accessibility | Kontras memadai dan keyboard-friendly |
| Localization | Indonesia dan Inggris |

Target performa adalah sasaran pengujian, bukan jaminan sebelum load test pada infrastruktur produksi.

## 9. UX dan Halaman

### Host
- Login/Register
- Dashboard
- My Quizzes
- Quiz Editor
- AI Quiz Studio
- Question Bank
- Document Manager
- Game Setup
- Live Host Console
- Tournament Builder
- Reports
- Subscription
- Settings

### Player
- Join Game
- Nickname
- Waiting Room
- Question/Answer
- Answer Feedback
- Reconnect
- Result

### Host-Controlled Presentation Display
- Waiting Room Display
- Question Display
- Answer Distribution
- Leaderboard
- Finalist Announcement
- Podium

Catatan: layar presentasi merupakan output tampilan yang dikendalikan Host untuk kebutuhan sesi game. Fitur ini bukan Audience Mode dan tidak menyediakan voting, prediksi, atau partisipasi penonton terpisah.

### Admin
- User Management
- Game Monitoring
- AI Usage
- Subscription
- Configuration
- Audit Logs

## 10. Arsitektur Teknis

### Stack
- Frontend: React + TypeScript + Vite.
- UI: Tailwind CSS + shadcn/ui.
- Backend: Supabase.
- Database: PostgreSQL.
- Authentication: Supabase Auth untuk host.
- Realtime: Supabase Realtime Broadcast.
- Server functions: Supabase Edge Functions + PostgreSQL RPC.
- Storage: Supabase Storage.
- AI: provider-agnostic LLM service.

### Prinsip arsitektur
- PostgreSQL adalah sumber data utama.
- Server adalah otoritas game state, waktu, validasi jawaban, dan skor.
- Realtime digunakan untuk distribusi event, bukan sebagai sumber kebenaran.
- Guest tidak diberi akses langsung ke tabel sensitif.
- Jawaban benar tidak boleh dikirim sebelum reveal.
- Browser melakukan resynchronization setelah reconnect.

### Alur utama
1. Host membuat game melalui Edge Function.
2. Server membuat PIN dan game session.
3. Guest join melalui PIN; server membuat participant identity.
4. Host memulai game; server mengubah state dan mem-publish event.
5. Guest submit jawaban ke Edge Function.
6. Server memvalidasi deadline, opsi, kepemilikan pertanyaan, dan duplikasi.
7. PostgreSQL RPC menyimpan jawaban dan skor secara atomik.
8. Realtime mengirim hasil yang sesuai ke host/display/player.
9. Reconnect mengambil state terkini dari server.

## 11. Game State Machine

Status:
- `waiting`
- `countdown`
- `question`
- `reveal`
- `leaderboard`
- `paused`
- `finished`
- `cancelled`

Transisi hanya boleh dilakukan oleh perintah server yang tervalidasi. Setiap perubahan state mempunyai versi/sequence agar event lama tidak menimpa state baru.

## 12. Database Schema

Tabel inti:

| Tabel | Fungsi |
|---|---|
| profiles | Profil host |
| quizzes | Master kuis |
| questions | Pertanyaan |
| question_options | Opsi dan kunci jawaban |
| documents | Dokumen sumber |
| ai_generations | Riwayat AI |
| game_sessions | Sesi game |
| game_participants | Identitas guest |
| game_answers | Jawaban dan skor |
| game_events | Audit/event log |
| teams | Tim |
| tournaments | Master turnamen |
| tournament_rounds | Ronde |
| tournament_advancements | Snapshot peserta lolos |
| subscriptions | Paket dan status langganan |
| usage_records | Pemakaian kuota |

### Constraint penting
- `game_answers`: unique `(participant_id, question_id)`.
- Peserta terikat ke satu game session.
- `game_pin` unik.
- Token peserta disimpan sebagai hash.
- Skor hanya diubah oleh server.
- Opsi jawaban harus berasal dari pertanyaan yang benar.
- Pertanyaan harus menjadi bagian dari kuis yang digunakan game.
- Validasi publikasi memastikan jumlah opsi dan kunci jawaban benar.
- Advancement unik per peserta per ronde.

## 13. Row Level Security dan Authorization

Default deny.

- Host hanya CRUD kuis miliknya.
- Host hanya mengelola sesi dan turnamen miliknya.
- Guest tidak mendapat akses langsung ke tabel melalui anon key.
- Guest operations dilakukan melalui Edge Functions dengan token yang diverifikasi.
- `service_role` hanya di backend dan tidak pernah di browser.
- Jawaban benar, token hash, dan skor tidak dapat diubah oleh client.
- Storage bucket dokumen dan laporan bersifat private.
- Batasi grants SQL dan `EXECUTE` pada RPC.
- Gunakan audit log untuk tindakan host/admin.

RLS policy harus diuji untuk skenario lintas-host, anon, authenticated, dan akses langsung API.

## 14. Edge Functions dan API

| Function | Tanggung jawab |
|---|---|
| create-game | Membuat sesi dan PIN |
| join-game | Memvalidasi PIN, membuat guest |
| reconnect-player | Memverifikasi token dan memulihkan sesi |
| get-player-state | Mengirim state aman |
| start-game | Memulai game |
| next-question | Pergantian soal |
| submit-answer | Validasi dan scoring |
| pause-game | Pause |
| resume-game | Resume |
| get-leaderboard | Ranking |
| advance-round | Seleksi peserta |
| generate-quiz | AI topic/question bank |
| process-document | Ekstraksi dokumen |
| export-report | Export hasil |

Semua endpoint harus memvalidasi input, otorisasi, rate limit, dan status game.

## 15. Smart Reconnect Design

- Server menghasilkan token acak berentropi tinggi.
- Database menyimpan hash token, bukan token mentah.
- Token dikirim melalui mekanisme session yang aman (preferensi: cookie Secure, HttpOnly, SameSite melalui endpoint session khusus).
- Token memiliki expiry dan mekanisme revocation/rotation.
- Reconnect memvalidasi token, status game, participant, dan sesi perangkat.
- State dipulihkan dari database.
- Reconnect tidak mengubah deadline soal.
- Pengiriman ulang jawaban ditangani secara idempotent.

## 16. Realtime dan Kapasitas

Channel logis:
- Host channel: status peserta, statistik jawaban, event, leaderboard.
- Player channel: game started, pertanyaan, timer, pause, finish.
- Presentation display channel (host-controlled): pertanyaan, distribusi jawaban, leaderboard, podium.

Strategi:
- Broadcast event penting saja.
- Hindari mengirim full leaderboard pada setiap jawaban.
- Gunakan deadline server untuk timer.
- Gunakan batching/periodic leaderboard updates jika diperlukan.
- Pantau koneksi, throughput, database contention, dan p95 latency.

Jika Supabase Realtime tidak memenuhi target saat load test, tambahkan dedicated Node.js/WebSocket game gateway. Keputusan ini berdasarkan hasil pengukuran, bukan asumsi.

## 17. Security dan Anti-Cheating

- Server-side scoring.
- Rate limiting join/submit.
- PIN bukan kredensial.
- Token aman dan dapat dicabut.
- Validasi opsi dan relasi question/quiz/session.
- Idempotency dan unique constraint.
- Audit log host.
- Pembatasan upload dan pemeriksaan file.
- Tidak mengekspos answer key.
- Tab-switch hanya sinyal, bukan bukti otomatis kecurangan.

## 18. Storage

| Bucket | Akses | Isi |
|---|---|---|
| quiz-media | Private | Media soal |
| quiz-documents | Private | PDF/DOCX/PPTX |
| quiz-avatars | Public atau signed | Avatar |
| quiz-reports | Private | Laporan |

Validasi ukuran, MIME type, ekstensi, dan keamanan file. Gunakan signed URL untuk aset privat.

## 19. Analytics dan Product Metrics

Metrik produk:
- Host aktif.
- Game dibuat dan diselesaikan.
- Peserta unik.
- AI generation success rate.
- Free-to-Pro conversion.
- Host retention.

Metrik teknis:
- Concurrent participants.
- Join success rate.
- Reconnect success rate.
- p95 realtime latency.
- Duplicate answer/score count.
- Edge Function error rate.
- Database query latency.

Target kualitas:
- 500 peserta dalam satu sesi uji.
- 0 duplicate scoring.
- 0 kehilangan jawaban yang telah dikonfirmasi server.
- p95 event latency ≤ 1 detik dalam skenario uji yang ditetapkan.
- Reconnect berhasil untuk sesi/token valid.

## 20. Roadmap MVP

| Tahap | Deliverable |
|---|---|
| 1. Foundation | React, Supabase, auth, schema, RLS |
| 2. Quiz Management | Quiz builder, question bank |
| 3. AI Studio | Topic, document, question bank |
| 4. Game Engine | PIN, guest, individual, scoring |
| 5. Reliability | Reconnect, state recovery, idempotency |
| 6. Competition | Team, qualification, knockout |
| 7. Analytics | Reports, export, usage metering |
| 8. Release Candidate | Load, security, regression testing |

Estimasi perencanaan awal: 7–12 minggu untuk tim kecil berpengalaman, dengan risiko utama pada realtime, dokumen AI, dan pengujian beban.

## 21. Acceptance Criteria

| Skenario | Kriteria lulus |
|---|---|
| 500 peserta join | Bergabung sesuai kapasitas paket |
| 500 peserta submit | Jawaban tervalidasi dan tidak duplikat |
| Browser refresh | Sesi dan skor pulih |
| Koneksi terputus | Game peserta lain tetap berjalan |
| Reconnect setelah deadline | Tidak memperoleh tambahan waktu |
| Host pause/resume | Semua client sinkron |
| Top N finalist | Jumlah sesuai aturan dan tie-breaker |
| Knockout | Bracket dan advancement konsisten |
| AI generation | Draft valid dan dapat diedit |
| Document processing | Materi berhasil diekstrak dan diproses |
| Export | Data sesuai hasil game |
| Security | Guest tidak dapat membaca answer key atau mengubah skor |

## 22. Risiko dan Mitigasi

| Risiko | Mitigasi |
|---|---|
| Realtime overload | Load test, batching, gateway alternatif |
| Jawaban ganda | Unique constraint dan transaksi atomik |
| State tidak sinkron | State versioning dan resync |
| AI menghasilkan soal salah | AI QC dan approval host |
| Dokumen berbahaya | Validasi file dan private storage |
| Manipulasi skor | Server-authoritative scoring |
| Penyalahgunaan guest join | Rate limit dan PIN expiry |
| Biaya AI membengkak | Quota, metering, provider abstraction |

## 23. Definition of Done

MVP dianggap siap dirilis ketika:
1. Semua fitur Must Have berfungsi.
2. Migration dapat dijalankan pada environment bersih.
3. RLS dan authorization lulus pengujian.
4. Guest reconnect berfungsi.
5. Scoring idempotent dan server-authoritative.
6. Qualification dan knockout lulus pengujian.
7. Load test 500 peserta memenuhi kriteria.
8. Monitoring dan error logging tersedia.
9. Dokumentasi deployment dan environment tersedia.

---

**Dokumen ini menjadi baseline PRD QUIZVERSE 1.1.** Detail implementasi API, migration SQL final, dan policy RLS harus diperlakukan sebagai artefak teknis tersendiri yang mengikuti requirement di atas.
