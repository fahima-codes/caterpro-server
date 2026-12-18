import { Router } from "express";
import { collections } from "../config/db";
import { requireAuth, requireRole } from "../middleware/auth";

const router = Router();

// Customer Dashboard Analytics via MongoDB Aggregation
router.get("/customer", requireAuth, async (req, res, next) => {
  try {
    const customerId = req.user!.id;

    const [summaryAgg, recentBookings] = await Promise.all([
      collections()
        .bookings.aggregate([
          { $match: { customerId } },
          {
            $group: {
              _id: null,
              totalBookings: { $sum: 1 },
              pendingRequests: {
                $sum: { $cond: [{ $eq: ["$status", "Pending"] }, 1, 0] },
              },
              confirmedBookings: {
                $sum: {
                  $cond: [
                    { $in: ["$status", ["Confirmed", "Preparation", "In Progress"]] },
                    1,
                    0,
                  ],
                },
              },
              completedEvents: {
                $sum: { $cond: [{ $eq: ["$status", "Completed"] }, 1, 0] },
              },
              totalAmountPaid: {
                $sum: {
                  $cond: [{ $eq: ["$paymentStatus", "Paid"] }, "$totalAmount", 0],
                },
              },
              awaitingPaymentCount: {
                $sum: {
                  $cond: [
                    {
                      $and: [
                        { $eq: ["$status", "Completed"] },
                        { $ne: ["$paymentStatus", "Paid"] },
                      ],
                    },
                    1,
                    0,
                  ],
                },
              },
            },
          },
        ])
        .toArray(),
      collections()
        .bookings.find({ customerId })
        .sort({ createdAt: -1 })
        .limit(5)
        .toArray(),
    ]);

    const summary = summaryAgg[0] || {
      totalBookings: 0,
      pendingRequests: 0,
      confirmedBookings: 0,
      completedEvents: 0,
      totalAmountPaid: 0,
      awaitingPaymentCount: 0,
    };

    res.json({
      success: true,
      data: {
        summary,
        recentBookings,
      },
    });
  } catch (err) {
    next(err);
  }
});

