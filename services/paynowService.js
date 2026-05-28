const { Paynow } = require("paynow");
const supabase = require('../config/supabaseClient');
const { sendBookingConfirmation } = require('../services/emailService');

class PaynowService {
  // constructor() {
  //   this.paynow = new Paynow(
  //     process.env.PAYNOW_INTEGRATION_ID,
  //     process.env.PAYNOW_INTEGRATION_KEY
  //   );

  // }

  async initiatePayment(amount, email, booking_id) {
    try {
      const resultUrl = `${process.env.BASE_URL}/api/payments/webhook`;
      const returnUrl = `${process.env.CLIENT_URL}/booking-confirmation/${booking_id}`;

      console.log("Using resultUrl:", resultUrl);
      console.log("Using returnUrl:", returnUrl);
      console.log(`Initiating payment for booking ${booking_id}, amount: ${amount}`);

      const paynow = new Paynow(
        process.env.PAYNOW_INTEGRATION_ID,
        process.env.PAYNOW_INTEGRATION_KEY,
        resultUrl,
        returnUrl
      );

      const payment = paynow.createPayment(String(booking_id), email);
      payment.add("Bus Ticket Booking", amount);

      const response = await paynow.send(payment);

      if (response.success) {
        await this.updateBookingWithPaymentInfo(
          booking_id,
          response.redirectUrl,
          response.pollUrl,
          null,
          returnUrl
        );

        return {
          success: true,
          redirectUrl: response.redirectUrl,
          pollUrl: response.pollUrl,
          isMobile: false,
          returnUrl,
        };
      } else {
        throw new Error(response.error || "Payment initiation failed");
      }
    } catch (error) {
      console.error("Payment initiation error:", error);
      throw error;
    }
  }

  // ── Mobile payment (EcoCash / OneMoney) via sendMobile ──────────────────────
  async initiateMobilePayment(amount, phone, method = 'ecocash', booking_id, booking_reference, email = '') {
    try {
      const resultUrl = `${process.env.BASE_URL}/api/payments/webhook`;
      const returnUrl = `${process.env.CLIENT_URL}/booking-confirmation/${booking_id}`;

      // Normalise phone to 07x format expected by Paynow
      const normalizedPhone = this.formatMobileNumber(phone);
      const validMethod = ['ecocash', 'onemoney'].includes(method.toLowerCase())
        ? method.toLowerCase()
        : 'ecocash';

      console.log(`Initiating ${validMethod} payment: ref=${booking_reference}, amount=${amount}, phone=${normalizedPhone}`);

      const paynow = new Paynow(
        process.env.PAYNOW_INTEGRATION_ID,
        process.env.PAYNOW_INTEGRATION_KEY,
        resultUrl,
        returnUrl
      );

      // Reference is the booking_reference so the webhook can look it up
      const payment = paynow.createPayment(String(booking_reference), email);
      payment.add('Bus Ticket Booking', amount);

      const response = await paynow.sendMobile(payment, normalizedPhone, validMethod);

      console.log('Paynow sendMobile response:', JSON.stringify(response));

      if (response.success) {
        // ✅ Persist poll_url immediately so the /status endpoint can poll Paynow
        // even if the webhook fires before the client updates the DB.
        await this.updateBookingWithPaymentInfo(
          booking_reference,
          null,
          response.pollUrl,
          null,
          returnUrl
        );

        return {
          success: true,
          pollUrl: response.pollUrl,
          instructions: response.instructions ||
            `A ${validMethod === 'onemoney' ? 'OneMoney' : 'EcoCash'} payment prompt has been sent to ${normalizedPhone}. Enter your PIN to approve.`,
        };
      } else {
        throw new Error(response.error || `${validMethod} payment initiation failed`);
      }
    } catch (error) {
      console.error('Mobile payment initiation error:', error);
      throw error;
    }
  }



async handleWebhook(req, res) {
  try {
    console.log("Webhook received raw body:", req.body);

    const payload = req.body;

    const reference = payload.reference || payload.transaction || payload.PaymentReference;
    const rawStatus = (payload.status || payload.Status || '').trim();
    const amount = payload.amount || payload.Amount;

    if (!reference) {
      console.error("No reference found in webhook payload:", payload);
      return res.status(400).json({ error: "Missing reference in webhook payload" });
    }

    console.log(`Webhook updating booking ${reference} → status: ${rawStatus}, amount: ${amount}`);

    // Case-insensitive comparison — Paynow sends 'Paid' but guard against variants
    if (rawStatus.toLowerCase() === 'paid') {
      // Update both payment_status and booking status → also sends confirmation email
      await this.completeSuccessfulPayment(reference);
    } else {
      // For cancelled / pending / failed — just update payment_status
      const { error } = await supabase
        .from("bookings")
        .update({
          payment_status: rawStatus.toLowerCase(),
          payment_amount: amount,
          updated_at: new Date().toISOString(),
        })
        .eq("booking_reference", reference);

      if (error) throw error;
    }

    res.status(200).send("OK");
  } catch (err) {
    console.error("Webhook processing error:", err);
    res.status(500).json({ error: "Webhook processing failed" });
  }
}





async processSuccessfulBooking(booking) {
  // Add any post-payment processing here
  // For example: send confirmation email, update seat reservations, etc.
  console.log(`Processing successful booking ${booking.booking_id}`);
}

