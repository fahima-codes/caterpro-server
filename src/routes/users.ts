import { Router } from "express";
import { ObjectId } from "mongodb";
import { collections } from "../config/db";
import { requireAuth, requireRole } from "../middleware/auth";
import { AppError } from "../middleware/error";
import { UserRole } from "../types";
import { updateProfileSchema } from "../utils/validation";

const router = Router();

function buildUserIdFilter(id: string) {
  const or: Record<string, unknown>[] = [{ id }];
  if (ObjectId.isValid(id)) {
    or.push({ _id: new ObjectId(id) });
  }
  return { $or: or };
}

// Authenticated user: get own profile
router.get("/me", requireAuth, async (req, res, next) => {
  try {
    const user = await collections().users.findOne(buildUserIdFilter(req.user!.id));
    if (!user) {
      throw new AppError("User profile not found", 404);
    }
    res.json({ success: true, data: user });
  } catch (err) {
    next(err);
  }
});

// Authenticated user: update own profile (customers & managers)
router.patch("/me", requireAuth, async (req, res, next) => {
  try {
    const parsed = updateProfileSchema.parse(req.body);
    const updateFields: Record<string, unknown> = {
      updatedAt: new Date(),
    };

    if (parsed.name !== undefined) updateFields.name = parsed.name;
    if (parsed.image !== undefined) updateFields.image = parsed.image || null;
    if (parsed.phone !== undefined) updateFields.phone = parsed.phone;
    if (parsed.address !== undefined) updateFields.address = parsed.address;

    if (req.user!.role === "manager" || req.user!.role === "admin") {
      if (parsed.businessName !== undefined) updateFields.businessName = parsed.businessName;
      if (parsed.businessDescription !== undefined) {
        updateFields.businessDescription = parsed.businessDescription;
      }
      if (parsed.businessImage !== undefined) updateFields.businessImage = parsed.businessImage;
    }

    const filter = buildUserIdFilter(req.user!.id);
    await collections().users.updateOne(filter, { $set: updateFields });

    if (parsed.businessName && req.user!.role === "manager") {
      await collections().packages.updateMany(
        { managerId: req.user!.id },
        { $set: { businessName: parsed.businessName, updatedAt: new Date() } }
      );
    }

    const updated = await collections().users.findOne(filter);
    res.json({
      success: true,
      message: "Profile updated successfully",
      data: updated,
    });
  } catch (err) {
    next(err);
  }
});

// Admin: list all catering managers with package and booking counts
router.get("/admin/managers", requireAuth, requireRole("admin"), async (_req, res, next) => {
  try {
    const managers = await collections()
      .users.find({ role: "manager" })
      .sort({ createdAt: -1 })
      .toArray();

    const [pkgCounts, bookingCounts] = await Promise.all([
      collections()
        .packages.aggregate([
          { $match: { isArchived: { $ne: true } } },
          { $group: { _id: "$managerId", count: { $sum: 1 } } },
        ])
        .toArray(),
      collections()
        .bookings.aggregate([
          {
            $group: {
              _id: "$managerId",
              count: { $sum: 1 },
              revenue: {
                $sum: { $cond: [{ $eq: ["$paymentStatus", "Paid"] }, "$totalAmount", 0] },
              },
            },
          },
        ])
        .toArray(),
    ]);

    const pkgMap = new Map(pkgCounts.map((p) => [String(p._id), p.count]));
    const bookingMap = new Map(
      bookingCounts.map((b) => [String(b._id), { count: b.count, revenue: b.revenue }])
    );

    const enriched = managers.map((m) => {
      const mId = m.id || m._id.toString();
      const bStat = bookingMap.get(mId) || { count: 0, revenue: 0 };
      return {
        ...m,
        resolvedId: mId,
        packageCount: pkgMap.get(mId) || 0,
        bookingCount: bStat.count,
        totalRevenue: bStat.revenue,
      };
    });

    res.json({ success: true, data: enriched });
  } catch (err) {
    next(err);
  }
});

// Admin: view single manager details with packages & bookings
router.get("/admin/managers/:id", requireAuth, requireRole("admin"), async (req, res, next) => {
  try {
    const managerId = String(req.params.id);
    const manager = await collections().users.findOne(buildUserIdFilter(managerId));
    if (!manager) {
      throw new AppError("Catering manager not found", 404);
    }

    const resolvedId = manager.id || manager._id.toString();
    const [packages, bookings] = await Promise.all([
      collections()
        .packages.find({ managerId: resolvedId, isArchived: { $ne: true } })
        .sort({ createdAt: -1 })
        .toArray(),
      collections()
        .bookings.find({ managerId: resolvedId })
        .sort({ createdAt: -1 })
        .toArray(),
    ]);

    res.json({
      success: true,
      data: {
        manager: { ...manager, resolvedId },
        packages,
        bookings,
      },
    });
  } catch (err) {
    next(err);
  }
});

