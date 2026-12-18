import { Router } from "express";
import { ObjectId } from "mongodb";
import { collections } from "../config/db";
import { requireAuth, requireRole } from "../middleware/auth";
import { AppError } from "../middleware/error";
import { BookingDoc, BookingStatus } from "../types";
import { createBookingSchema, parseObjectId } from "../utils/validation";

const router = Router();

const EVENT_PROGRESS_TRANSITIONS: Record<string, BookingStatus[]> = {
  Confirmed: ["Preparation"],
  Preparation: ["In Progress"],
  "In Progress": ["Completed"],
};

function generateBookingCode(): string {
  const rand = Math.random().toString(36).substring(2, 6).toUpperCase();
  const time = Date.now().toString(36).slice(-4).toUpperCase();
  return `CP-${time}${rand}`;
}

// Customer: submit booking request (server computes totalAmount strictly from DB price)
router.post("/", requireAuth, requireRole("customer", "admin", "manager"), async (req, res, next) => {
  try {
    const parsed = createBookingSchema.parse(req.body);
    const pkgId = parseObjectId(parsed.packageId, "package ID");

    const pkg = await collections().packages.findOne({
      _id: pkgId,
      isAvailable: true,
      isHiddenByAdmin: { $ne: true },
      isArchived: { $ne: true },
    });

    if (!pkg) {
      throw new AppError("Selected catering package is currently unavailable", 404);
    }

    if (pkg.managerId === req.user!.id) {
      throw new AppError("Managers cannot book their own catering packages", 400);
    }

    if (parsed.guestCount < pkg.minGuests) {
      throw new AppError(
        `This package requires at least ${pkg.minGuests} guests`,
        400
      );
    }

    // Server-side authoritative pricing calculation
    const totalAmount = pkg.pricePerPerson * parsed.guestCount;
    const now = new Date();

    const bookingDoc: BookingDoc = {
      bookingCode: generateBookingCode(),
      customerId: req.user!.id,
      customerName: req.user!.name,
      customerEmail: req.user!.email,
      customerPhone: parsed.customerPhone || "",
      managerId: pkg.managerId,
      businessName: pkg.businessName,
      packageId: pkg._id!.toString(),
      packageName: pkg.name,
      packageImage: pkg.images[0] || "",
      categoryName: pkg.categoryName,
      menuSnapshot: pkg.menuItems,
      pricePerPerson: pkg.pricePerPerson,
      guestCount: parsed.guestCount,
      totalAmount,
      eventType: parsed.eventType,
      eventDate: new Date(parsed.eventDate),
      eventLocation: parsed.eventLocation,
      specialInstructions: parsed.specialInstructions || "",
      status: "Pending",
      paymentStatus: "Pending",
      statusHistory: [
        {
          status: "Pending",
          updatedAt: now,
          updatedBy: req.user!.id,
          note: "Booking request submitted by customer",
        },
      ],
      createdAt: now,
      updatedAt: now,
    };

    const result = await collections().bookings.insertOne(bookingDoc);
    res.status(201).json({
      success: true,
      message: "Booking request submitted successfully",
      data: { _id: result.insertedId, ...bookingDoc },
    });
  } catch (err) {
    next(err);
  }
});

// Customer: list own bookings
router.get("/customer", requireAuth, async (req, res, next) => {
  try {
    const status = typeof req.query.status === "string" ? req.query.status : "";
    const filter: Record<string, unknown> = { customerId: req.user!.id };
    if (status && status !== "all") {
      filter.status = status;
    }

    const bookings = await collections()
      .bookings.find(filter)
      .sort({ createdAt: -1 })
      .toArray();
    res.json({ success: true, data: bookings });
  } catch (err) {
    next(err);
  }
});

// Manager: list bookings for manager's packages
router.get("/manager", requireAuth, requireRole("manager"), async (req, res, next) => {
  try {
    const status = typeof req.query.status === "string" ? req.query.status : "";
    const scope = typeof req.query.scope === "string" ? req.query.scope : "";

    const filter: Record<string, unknown> = { managerId: req.user!.id };
    if (status && status !== "all") {
      filter.status = status;
    } else if (scope === "events") {
      filter.status = { $in: ["Confirmed", "Preparation", "In Progress", "Completed"] };
    }

    const bookings = await collections()
      .bookings.find(filter)
      .sort({ eventDate: 1, createdAt: -1 })
      .toArray();
    res.json({ success: true, data: bookings });
  } catch (err) {
    next(err);
  }
});

