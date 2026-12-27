# TaskFlow - Full-Stack Todo List (Pertemuan 14)

## Cara Menjalankan
1. Pastikan MySQL aktif (XAMPP / Laragon) dan import `database.sql`.
2. Salin `.env.example` menjadi `.env` lalu sesuaikan kredensial MySQL.
3. Jalankan `npm install` lalu `npm run dev`.
4. Buka `http://localhost:3000`.

## Endpoint RESTful API
- `GET /api/tasks?q=&status=&sort=`
- `GET /api/tasks/:id`
- `POST /api/tasks`
- `PUT /api/tasks/:id`
- `DELETE /api/tasks/:id`
- `DELETE /api/tasks/completed/all`