  async checkPaymentStatus(reference) {
    try {
      // The client passes the UUID booking id (not booking_reference) to /status/:reference
      // Try lookup by UUID id first, fall back to booking_reference for legacy callers.
      let booking = null;

      // Attempt 1: look up by UUID primary key
      const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
      if (uuidPattern.test(reference)) {
        const { data, error } = await supabase
          .from('bookings')
          .select('poll_url, payment_status, booking_reference')
          .eq('id', reference)
          .single();
        if (!error) booking = data;
      }

      // Attempt 2: fall back to booking_reference (e.g. "ONBK8535")
      if (!booking) {
        const { data, error } = await supabase
          .from('bookings')
          .select('poll_url, payment_status, booking_reference')
          .eq('booking_reference', reference)
          .single();
        if (error) throw error;
        booking = data;
      }

      if (!booking) throw new Error(`Booking ${reference} not found`);

      // Already confirmed in DB — skip Paynow poll, return immediately
      if (booking.payment_status === 'paid') {
        return { paid: true, failed: false, status: 'paid' };
      }

      // If poll_url hasn't been written yet (race condition on first poll),
      // return a safe "still pending" response instead of crashing.
      if (!booking.poll_url) {
        console.log(`⏳ poll_url not yet set for booking ${reference}, returning pending`);
        return { paid: false, failed: false, status: 'Pending' };
      }

      return this.checkPaymentStatusDirect(booking.poll_url);
    } catch (error) {
      console.error('Status check error:', error);
      throw error;
    }
  }

