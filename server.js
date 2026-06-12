const express = require('express');
const cors = require('cors');
const { createClient } = require('@supabase/supabase-js');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3000;

// Supabase client
const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_ANON_KEY
);

app.use(cors());
app.use(express.json());
app.use(express.static('../frontend'));

// ─── RUTAS ────────────────────────────────────────────────────────────────────

// GET /api/services — lista de servicios
app.get('/api/services', async (req, res) => {
  const { data, error } = await supabase
    .from('services')
    .select('*')
    .order('id');

  if (error) return res.status(500).json({ error: error.message });
  res.json(data);
});

// GET /api/available-slots?date=YYYY-MM-DD — horas libres de un día
app.get('/api/available-slots', async (req, res) => {
  const { date } = req.query;
  if (!date) return res.status(400).json({ error: 'Falta el parámetro date' });

  // Franjas horarias de la peluquería (9:00 – 19:00 cada 30 min)
  const allSlots = [];
  for (let h = 9; h < 19; h++) {
    allSlots.push(`${String(h).padStart(2, '0')}:00`);
    allSlots.push(`${String(h).padStart(2, '0')}:30`);
  }

  // Horas ya reservadas ese día
  const { data: booked, error } = await supabase
    .from('appointments')
    .select('time')
    .eq('date', date)
    .neq('status', 'cancelled');

  if (error) return res.status(500).json({ error: error.message });

  const bookedTimes = booked.map(b => b.time.slice(0, 5));
  const available = allSlots.filter(s => !bookedTimes.includes(s));
  res.json(available);
});

// POST /api/appointments — crear reserva
app.post('/api/appointments', async (req, res) => {
  const { name, phone, email, service_id, date, time, notes } = req.body;

  if (!name || !phone || !service_id || !date || !time) {
    return res.status(400).json({ error: 'Faltan campos obligatorios' });
  }

  // Verificar que la hora sigue libre
  const { data: conflict } = await supabase
    .from('appointments')
    .select('id')
    .eq('date', date)
    .eq('time', time)
    .neq('status', 'cancelled')
    .single();

  if (conflict) return res.status(409).json({ error: 'Esa hora ya está reservada' });

  const { data, error } = await supabase
    .from('appointments')
    .insert([{ name, phone, email, service_id, date, time, notes, status: 'confirmed' }])
    .select()
    .single();

  if (error) return res.status(500).json({ error: error.message });
  res.status(201).json({ message: 'Cita reservada con éxito', appointment: data });
});

// GET /api/appointments — panel admin (todas las citas)
app.get('/api/appointments', async (req, res) => {
  const { date } = req.query;
  let query = supabase
    .from('appointments')
    .select('*, services(name, price, duration_min)')
    .order('date', { ascending: true })
    .order('time', { ascending: true });

  if (date) query = query.eq('date', date);

  const { data, error } = await query;
  if (error) return res.status(500).json({ error: error.message });
  res.json(data);
});

// PATCH /api/appointments/:id/cancel — cancelar cita
app.patch('/api/appointments/:id/cancel', async (req, res) => {
  const { id } = req.params;
  const { data, error } = await supabase
    .from('appointments')
    .update({ status: 'cancelled' })
    .eq('id', id)
    .select()
    .single();

  if (error) return res.status(500).json({ error: error.message });
  res.json({ message: 'Cita cancelada', appointment: data });
});

app.listen(PORT, () => console.log(`Servidor escuchando en el puerto ${PORT}`));
