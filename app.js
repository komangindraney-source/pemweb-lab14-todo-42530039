require('dotenv').config();
const path = require('path');
const express = require('express');
const db = require('./config/database');

const app = express();
const PORT = process.env.PORT || 3000;

const ALLOWED_CATEGORIES = ['Kuliah', 'Praktikum', 'Proyek UAS', 'Pribadi'];
const ALLOWED_PRIORITIES = ['Tinggi', 'Sedang', 'Rendah'];

const SORT_MAP = {
  newest: 'is_done ASC, created_at DESC, id DESC',
  priority: "is_done ASC, FIELD(priority, 'Tinggi', 'Sedang', 'Rendah') ASC, created_at DESC",
  due_date: 'is_done ASC, due_date IS NULL ASC, due_date ASC, id DESC'
};

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const parseValidId = (rawId) => {
  const id = Number(rawId);
  return Number.isInteger(id) && id > 0 ? id : null;
};

const normalizeDate = (rawDate) => {
  if (rawDate === null || rawDate === undefined || String(rawDate).trim() === '') return null;
  const str = String(rawDate).trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(str) ? str : undefined;
};

const getTaskSummary = async () => {
  const [rows] = await db.execute(
    `SELECT
       COUNT(*) AS total,
       COALESCE(SUM(CASE WHEN is_done = 1 THEN 1 ELSE 0 END), 0) AS done
     FROM tasks`
  );
  const total = Number(rows[0].total);
  const done = Number(rows[0].done);
  return { total, active: total - done, done };
};