  async checkPaymentStatusDirect(pollUrl) {
    try {
      const paynow = new Paynow(
        process.env.PAYNOW_INTEGRATION_ID,
        process.env.PAYNOW_INTEGRATION_KEY
      );

      console.log(`🔍 Polling Paynow: ${pollUrl}`);
      const result = await paynow.pollTransaction(pollUrl);
      console.log('📊 Poll result:', JSON.stringify(result));

      // The paynow package returns either paid() as a method or paid as a boolean
      // depending on the version — handle both forms safely.
      const rawStatus = (result.status || '').toLowerCase();
      const isPaid = typeof result.paid === 'function'
        ? result.paid()
        : (result.paid === true || rawStatus === 'paid');

      const isFailed = ['cancelled', 'failed', 'disputed'].includes(rawStatus);

      return {
        paid: isPaid,
        failed: isFailed,
        status: result.status || 'Unknown',
      };
    } catch (error) {
      console.error('Direct status check error:', error);
      throw error;
    }
  }


async updateBookingWithPaymentInfo(reference, redirectUrl, pollUrl, instructions, returnUrl) {
  const updateData = {
    payment_status: 'pending',
    poll_url: pollUrl,
    payment_instructions: instructions,
    updated_at: new Date().toISOString()
  };

  // Only update redirect_url if it exists (web payments)
  if (redirectUrl) {
    updateData.redirect_url = redirectUrl;
  }

  // Store the returnUrl for reference
  if (returnUrl) {
    updateData.return_url = returnUrl;
  }

  const { error } = await supabase
    .from('bookings')
    .update(updateData)
    .eq('booking_reference', reference);

  if (error) throw error;
}

async completeSuccessfulPayment(reference) {
  const { data: booking, error } = await supabase
    .from('bookings')
    .update({
      status: 'confirmed',
      payment_status: 'paid',
      payment_timestamp: new Date().toISOString(),
      updated_at: new Date().toISOString()
    })
    .eq('booking_reference', reference)
    .select(`
      id, passenger_name, passenger_email, 
      from_location, to_location, travel_date, departure_time, 
      bus_plate_number, seat_numbers, price, booking_reference, status, trip_id
    `)
    .single();

  if (error) throw error;

  // ✅ Defensive seat re-lock — seats are inserted at booking creation time, but
  // if the old webhook bug caused the cleanup job to delete them, we re-create them now.
  try {
    const { count } = await supabase
      .from('seat_bookings')
      .select('id', { count: 'exact', head: true })
      .eq('booking_id', booking.id);

    if (count === 0 && booking.seat_numbers && booking.trip_id) {
      console.log(`🔒 Re-locking seats for booking ${reference} (seat_bookings was empty after confirmation)`);

      // Look up the trip's UUID — seat_bookings uses uuid_id as trip_uuid
      const { data: trip } = await supabase
        .from('trips_new')
        .select('uuid_id')
        .eq('id', booking.trip_id)
        .single();

      if (trip?.uuid_id) {
        const seatNumbers = String(booking.seat_numbers)
          .split(',')
          .map(s => s.trim())
          .filter(Boolean);

        const seatRows = seatNumbers.map(seatNum => ({
          trip_uuid: trip.uuid_id,
          seat_number: seatNum,
          from_location: booking.from_location,
          to_location: booking.to_location,
          booking_id: booking.id,
          status: 'booked',
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        }));

        const { error: seatErr } = await supabase
          .from('seat_bookings')
          .insert(seatRows);

        if (seatErr) {
          console.error('❌ Seat re-lock failed:', seatErr);
        } else {
          console.log(`✅ Re-locked ${seatRows.length} seat(s) for booking ${reference}`);
        }
      }
    } else if (count > 0) {
      // Seats already exist — just ensure status is 'booked'
      await supabase
        .from('seat_bookings')
        .update({ status: 'booked', updated_at: new Date().toISOString() })
        .eq('booking_id', booking.id);
    }
  } catch (seatLockErr) {
    // Non-fatal — booking is already confirmed. Log and continue.
    console.error('⚠️ Non-fatal: seat re-lock check failed:', seatLockErr);
  }

  // ✅ Send confirmation email
  try {
    await sendBookingConfirmation({
      email: booking.passenger_email,
      passengerName: booking.passenger_name,
      bookingReference: booking.booking_reference,
      fromLocation: booking.from_location,
      toLocation: booking.to_location,
      travelDate: booking.travel_date,
      departureTime: booking.departure_time,
      busPlate: booking.bus_plate_number,
      seatNumbers: booking.seat_numbers,
      totalAmount: booking.price,
      Status: booking.status
    });
  } catch (emailError) {
    console.error("❌ Failed to send confirmation email:", emailError);
  }
}


  formatMobileNumber(phone) {
    // Convert to 077 format
    phone = phone.replace(/\D/g, ''); // Remove non-digits
    if (phone.startsWith('263')) {
      return '0' + phone.substring(3);
    } else if (phone.startsWith('+263')) {
      return '0' + phone.substring(4);
    } else if (phone.startsWith('0')) {
      return phone;
    }
    return phone; // fallback
  }
}

module.exports = new PaynowService();