// Manager Dashboard Analytics via MongoDB Aggregation (Challenge 3)
router.get("/manager", requireAuth, requireRole("manager"), async (req, res, next) => {
  try {
    const managerId = req.user!.id;

    const [
      totalPackages,
      bookingSummaryAgg,
      statusDistribution,
      monthlyRevenue,
      popularPackages,
      recentRequests,
    ] = await Promise.all([
      collections().packages.countDocuments({
        managerId,
        isArchived: { $ne: true },
      }),
      collections()
        .bookings.aggregate([
          { $match: { managerId } },
          {
            $group: {
              _id: null,
              totalBookingRequests: { $sum: 1 },
              pendingRequests: {
                $sum: { $cond: [{ $eq: ["$status", "Pending"] }, 1, 0] },
              },
              confirmedBookings: {
                $sum: {
                  $cond: [
                    { $in: ["$status", ["Confirmed", "Preparation", "In Progress"]] },
                    1,
                    0,
                  ],
                },
              },
              completedEvents: {
                $sum: { $cond: [{ $eq: ["$status", "Completed"] }, 1, 0] },
              },
              totalRevenueReceived: {
                $sum: {
                  $cond: [{ $eq: ["$paymentStatus", "Paid"] }, "$totalAmount", 0],
                },
              },
              successfulTransactions: {
                $sum: { $cond: [{ $eq: ["$paymentStatus", "Paid"] }, 1, 0] },
              },
              completedAwaitingPaymentCount: {
                $sum: {
                  $cond: [
                    {
                      $and: [
                        { $eq: ["$status", "Completed"] },
                        { $ne: ["$paymentStatus", "Paid"] },
                      ],
                    },
                    1,
                    0,
                  ],
                },
              },
              completedAwaitingPaymentAmount: {
                $sum: {
                  $cond: [
                    {
                      $and: [
                        { $eq: ["$status", "Completed"] },
                        { $ne: ["$paymentStatus", "Paid"] },
                      ],
                    },
                    "$totalAmount",
                    0,
                  ],
                },
              },
            },
          },
        ])
        .toArray(),
      collections()
        .bookings.aggregate([
          { $match: { managerId } },
          { $group: { _id: "$status", count: { $sum: 1 } } },
          { $project: { _id: 0, status: "$_id", count: 1 } },
          { $sort: { count: -1 } },
        ])
        .toArray(),
      collections()
        .transactions.aggregate([
          { $match: { managerId, status: "Paid" } },
          {
            $group: {
              _id: {
                year: { $year: { $ifNull: ["$paidAt", "$createdAt"] } },
                month: { $month: { $ifNull: ["$paidAt", "$createdAt"] } },
              },
              revenue: { $sum: "$amount" },
              transactions: { $sum: 1 },
            },
          },
          { $sort: { "_id.year": 1, "_id.month": 1 } },
          {
            $project: {
              _id: 0,
              month: {
                $concat: [
                  { $toString: "$_id.year" },
                  "-",
                  {
                    $cond: [
                      { $lt: ["$_id.month", 10] },
                      { $concat: ["0", { $toString: "$_id.month" }] },
                      { $toString: "$_id.month" },
                    ],
                  },
                ],
              },
              revenue: 1,
              transactions: 1,
            },
          },
        ])
        .toArray(),
      collections()
        .bookings.aggregate([
          { $match: { managerId, status: { $nin: ["Cancelled", "Rejected"] } } },
          {
            $group: {
              _id: "$packageId",
              packageName: { $first: "$packageName" },
              bookings: { $sum: 1 },
              totalRevenue: { $sum: "$totalAmount" },
            },
          },
          { $sort: { bookings: -1 } },
          { $limit: 5 },
        ])
        .toArray(),
      collections()
        .bookings.find({ managerId })
        .sort({ createdAt: -1 })
        .limit(5)
        .toArray(),
    ]);

    const bookingStats = bookingSummaryAgg[0] || {
      totalBookingRequests: 0,
      pendingRequests: 0,
      confirmedBookings: 0,
      completedEvents: 0,
      totalRevenueReceived: 0,
      successfulTransactions: 0,
      completedAwaitingPaymentCount: 0,
      completedAwaitingPaymentAmount: 0,
    };

    res.json({
      success: true,
      data: {
        summary: {
          totalPackages,
          ...bookingStats,
        },
        statusDistribution,
        monthlyRevenue,
        popularPackages,
        recentRequests,
      },
    });
  } catch (err) {
    next(err);
  }
});

