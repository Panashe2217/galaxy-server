const express = require('express');
const router = express.Router();
const paymentsController = require('../controllers/paymentsController');
const emailController = require('../controllers/emailController'); 

router.post('/initiate', paymentsController.initiatePayment);
router.post('/initiate-mobile', paymentsController.initiatePaymentMobile);
router.post('/webhook', paymentsController.handleWebhook);
router.get('/status/:reference', paymentsController.checkPaymentStatus);
router.post('/send-confirmation', emailController.sendConfirmationEmail);

module.exports = router;