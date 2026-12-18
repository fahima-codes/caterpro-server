import { Request, Response, Router } from "express";
import Stripe from "stripe";
import { collections } from "../config/db";
import { env } from "../config/env";
import { requireAuth, requireRole } from "../middleware/auth";
import { AppError } from "../middleware/error";
import { TransactionDoc } from "../types";
import { parseObjectId } from "../utils/validation";

const router = Router();

function getStripe(): Stripe {
  if (!env.stripeSecretKey || env.stripeSecretKey.includes("your_stripe")) {
    throw new AppError(
      "Stripe payment gateway is not configured on the server. Set STRIPE_SECRET_KEY in .env.",
      503
    );
  }
  return new Stripe(env.stripeSecretKey);
}

function generateTransactionId(): string {
  const rand = Math.random().toString(36).substring(2, 7).toUpperCase();
  return `TXN-${Date.now().toString(36).toUpperCase()}-${rand}`;
}

async function finalizePaidSession(session: Stripe.Checkout.Session) {
  const bookingId = session.metadata?.bookingId;
  const transactionId = session.metadata?.transactionId;
  if (!bookingId || session.payment_status !== "paid") {
    return null;
  }

  const bookingObjId = parseObjectId(bookingId, "booking ID");
  const now = new Date();

  const updatedBooking = await collections().bookings.findOneAndUpdate(
    { _id: bookingObjId, paymentStatus: { $ne: "Paid" }, status: "Completed" },
    {
      $set: {
        paymentStatus: "Paid",
        updatedAt: now,
      },
    },
    { returnDocument: "after" }
  );

  if (transactionId) {
    await collections().transactions.updateOne(
      { transactionId },
      {
        $set: {
          status: "Paid",
          stripePaymentIntentId:
            typeof session.payment_intent === "string"
              ? session.payment_intent
              : session.payment_intent?.id,
          paidAt: now,
          updatedAt: now,
        },
      }
    );
  } else {
    await collections().transactions.updateOne(
      { stripeSessionId: session.id },
      {
        $set: {
          status: "Paid",
          stripePaymentIntentId:
            typeof session.payment_intent === "string"
              ? session.payment_intent
              : session.payment_intent?.id,
          paidAt: now,
          updatedAt: now,
        },
      }
    );
  }

  return updatedBooking || collections().bookings.findOne({ _id: bookingObjId });
}

// Stripe Webhook (mounted with raw body parser in app.ts)
export async function stripeWebhookHandler(req: Request, res: Response) {
  try {
    const stripe = getStripe();
    const sig = req.headers["stripe-signature"];

    let event: Stripe.Event;
    if (env.stripeWebhookSecret && !env.stripeWebhookSecret.includes("your_stripe") && sig) {
      event = stripe.webhooks.constructEvent(req.body, sig, env.stripeWebhookSecret);
    } else {
      throw new AppError("Webhook signature verification failed or secret not configured", 400);
    }

    if (event.type === "checkout.session.completed") {
      const session = event.data.object as Stripe.Checkout.Session;
      await finalizePaidSession(session);
    } else if (event.type === "checkout.session.expired") {
      const session = event.data.object as Stripe.Checkout.Session;
      await collections().transactions.updateOne(
        { stripeSessionId: session.id, status: "Pending" },
        { $set: { status: "Failed", updatedAt: new Date() } }
      );
    }

    res.json({ received: true });
  } catch (err) {
    console.error("Stripe webhook error:", err);
    res.status(400).json({
      success: false,
      message: err instanceof Error ? err.message : "Webhook error",
    });
  }
}

