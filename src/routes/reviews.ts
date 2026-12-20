import { Router } from "express";
import { collections } from "../config/db";
import { requireAuth } from "../middleware/auth";
import { AppError } from "../middleware/error";
import { createReviewSchema, parseObjectId } from "../utils/validation";

const router = Router();

// Public: recent customer testimonials / reviews
router.get("/", async (req, res, next) => {
  try {
    const limit = Math.min(20, Math.max(1, Number(req.query.limit) || 6));
    const reviews = await collections()
      .reviews.find({})
      .sort({ rating: -1, createdAt: -1 })
      .limit(limit)
      .toArray();
    res.json({ success: true, data: reviews });
  } catch (err) {
    next(err);
  }
});

// Customer: submit review after Completed & Paid booking
router.post("/", requireAuth, async (req, res, next) => {
  try {
    const parsed = createReviewSchema.parse(req.body);
    const bookingObjId = parseObjectId(parsed.bookingId, "booking ID");

    const booking = await collections().bookings.findOne({ _id: bookingObjId });
    if (!booking) {
      throw new AppError("Booking not found", 404);
    }

    if (booking.customerId !== req.user!.id) {
      throw new AppError("You can only review your own bookings", 403);
    }

    if (booking.status !== "Completed" || booking.paymentStatus !== "Paid") {
      throw new AppError(
        "Reviews can only be submitted after the event is Completed and Paid",
        400
      );
    }

    const existing = await collections().reviews.findOne({ bookingId: parsed.bookingId });
    if (existing) {
      throw new AppError("You have already submitted a review for this booking", 409);
    }

    const reviewDoc = {
      bookingId: parsed.bookingId,
      packageId: booking.packageId,
      packageName: booking.packageName,
      managerId: booking.managerId,
      customerId: req.user!.id,
      customerName: req.user!.name,
      customerImage: req.user!.image || undefined,
      rating: parsed.rating,
      comment: parsed.comment,
      createdAt: new Date(),
    };

    const result = await collections().reviews.insertOne(reviewDoc);
    res.status(201).json({
      success: true,
      message: "Thank you for your review!",
      data: { _id: result.insertedId, ...reviewDoc },
    });
  } catch (err) {
    next(err);
  }
});

// Customer: edit their own review for a Completed & Paid booking
router.patch("/:bookingId", requireAuth, async (req, res, next) => {
  try {
    const parsed = createReviewSchema.parse({
      ...req.body,
      bookingId: req.params.bookingId,
    });
    const bookingObjId = parseObjectId(parsed.bookingId, "booking ID");
    const booking = await collections().bookings.findOne({ _id: bookingObjId });

    if (!booking) {
      throw new AppError("Booking not found", 404);
    }

    if (booking.customerId !== req.user!.id) {
      throw new AppError("You can only edit reviews for your own bookings", 403);
    }

    if (booking.status !== "Completed" || booking.paymentStatus !== "Paid") {
      throw new AppError("Reviews can only be edited after the event is Completed and Paid", 400);
    }

    const result = await collections().reviews.updateOne(
      { bookingId: parsed.bookingId, customerId: req.user!.id },
      {
        $set: {
          rating: parsed.rating,
          comment: parsed.comment,
          updatedAt: new Date(),
        },
      }
    );

    if (result.matchedCount === 0) {
      throw new AppError("Review not found", 404);
    }

    res.json({
      success: true,
      message: "Review updated successfully",
    });
  } catch (err) {
    next(err);
  }
});

export default router;