// Admin: list and filter all bookings
router.get("/admin", requireAuth, requireRole("admin"), async (req, res, next) => {
  try {
    const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
    const managerId = typeof req.query.managerId === "string" ? req.query.managerId.trim() : "";
    const status = typeof req.query.status === "string" ? req.query.status.trim() : "";
    const paymentStatus =
      typeof req.query.paymentStatus === "string" ? req.query.paymentStatus.trim() : "";
    const eventDate = typeof req.query.eventDate === "string" ? req.query.eventDate.trim() : "";

    const filter: Record<string, unknown> = {};
    if (search) {
      const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      filter.$or = [
        { customerName: { $regex: escaped, $options: "i" } },
        { customerEmail: { $regex: escaped, $options: "i" } },
        { bookingCode: { $regex: escaped, $options: "i" } },
        { packageName: { $regex: escaped, $options: "i" } },
      ];
    }
    if (managerId && managerId !== "all") filter.managerId = managerId;
    if (status && status !== "all") filter.status = status;
    if (paymentStatus && paymentStatus !== "all") filter.paymentStatus = paymentStatus;
    if (eventDate) {
      const dayStart = new Date(eventDate);
      if (!Number.isNaN(dayStart.getTime())) {
        dayStart.setHours(0, 0, 0, 0);
        const dayEnd = new Date(dayStart);
        dayEnd.setHours(23, 59, 59, 999);
        filter.eventDate = { $gte: dayStart, $lte: dayEnd };
      }
    }

    const bookings = await collections()
      .bookings.find(filter)
      .sort({ createdAt: -1 })
      .toArray();
    res.json({ success: true, data: bookings });
  } catch (err) {
    next(err);
  }
});

// Shared: get single booking details (strict ownership / admin check)
router.get("/:id", requireAuth, async (req, res, next) => {
  try {
    const _id = parseObjectId(String(req.params.id), "booking ID");
    const booking = await collections().bookings.findOne({ _id });
    if (!booking) {
      throw new AppError("Booking not found", 404);
    }

    const isOwner = booking.customerId === req.user!.id;
    const isManager = booking.managerId === req.user!.id;
    const isAdmin = req.user!.role === "admin";

    if (!isOwner && !isManager && !isAdmin) {
      throw new AppError("You do not have permission to view this booking", 403);
    }

    const [transaction, review] = await Promise.all([
      collections().transactions.findOne({ bookingId: _id.toString(), status: "Paid" }),
      collections().reviews.findOne({ bookingId: _id.toString() }),
    ]);

    res.json({
      success: true,
      data: {
        ...booking,
        transaction,
        review,
      },
    });
  } catch (err) {
    next(err);
  }
});

// Customer: cancel own Pending booking
router.patch("/:id/cancel", requireAuth, async (req, res, next) => {
  try {
    const _id = parseObjectId(String(req.params.id), "booking ID");
    const booking = await collections().bookings.findOne({ _id });
    if (!booking) {
      throw new AppError("Booking not found", 404);
    }

    if (booking.customerId !== req.user!.id) {
      throw new AppError("You can only cancel your own booking requests", 403);
    }

    if (booking.status !== "Pending") {
      throw new AppError(
        `Only Pending booking requests can be cancelled (current status: ${booking.status})`,
        400
      );
    }

    const now = new Date();
    await collections().bookings.updateOne(
      { _id },
      {
        $set: { status: "Cancelled", updatedAt: now },
        $push: {
          statusHistory: {
            status: "Cancelled",
            updatedAt: now,
            updatedBy: req.user!.id,
            note: "Cancelled by customer",
          },
        },
      }
    );

    const updated = await collections().bookings.findOne({ _id });
    res.json({
      success: true,
      message: "Booking request cancelled",
      data: updated,
    });
  } catch (err) {
    next(err);
  }
});