// Customer: initiate Stripe checkout session strictly for Completed & unpaid bookings
router.post("/create-checkout-session", requireAuth, async (req, res, next) => {
  try {
    const bookingId = String(req.body?.bookingId || "");
    const _id = parseObjectId(bookingId, "booking ID");

    const booking = await collections().bookings.findOne({ _id });
    if (!booking) {
      throw new AppError("Booking not found", 404);
    }

    if (booking.customerId !== req.user!.id) {
      throw new AppError("You can only pay for your own bookings", 403);
    }

    if (booking.status !== "Completed") {
      throw new AppError(
        "Payment is only available after the catering service is marked Completed",
        400
      );
    }

    if (booking.paymentStatus === "Paid") {
      throw new AppError("This booking has already been paid", 400);
    }

    const existingPaid = await collections().transactions.findOne({
      bookingId: _id.toString(),
      status: "Paid",
    });
    if (existingPaid) {
      throw new AppError("Duplicate payment blocked: a completed transaction already exists", 409);
    }

    // Re-verify authoritative amount from booking's server-locked pricePerPerson * guestCount
    const authoritativeAmount = booking.pricePerPerson * booking.guestCount;
    const stripe = getStripe();
    const transactionId = generateTransactionId();
    const originUrl = env.clientUrls[0] || "http://localhost:3000";

    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      payment_method_types: ["card"],
      customer_email: booking.customerEmail,
      line_items: [
        {
          price_data: {
            currency: "bdt",
            product_data: {
              name: `${booking.packageName} (${booking.bookingCode})`,
              description: `${booking.guestCount} guests × ${booking.pricePerPerson} BDT/person — ${booking.businessName}`,
            },
            unit_amount: Math.round(authoritativeAmount * 100),
          },
          quantity: 1,
        },
      ],
      metadata: {
        bookingId: _id.toString(),
        bookingCode: booking.bookingCode,
        transactionId,
        customerId: booking.customerId,
        managerId: booking.managerId,
      },
      success_url: `${originUrl}/dashboard/customer/bookings/${_id.toString()}?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${originUrl}/dashboard/customer/bookings/${_id.toString()}?payment=cancelled`,
    });

    const now = new Date();
    const txDoc: TransactionDoc = {
      transactionId,
      bookingId: _id.toString(),
      bookingCode: booking.bookingCode,
      customerId: booking.customerId,
      customerName: booking.customerName,
      customerEmail: booking.customerEmail,
      managerId: booking.managerId,
      businessName: booking.businessName,
      amount: authoritativeAmount,
      currency: "BDT",
      paymentMethod: "Stripe",
      stripeSessionId: session.id,
      status: "Pending",
      createdAt: now,
      updatedAt: now,
    };

    await collections().transactions.insertOne(txDoc);

    res.json({
      success: true,
      data: {
        url: session.url,
        sessionId: session.id,
        transactionId,
      },
    });
  } catch (err) {
    next(err);
  }
});

// Customer: verify completed Stripe checkout session on return
router.post("/verify-session", requireAuth, async (req, res, next) => {
  try {
    const sessionId = String(req.body?.sessionId || "").trim();
    if (!sessionId) {
      throw new AppError("Stripe sessionId is required", 400);
    }

    const stripe = getStripe();
    const session = await stripe.checkout.sessions.retrieve(sessionId);

    if (session.metadata?.customerId && session.metadata.customerId !== req.user!.id) {
      throw new AppError("Session does not belong to the authenticated customer", 403);
    }

    if (session.payment_status !== "paid") {
      return res.json({
        success: false,
        paid: false,
        message: "Payment is not completed yet",
      });
    }

    const booking = await finalizePaidSession(session);
    const transaction = await collections().transactions.findOne({
      stripeSessionId: session.id,
    });

    return res.json({
      success: true,
      paid: true,
      message: "Payment verified and booking marked as Paid",
      data: { booking, transaction },
    });
  } catch (err) {
    next(err);
  }
});

// Customer: payment history
router.get("/customer", requireAuth, async (req, res, next) => {
  try {
    const transactions = await collections()
      .transactions.find({ customerId: req.user!.id })
      .sort({ createdAt: -1 })
      .toArray();
    res.json({ success: true, data: transactions });
  } catch (err) {
    next(err);
  }
});

// Manager: payment & revenue records for manager's bookings + awaiting payment bookings
router.get("/manager", requireAuth, requireRole("manager"), async (req, res, next) => {
  try {
    const [transactions, awaitingPayment] = await Promise.all([
      collections()
        .transactions.find({ managerId: req.user!.id })
        .sort({ createdAt: -1 })
        .toArray(),
      collections()
        .bookings.find({
          managerId: req.user!.id,
          status: "Completed",
          paymentStatus: { $ne: "Paid" },
        })
        .sort({ updatedAt: -1 })
        .toArray(),
    ]);

    const totalRevenueReceived = transactions
      .filter((t) => t.status === "Paid")
      .reduce((sum, t) => sum + t.amount, 0);

    const pendingPaymentAmount = awaitingPayment.reduce((sum, b) => sum + b.totalAmount, 0);

    res.json({
      success: true,
      data: {
        transactions,
        awaitingPayment,
        totalRevenueReceived,
        pendingPaymentAmount,
        successfulCount: transactions.filter((t) => t.status === "Paid").length,
      },
    });
  } catch (err) {
    next(err);
  }
});

// Admin: all transactions across the platform
router.get("/admin", requireAuth, requireRole("admin"), async (req, res, next) => {
  try {
    const status = typeof req.query.status === "string" ? req.query.status : "";
    const filter: Record<string, unknown> = {};
    if (status && status !== "all") {
      filter.status = status;
    }

    const [transactions, awaitingPaymentBookings] = await Promise.all([
      collections().transactions.find(filter).sort({ createdAt: -1 }).toArray(),
      collections()
        .bookings.find({ status: "Completed", paymentStatus: { $ne: "Paid" } })
        .sort({ updatedAt: -1 })
        .toArray(),
    ]);

    res.json({
      success: true,
      data: {
        transactions,
        awaitingPaymentBookings,
      },
    });
  } catch (err) {
    next(err);
  }
});

export default router;