app.get('/api/tasks', async (req, res) => {
  const q = (req.query.q || '').trim();
  const status = (req.query.status || 'all').toLowerCase();
  const sortKey = (req.query.sort || 'newest').toLowerCase();
  const orderBy = SORT_MAP[sortKey] || SORT_MAP.newest;

  const conditions = [];
  const params = [];

  if (q) {
    conditions.push('(title LIKE ? OR category LIKE ?)');
    params.push(`%${q}%`, `%${q}%`);
  }
  if (status === 'active') {
    conditions.push('is_done = ?');
    params.push(0);
  } else if (status === 'done') {
    conditions.push('is_done = ?');
    params.push(1);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const sql = `SELECT id, title, category, priority, due_date, is_done, created_at FROM tasks ${whereClause} ORDER BY ${orderBy}`;

  try {
    const [rows] = await db.execute(sql, params);
    const summary = await getTaskSummary();
    return res.status(200).json({ sukses: true, pesan: 'Daftar tugas berhasil dimuat.', total: rows.length, summary, data: rows });
  } catch (err) {
    console.error('GET /api/tasks error:', err);
    return res.status(500).json({ sukses: false, pesan: 'Gagal memuat data tugas dari server.' });
  }
});

app.delete('/api/tasks/completed/all', async (req, res) => {
  try {
    const [result] = await db.execute('DELETE FROM tasks WHERE is_done = 1');
    return res.status(200).json({ sukses: true, pesan: `${result.affectedRows} tugas selesai berhasil dihapus.`, deletedCount: result.affectedRows });
  } catch (err) {
    console.error('DELETE /api/tasks/completed/all error:', err);
    return res.status(500).json({ sukses: false, pesan: 'Gagal menghapus tugas yang sudah selesai.' });
  }
});

app.get('/api/tasks/:id', async (req, res) => {
  const id = parseValidId(req.params.id);
  if (!id) return res.status(400).json({ sukses: false, pesan: 'ID tugas tidak valid.' });

  try {
    const [rows] = await db.execute('SELECT id, title, category, priority, due_date, is_done, created_at FROM tasks WHERE id = ?', [id]);
    if (rows.length === 0) return res.status(404).json({ sukses: false, pesan: `Tugas dengan ID ${id} tidak ditemukan.` });
    return res.status(200).json({ sukses: true, data: rows[0] });
  } catch (err) {
    console.error('GET /api/tasks/:id error:', err);
    return res.status(500).json({ sukses: false, pesan: 'Gagal mengambil detail tugas.' });
  }
});

app.post('/api/tasks', async (req, res) => {
  const title = typeof req.body.title === 'string' ? req.body.title.trim() : '';
  const category = req.body.category || 'Kuliah';
  const priority = req.body.priority || 'Sedang';
  const dueDate = normalizeDate(req.body.due_date);

  if (title.length < 3 || title.length > 150) return res.status(400).json({ sukses: false, pesan: 'Judul tugas wajib diisi (3-150 karakter).' });
  if (!ALLOWED_CATEGORIES.includes(category)) return res.status(400).json({ sukses: false, pesan: 'Kategori tidak valid.' });
  if (!ALLOWED_PRIORITIES.includes(priority)) return res.status(400).json({ sukses: false, pesan: 'Prioritas tidak valid.' });
  if (dueDate === undefined) return res.status(400).json({ sukses: false, pesan: 'Format tenggat waktu harus YYYY-MM-DD.' });

  try {
    const [insertResult] = await db.execute(
      'INSERT INTO tasks (title, category, priority, due_date) VALUES (?, ?, ?, ?)',
      [title, category, priority, dueDate]
    );
    const [rows] = await db.execute('SELECT id, title, category, priority, due_date, is_done, created_at FROM tasks WHERE id = ?', [insertResult.insertId]);
    return res.status(201).json({ sukses: true, pesan: 'Tugas baru berhasil ditambahkan.', data: rows[0] });
  } catch (err) {
    console.error('POST /api/tasks error:', err);
    return res.status(500).json({ sukses: false, pesan: 'Gagal menyimpan tugas baru ke basis data.' });
  }
});

app.put('/api/tasks/:id', async (req, res) => {
  const id = parseValidId(req.params.id);
  if (!id) return res.status(400).json({ sukses: false, pesan: 'ID tugas tidak valid.' });

  try {
    const [existingRows] = await db.execute('SELECT * FROM tasks WHERE id = ?', [id]);
    if (existingRows.length === 0) return res.status(404).json({ sukses: false, pesan: `Tugas dengan ID ${id} tidak ditemukan.` });

    const current = existingRows[0];
    const title = req.body.title !== undefined ? String(req.body.title).trim() : current.title;
    const category = req.body.category !== undefined ? req.body.category : current.category;
    const priority = req.body.priority !== undefined ? req.body.priority : current.priority;
    const dueDate = req.body.due_date !== undefined ? normalizeDate(req.body.due_date) : current.due_date;
    const isDone = req.body.is_done !== undefined ? (req.body.is_done ? 1 : 0) : current.is_done;

    if (title.length < 3 || title.length > 150) return res.status(400).json({ sukses: false, pesan: 'Judul tugas wajib 3-150 karakter.' });
    if (!ALLOWED_CATEGORIES.includes(category) || !ALLOWED_PRIORITIES.includes(priority)) return res.status(400).json({ sukses: false, pesan: 'Kategori atau prioritas tidak valid.' });
    if (dueDate === undefined) return res.status(400).json({ sukses: false, pesan: 'Format tenggat waktu harus YYYY-MM-DD.' });

    await db.execute(
      'UPDATE tasks SET title = ?, category = ?, priority = ?, due_date = ?, is_done = ? WHERE id = ?',
      [title, category, priority, dueDate, isDone, id]
    );
    const [updatedRows] = await db.execute('SELECT id, title, category, priority, due_date, is_done, created_at FROM tasks WHERE id = ?', [id]);
    return res.status(200).json({ sukses: true, pesan: 'Tugas berhasil diperbarui.', data: updatedRows[0] });
  } catch (err) {
    console.error('PUT /api/tasks/:id error:', err);
    return res.status(500).json({ sukses: false, pesan: 'Gagal memperbarui data tugas.' });
  }
});

app.delete('/api/tasks/:id', async (req, res) => {
  const id = parseValidId(req.params.id);
  if (!id) return res.status(400).json({ sukses: false, pesan: 'ID tugas tidak valid.' });

  try {
    const [result] = await db.execute('DELETE FROM tasks WHERE id = ?', [id]);
    if (result.affectedRows === 0) return res.status(404).json({ sukses: false, pesan: `Tugas dengan ID ${id} tidak ditemukan.` });
    return res.status(200).json({ sukses: true, pesan: 'Tugas berhasil dihapus.' });
  } catch (err) {
    console.error('DELETE /api/tasks/:id error:', err);
    return res.status(500).json({ sukses: false, pesan: 'Gagal menghapus tugas.' });
  }
});

app.use((err, req, res, next) => {
  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({ sukses: false, pesan: 'Format JSON pada request body tidak valid.' });
  }
  return next(err);
});

app.use('/api', (req, res) => {
  return res.status(404).json({ sukses: false, pesan: 'Endpoint API tidak ditemukan.' });
});

app.listen(PORT, () => {
  console.log(`Server TaskFlow API aktif pada http://localhost:${PORT}`);
});
