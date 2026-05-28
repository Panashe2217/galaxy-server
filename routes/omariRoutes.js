const express = require('express');
const router = express.Router();
const omariController = require('../controllers/omariController');

// Add this test route at the very top
omariRoutes.get('/test', (req, res) => {
  res.json({ message: 'Omari routes are working!' });
});
// POST /api/omari/auth    — Step 1: initiate transaction, get OTP reference
router.post('/auth', omariController.auth);

// POST /api/omari/request — Step 2: submit OTP, complete payment
router.post('/request', omariController.request);

// POST /api/omari/query   — Step 3: verify/confirm transaction status
router.post('/query', omariController.query);

// POST /api/omari/void    — Cancel/reverse a transaction
router.post('/void', omariController.void);

module.exports = router;
