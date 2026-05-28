require('dotenv').config();
const express = require('express');
const cors = require('cors');
const paymentRoutes = require('./routes/paymentRoutes');
const omariRoutes = require('./routes/omariRoutes');

const app = express();

app.get('/', (req, res) => {
  res.json({ 
    message: 'Galaxy Server is running!',
    status: 'online',
    time: new Date().toISOString()
  });
});

app.get('/test', (req, res) => {
  res.json({ success: true, message: 'Server is working!' });
});

// ✅ Apply CORS globally — allow local dev + production domains
app.use(cors({
  origin: [
    'http://localhost:5173',
    'http://localhost:5174',
    'https://galaxy-coaches.vercel.app',
    'https://galaxycoaches.co.zw',
    'https://www.galaxycoaches.co.zw',
  ],
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  optionsSuccessStatus: 200
}));


// ✅ Global JSON parser
app.use(express.json());

// ✅ Webhook route (uses urlencoded, but still has CORS)
app.use('/api/payments/webhook',
  express.urlencoded({ extended: false }),
  paymentRoutes
);

// ✅ Other payment routes
app.use('/api/payments', paymentRoutes);

// ✅ O'mari payment routes (separate from Paynow)
app.use('/api/omari', omariRoutes);

const PORT = process.env.PORT || 5050;
app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
