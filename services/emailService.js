const nodemailer = require('nodemailer');
require('dotenv').config();

// Create transporter
const transporter = nodemailer.createTransport({
  service: 'gmail',
  auth: {
    user: process.env.EMAIL_USER,
    pass: process.env.EMAIL_PASSWORD
  }
});

// Add verbose logging for transporter events
transporter.verify(function(error, success) {
  if (error) {
    console.error('❌ Transporter verification failed:', error);
  } else {
    console.log('✅ Transporter is ready to send emails');
  }
});

const sendBookingConfirmation = async (bookingDetails) => {
  console.log('✉️ Attempting to send booking confirmation to:', bookingDetails.email);
  
  try {
    const mailOptions = {
      from: `Galaxy Coaches <${process.env.EMAIL_USER}>`,
      to: bookingDetails.email,
      subject: `Booking Confirmation - ${bookingDetails.bookingReference}`,
html: `
  <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; background: #f4f4f4; padding: 20px;">
    <div style="background: #fff; border-radius: 10px; overflow: hidden; box-shadow: 0 4px 8px rgba(0,0,0,0.1);">
      
      <!-- Logo & Header -->
      <div style="background: #2c3e50; color: #fff; padding: 20px; text-align: center;">
        <img src="https://www.galaxycoaches.co.zw/logo.png" alt="Galaxy Coaches Logo" style="max-width: 150px; margin-bottom: 10px;">
        <p style="margin: 5px 0 0;">Booking Confirmation</p>
      </div>
      
      <!-- Ticket Body -->
      <div style="padding: 20px;">
        <p>Dear <strong>${bookingDetails.passengerName}</strong>,</p>
        <p>Thank you for booking with Galaxy Coaches. Here are your trip details:</p>

        <div style="border: 2px dashed #2c3e50; border-radius: 10px; padding: 15px; margin: 20px 0; background: #fefefe;">
          <h2 style="margin-top: 0; font-size: 18px; color: #2c3e50;">Booking Reference #${bookingDetails.bookingReference}</h2>
          
          <table style="width: 100%; border-collapse: collapse; font-size: 14px; color: #333;">
            <tr>
              <td><strong>Passenger Name:</strong></td>
              <td>${bookingDetails.passengerName}</td>
            </tr>
            <tr>
              <td><strong>Route:</strong></td>
              <td>${bookingDetails.fromLocation} → ${bookingDetails.toLocation}</td>
            </tr>
            <tr>
              <td><strong>Travel Date:</strong></td>
              <td>${new Date(bookingDetails.travelDate).toLocaleDateString()}</td>
            </tr>
            <tr>
              <td><strong>Departure Time:</strong></td>
              <td>${bookingDetails.departureTime}</td>
            </tr>
            <tr>
              <td><strong>Bus Reg:</strong></td>
              <td>${bookingDetails.busPlate}</td>
            </tr>
            <tr>
              <td><strong>Seat Number(s):</strong></td>
              <td>${bookingDetails.seatNumbers}</td>
            </tr>
            <tr>
              <td><strong>Total Amount:</strong></td>
              <td>$${bookingDetails.totalAmount}</td>
            </tr>
            <tr>
              <td><strong>Booking Status:</strong></td>
              <td>${bookingDetails.Status}</td>
            </tr>
          </table>
        </div>

        <p style="font-weight: bold;">Please arrive at least 30 minutes before departure.</p>
        <p>For inquiries, contact our customer service at ${process.env.CONTACT_PHONE}.</p>
      </div>

      <!-- Footer -->
      <div style="background: #f1f1f1; padding: 15px; text-align: center; font-size: 12px; color: #555;">
        <p>Thank you for choosing Galaxy Coaches!</p>
      </div>

    </div>
  </div>
`
    };

    console.log('📧 Email details:', {
      to: mailOptions.to,
      subject: mailOptions.subject,
      reference: bookingDetails.bookingReference
    });

    const info = await transporter.sendMail(mailOptions);
    
    console.log('✅ Email successfully sent:', {
      messageId: info.messageId,
      accepted: info.accepted,
      rejected: info.rejected,
      response: info.response
    });

    return { 
      success: true,
      messageId: info.messageId,
      timestamp: new Date().toISOString()
    };
    
  } catch (error) {
    console.error('❌ Email sending failed:', {
      error: error.message,
      stack: error.stack,
      recipient: bookingDetails.email,
      time: new Date().toISOString()
    });
    
    throw { 
      ...error,
      isEmailError: true,
      recipient: bookingDetails.email
    };
  }
};

module.exports = { 
  sendBookingConfirmation,
  transporter // Exporting for additional testing if needed
};