const { sendBookingConfirmation } = require('../services/emailService');

exports.sendConfirmationEmail = async (req, res) => {
  try {
    await sendBookingConfirmation(req.body);
    res.json({ success: true });
  } catch (error) {
    console.error('Failed to send confirmation email:', error);
    res.status(500).json({ error: 'Failed to send confirmation email' });
  }
};