// Manager: accept or reject Pending booking request
router.patch("/:id/decision", requireAuth, requireRole("manager"), async (req, res, next) => {
  try {
    const _id = parseObjectId(String(req.params.id), "booking ID");
    const decision = req.body?.decision;
    const rejectionReason =
      typeof req.body?.rejectionReason === "string" ? req.body.rejectionReason.trim() : "";

    if (decision !== "accept" && decision !== "reject") {
      throw new AppError("Decision must be 'accept' or 'reject'", 400);
    }

    const booking = await collections().bookings.findOne({ _id });
    if (!booking) {
      throw new AppError("Booking not found", 404);
    }
    if (booking.managerId !== req.user!.id) {
      throw new AppError("You can only manage booking requests for your packages", 403);
    }
    if (booking.status !== "Pending") {
      throw new AppError("Only Pending booking requests can be accepted or rejected", 400);
    }

    const nextStatus: BookingStatus = decision === "accept" ? "Confirmed" : "Rejected";
    const now = new Date();

    await collections().bookings.updateOne(
      { _id },
      {
        $set: {
          status: nextStatus,
          ...(decision === "reject" && rejectionReason ? { rejectionReason } : {}),
          updatedAt: now,
        },
        $push: {
          statusHistory: {
            status: nextStatus,
            updatedAt: now,
            updatedBy: req.user!.id,
            note:
              decision === "accept"
                ? "Booking accepted & confirmed by Catering Manager"
                : rejectionReason || "Booking rejected by Catering Manager",
          },
        },
      }
    );

    const updated = await collections().bookings.findOne({ _id });
    res.json({
      success: true,
      message: `Booking ${nextStatus.toLowerCase()} successfully`,
      data: updated,
    });
  } catch (err) {
    next(err);
  }
});

// Manager: progress confirmed event status (Confirmed -> Preparation -> In Progress -> Completed)
router.patch("/:id/status", requireAuth, requireRole("manager"), async (req, res, next) => {
  try {
    const _id = parseObjectId(String(req.params.id), "booking ID");
    const nextStatus = req.body?.status as BookingStatus;
    const note = typeof req.body?.note === "string" ? req.body.note.trim() : "";

    const booking = await collections().bookings.findOne({ _id });
    if (!booking) {
      throw new AppError("Booking not found", 404);
    }
    if (booking.managerId !== req.user!.id) {
      throw new AppError("You can only update your own events", 403);
    }

    const allowedNext = EVENT_PROGRESS_TRANSITIONS[booking.status] || [];
    if (!allowedNext.includes(nextStatus)) {
      throw new AppError(
        `Invalid event transition from '${booking.status}' to '${nextStatus}'. Allowed: ${
          allowedNext.join(", ") || "none"
        }`,
        400
      );
    }

    const now = new Date();
    await collections().bookings.updateOne(
      { _id },
      {
        $set: { status: nextStatus, updatedAt: now },
        $push: {
          statusHistory: {
            status: nextStatus,
            updatedAt: now,
            updatedBy: req.user!.id,
            note: note || `Event moved to ${nextStatus}`,
          },
        },
      }
    );

    const updated = await collections().bookings.findOne({ _id });
    res.json({
      success: true,
      message: `Event status updated to ${nextStatus}`,
      data: updated,
    });
  } catch (err) {
    next(err);
  }
});

// Admin: moderate flagged / fraudulent bookings
router.patch("/:id/admin", requireAuth, requireRole("admin"), async (req, res, next) => {
  try {
    const _id = parseObjectId(String(req.params.id), "booking ID");
    const booking = await collections().bookings.findOne({ _id });
    if (!booking) {
      throw new AppError("Booking not found", 404);
    }

    const update: Record<string, unknown> = { updatedAt: new Date() };
    if (typeof req.body?.isFlagged === "boolean") update.isFlagged = req.body.isFlagged;
    if (typeof req.body?.adminNote === "string") update.adminNote = req.body.adminNote.trim();

    if (req.body?.forceCancel === true && booking.paymentStatus !== "Paid") {
      update.status = "Cancelled";
      await collections().bookings.updateOne(
        { _id },
        {
          $set: update,
          $push: {
            statusHistory: {
              status: "Cancelled",
              updatedAt: new Date(),
              updatedBy: req.user!.id,
              note:
                typeof req.body?.adminNote === "string" && req.body.adminNote.trim()
                  ? `Admin action: ${req.body.adminNote.trim()}`
                  : "Cancelled by platform admin",
            },
          },
        }
      );
    } else {
      await collections().bookings.updateOne({ _id }, { $set: update });
    }

    const updated = await collections().bookings.findOne({ _id });
    res.json({
      success: true,
      message: "Booking updated by admin",
      data: updated,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
