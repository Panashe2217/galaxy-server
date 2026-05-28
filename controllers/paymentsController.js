const paynowService = require('../services/paynowService');

exports.initiatePayment = async (req, res) => {
  try {
    const { amount, email, booking_id } = req.body;
    
    const paymentResponse = await paynowService.initiatePayment(
      amount,
      email,  
      booking_id
    );

    res.json(paymentResponse);
  } catch (error) {
    console.error('Payment initiation error:', error);
    res.status(500).json({ 
      success: false,
      error: error.message || 'Payment initiation failed'
    });
  }
};

exports.initiatePaymentMobile = async (req, res) => {
  try {
    const { amount, phone, method = 'ecocash', booking_id, booking_reference, email = '' } = req.body;

    if (!amount || !phone || !booking_id || !booking_reference) {
      return res.status(400).json({
        success: false,
        error: 'Missing required fields: amount, phone, booking_id, booking_reference',
      });
    }

    const paymentResponse = await paynowService.initiateMobilePayment(
      amount,
      phone,
      method,
      booking_id,
      booking_reference,
      email
    );

    res.json(paymentResponse);
  } catch (error) {
    console.error('Mobile payment initiation error:', error);
    res.status(500).json({
      success: false,
      error: error.message || 'Mobile payment initiation failed',
    });
  }
};


exports.handleWebhook = async (req, res) => {
  try {
    await paynowService.handleWebhook(req, res);
  } catch (error) {
    console.error('Webhook error:', error);
    res.status(500).send('Webhook processing failed');
  }
};


exports.checkPaymentStatus = async (req, res) => {
  try {
    const { reference } = req.params;
    const status = await paynowService.checkPaymentStatus(reference);
    res.json(status);
  } catch (error) {
    console.error('Status check error:', error);
    res.status(500).json({ error: 'Status check failed' });
  }
};