// Admin Platform-Wide Analytics via MongoDB Aggregation (Challenge 3)
router.get("/admin", requireAuth, requireRole("admin"), async (_req, res, next) => {
  try {
    const [
      userCountsAgg,
      totalPackages,
      bookingSummaryAgg,
      statusDistribution,
      monthlyRevenue,
      popularPackages,
      bookingsPerManager,
      awaitingPaymentBookings,
    ] = await Promise.all([
      collections()
        .users.aggregate([
          {
            $group: {
              _id: "$role",
              count: { $sum: 1 },
            },
          },
        ])
        .toArray(),
      collections().packages.countDocuments({ isArchived: { $ne: true } }),
      collections()
        .bookings.aggregate([
          {
            $group: {
              _id: null,
              totalBookings: { $sum: 1 },
              totalCompletedEvents: {
                $sum: { $cond: [{ $eq: ["$status", "Completed"] }, 1, 0] },
              },
              totalRevenueReceived: {
                $sum: {
                  $cond: [{ $eq: ["$paymentStatus", "Paid"] }, "$totalAmount", 0],
                },
              },
              awaitingPaymentCount: {
                $sum: {
                  $cond: [
                    {
                      $and: [
                        { $eq: ["$status", "Completed"] },
                        { $ne: ["$paymentStatus", "Paid"] },
                      ],
                    },
                    1,
                    0,
                  ],
                },
              },
              awaitingPaymentAmount: {
                $sum: {
                  $cond: [
                    {
                      $and: [
                        { $eq: ["$status", "Completed"] },
                        { $ne: ["$paymentStatus", "Paid"] },
                      ],
                    },
                    "$totalAmount",
                    0,
                  ],
                },
              },
            },
          },
        ])
        .toArray(),
      collections()
        .bookings.aggregate([
          { $group: { _id: "$status", count: { $sum: 1 } } },
          { $project: { _id: 0, status: "$_id", count: 1 } },
          { $sort: { count: -1 } },
        ])
        .toArray(),
      collections()
        .transactions.aggregate([
          { $match: { status: "Paid" } },
          {
            $group: {
              _id: {
                year: { $year: { $ifNull: ["$paidAt", "$createdAt"] } },
                month: { $month: { $ifNull: ["$paidAt", "$createdAt"] } },
              },
              revenue: { $sum: "$amount" },
              transactions: { $sum: 1 },
            },
          },
          { $sort: { "_id.year": 1, "_id.month": 1 } },
          {
            $project: {
              _id: 0,
              month: {
                $concat: [
                  { $toString: "$_id.year" },
                  "-",
                  {
                    $cond: [
                      { $lt: ["$_id.month", 10] },
                      { $concat: ["0", { $toString: "$_id.month" }] },
                      { $toString: "$_id.month" },
                    ],
                  },
                ],
              },
              revenue: 1,
              transactions: 1,
            },
          },
        ])
        .toArray(),
      collections()
        .bookings.aggregate([
          { $match: { status: { $nin: ["Cancelled", "Rejected"] } } },
          {
            $group: {
              _id: "$packageId",
              packageName: { $first: "$packageName" },
              categoryName: { $first: "$categoryName" },
              businessName: { $first: "$businessName" },
              bookings: { $sum: 1 },
              totalGuests: { $sum: "$guestCount" },
              totalValue: { $sum: "$totalAmount" },
            },
          },
          { $sort: { bookings: -1, totalValue: -1 } },
          { $limit: 6 },
        ])
        .toArray(),
      collections()
        .bookings.aggregate([
          {
            $group: {
              _id: "$managerId",
              businessName: { $first: "$businessName" },
              totalBookings: { $sum: 1 },
              completedEvents: {
                $sum: { $cond: [{ $eq: ["$status", "Completed"] }, 1, 0] },
              },
              paidRevenue: {
                $sum: {
                  $cond: [{ $eq: ["$paymentStatus", "Paid"] }, "$totalAmount", 0],
                },
              },
            },
          },
          { $sort: { totalBookings: -1 } },
          { $limit: 10 },
        ])
        .toArray(),
      collections()
        .bookings.find({ status: "Completed", paymentStatus: { $ne: "Paid" } })
        .sort({ updatedAt: -1 })
        .limit(10)
        .toArray(),
    ]);

    const roleMap = new Map<string, number>();
    for (const r of userCountsAgg) {
      roleMap.set(String(r._id || "customer"), r.count);
    }

    const bookingSummary = bookingSummaryAgg[0] || {
      totalBookings: 0,
      totalCompletedEvents: 0,
      totalRevenueReceived: 0,
      awaitingPaymentCount: 0,
      awaitingPaymentAmount: 0,
    };

    res.json({
      success: true,
      data: {
        summary: {
          totalCustomers: roleMap.get("customer") || 0,
          totalManagers: roleMap.get("manager") || 0,
          totalPackages,
          ...bookingSummary,
        },
        statusDistribution,
        monthlyRevenue,
        popularPackages,
        bookingsPerManager,
        awaitingPaymentBookings,
      },
    });
  } catch (err) {
    next(err);
  }
});

export default router;