// Admin: authorize a registered user by email as Catering Manager
router.post("/admin/managers", requireAuth, requireRole("admin"), async (req, res, next) => {
  try {
    const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
    const businessName =
      typeof req.body?.businessName === "string" ? req.body.businessName.trim() : "";
    const businessDescription =
      typeof req.body?.businessDescription === "string"
        ? req.body.businessDescription.trim()
        : "";

    if (!email) {
      throw new AppError("User email is required to authorize a Catering Manager", 400);
    }

    const existing = await collections().users.findOne({
      email: { $regex: `^${email.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, $options: "i" },
    });

    if (!existing) {
      throw new AppError(
        "No registered account found with this email. Have the user sign up first, then authorize them here.",
        404
      );
    }

    if (existing.role === "admin") {
      throw new AppError("Cannot downgrade an Admin account via manager authorization", 400);
    }

    await collections().users.updateOne(
      { _id: existing._id },
      {
        $set: {
          role: "manager",
          isActive: true,
          managerApproved: true,
          businessName: businessName || existing.businessName || `${existing.name} Catering`,
          businessDescription: businessDescription || existing.businessDescription || "",
          updatedAt: new Date(),
        },
      }
    );

    const updated = await collections().users.findOne({ _id: existing._id });
    res.json({
      success: true,
      message: `${existing.name} has been authorized as a Catering Manager`,
      data: updated,
    });
  } catch (err) {
    next(err);
  }
});

// Admin: activate or deactivate manager account
router.patch(
  "/admin/managers/:id/status",
  requireAuth,
  requireRole("admin"),
  async (req, res, next) => {
    try {
      const targetId = String(req.params.id);
      const isActive = req.body?.isActive;
      if (typeof isActive !== "boolean") {
        throw new AppError("isActive boolean is required", 400);
      }

      const filter = buildUserIdFilter(targetId);
      const manager = await collections().users.findOne(filter);
      if (!manager) {
        throw new AppError("Manager account not found", 404);
      }

      await collections().users.updateOne(filter, {
        $set: { isActive, updatedAt: new Date() },
      });

      const updated = await collections().users.findOne(filter);
      res.json({
        success: true,
        message: `Manager account ${isActive ? "activated" : "deactivated"}`,
        data: updated,
      });
    } catch (err) {
      next(err);
    }
  }
);

// Admin: list & search customers (and other users)
router.get("/admin/customers", requireAuth, requireRole("admin"), async (req, res, next) => {
  try {
    const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
    const roleFilter = typeof req.query.role === "string" ? req.query.role.trim() : "";

    const filter: Record<string, unknown> = {};
    if (roleFilter && roleFilter !== "all") {
      filter.role = roleFilter;
    } else {
      filter.role = "customer";
    }

    if (search) {
      const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      filter.$or = [
        { name: { $regex: escaped, $options: "i" } },
        { email: { $regex: escaped, $options: "i" } },
      ];
    }

    const users = await collections().users.find(filter).sort({ createdAt: -1 }).toArray();
    res.json({ success: true, data: users });
  } catch (err) {
    next(err);
  }
});

// Admin: change a user's role (customer <-> manager <-> admin)
router.patch("/admin/users/:id/role", requireAuth, requireRole("admin"), async (req, res, next) => {
  try {
    const targetId = String(req.params.id);
    const nextRole = req.body?.role as UserRole;

    if (!["customer", "manager", "admin"].includes(nextRole)) {
      throw new AppError("Role must be customer, manager, or admin", 400);
    }

    if (targetId === req.user!.id && nextRole !== "admin") {
      throw new AppError("You cannot remove your own Admin role", 400);
    }

    const filter = buildUserIdFilter(targetId);
    const target = await collections().users.findOne(filter);
    if (!target) {
      throw new AppError("User not found", 404);
    }

    const update: Record<string, unknown> = {
      role: nextRole,
      updatedAt: new Date(),
    };
    if (nextRole === "manager") {
      update.managerApproved = true;
      update.isActive = true;
      if (!target.businessName) {
        update.businessName = `${target.name} Catering`;
      }
    }

    await collections().users.updateOne(filter, { $set: update });
    const updated = await collections().users.findOne(filter);

    res.json({
      success: true,
      message: `User role updated to ${nextRole}`,
      data: updated,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
