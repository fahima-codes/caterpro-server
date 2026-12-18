import { Router } from "express";
import { Filter, ObjectId, Sort } from "mongodb";
import { collections } from "../config/db";
import { requireAuth, requireRole } from "../middleware/auth";
import { AppError } from "../middleware/error";
import { PackageDoc } from "../types";
import { createPackageSchema, parseObjectId, updatePackageSchema } from "../utils/validation";

const router = Router();

// Public: advanced search, filter, sort, and pagination (Challenge 1)
router.get("/", async (req, res, next) => {
  try {
    const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
    const category = typeof req.query.category === "string" ? req.query.category.trim() : "";
    const minPrice = req.query.minPrice !== undefined && req.query.minPrice !== "" ? Number(req.query.minPrice) : null;
    const maxPrice = req.query.maxPrice !== undefined && req.query.maxPrice !== "" ? Number(req.query.maxPrice) : null;
    const sortParam = typeof req.query.sort === "string" ? req.query.sort : "newest";
    const featured = req.query.featured === "true";

    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 9));
    const skip = (page - 1) * limit;

    const filter: Filter<PackageDoc> & Record<string, unknown> = {
      isAvailable: true,
      isHiddenByAdmin: { $ne: true },
      isArchived: { $ne: true },
    };

    if (search) {
      const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      filter.$or = [
        { name: { $regex: escaped, $options: "i" } },
        { description: { $regex: escaped, $options: "i" } },
        { businessName: { $regex: escaped, $options: "i" } },
      ];
    }

    if (category && category !== "all") {
      if (ObjectId.isValid(category)) {
        filter.categoryId = category;
      } else {
        const catDoc = await collections().categories.findOne({
          $or: [
            { slug: category.toLowerCase() },
            { name: { $regex: `^${category.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, $options: "i" } },
          ],
        });
        if (catDoc?._id) {
          filter.categoryId = catDoc._id.toString();
        } else {
          filter.categoryName = { $regex: category, $options: "i" };
        }
      }
    }

    if (minPrice !== null && !Number.isNaN(minPrice)) {
      filter.pricePerPerson = { ...(filter.pricePerPerson as object), $gte: minPrice };
    }
    if (maxPrice !== null && !Number.isNaN(maxPrice)) {
      filter.pricePerPerson = { ...(filter.pricePerPerson as object), $lte: maxPrice };
    }

    if (featured) {
      filter.isFeatured = true;
    }

    let sortQuery: Sort = { createdAt: -1 };
    if (sortParam === "price_asc") {
      sortQuery = { pricePerPerson: 1, createdAt: -1 };
    } else if (sortParam === "price_desc") {
      sortQuery = { pricePerPerson: -1, createdAt: -1 };
    }

    const [packages, total] = await Promise.all([
      collections().packages.find(filter).sort(sortQuery).skip(skip).limit(limit).toArray(),
      collections().packages.countDocuments(filter),
    ]);

    res.json({
      success: true,
      data: packages,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    });
  } catch (err) {
    next(err);
  }
});

// Manager: list own packages
router.get("/manager/mine", requireAuth, requireRole("manager"), async (req, res, next) => {
  try {
    const packages = await collections()
      .packages.find({ managerId: req.user!.id, isArchived: { $ne: true } })
      .sort({ createdAt: -1 })
      .toArray();
    res.json({ success: true, data: packages });
  } catch (err) {
    next(err);
  }
});

// Admin: list all packages across platform
router.get("/admin/all", requireAuth, requireRole("admin"), async (req, res, next) => {
  try {
    const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
    const category = typeof req.query.category === "string" ? req.query.category.trim() : "";
    const visibility = typeof req.query.visibility === "string" ? req.query.visibility : "";

    const filter: Record<string, unknown> = { isArchived: { $ne: true } };
    if (search) {
      const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      filter.$or = [
        { name: { $regex: escaped, $options: "i" } },
        { businessName: { $regex: escaped, $options: "i" } },
      ];
    }
    if (category && category !== "all") {
      filter.categoryId = category;
    }
    if (visibility === "visible") {
      filter.isHiddenByAdmin = { $ne: true };
    } else if (visibility === "hidden") {
      filter.isHiddenByAdmin = true;
    }

    const packages = await collections().packages.find(filter).sort({ createdAt: -1 }).toArray();
    res.json({ success: true, data: packages });
  } catch (err) {
    next(err);
  }
});

// Public: single package details with manager business details and reviews
router.get("/:id", async (req, res, next) => {
  try {
    const _id = parseObjectId(String(req.params.id), "package ID");
    const pkg = await collections().packages.findOne({ _id });
    if (!pkg) {
      throw new AppError("Catering package not found", 404);
    }

    const managerQuery: Record<string, unknown>[] = [{ id: pkg.managerId }];
    if (ObjectId.isValid(pkg.managerId)) {
      managerQuery.push({ _id: new ObjectId(pkg.managerId) });
    }

    const [manager, reviews] = await Promise.all([
      collections().users.findOne(
        { $or: managerQuery },
        {
          projection: {
            name: 1,
            email: 1,
            image: 1,
            phone: 1,
            address: 1,
            businessName: 1,
            businessDescription: 1,
            businessImage: 1,
          },
        }
      ),
      collections()
        .reviews.find({ packageId: _id.toString() })
        .sort({ createdAt: -1 })
        .toArray(),
    ]);

    const avgRating =
      reviews.length > 0
        ? Number((reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length).toFixed(1))
        : 0;

    res.json({
      success: true,
      data: {
        ...pkg,
        manager: manager || {
          name: pkg.managerName,
          businessName: pkg.businessName,
        },
        reviews,
        avgRating,
        reviewCount: reviews.length,
      },
    });
  } catch (err) {
    next(err);
  }
});

// Manager: create catering package with embedded menu items
router.post("/", requireAuth, requireRole("manager"), async (req, res, next) => {
  try {
    const parsed = createPackageSchema.parse(req.body);
    const catId = parseObjectId(parsed.categoryId, "category ID");

    const category = await collections().categories.findOne({ _id: catId });
    if (!category) {
      throw new AppError("Selected catering category does not exist", 400);
    }

    const managerQuery: Record<string, unknown>[] = [{ id: req.user!.id }];
    if (ObjectId.isValid(req.user!.id)) {
      managerQuery.push({ _id: new ObjectId(req.user!.id) });
    }
    const managerDoc = await collections().users.findOne({ $or: managerQuery });

    const now = new Date();
    const doc: PackageDoc = {
      managerId: req.user!.id,
      managerName: managerDoc?.name || req.user!.name,
      businessName: managerDoc?.businessName || req.user!.businessName || `${req.user!.name} Catering`,
      name: parsed.name,
      description: parsed.description,
      categoryId: category._id!.toString(),
      categoryName: category.name,
      images: parsed.images,
      pricePerPerson: parsed.pricePerPerson,
      minGuests: parsed.minGuests,
      menuItems: parsed.menuItems,
      additionalInfo: parsed.additionalInfo || "",
      isAvailable: parsed.isAvailable ?? true,
      isFeatured: parsed.isFeatured ?? false,
      isHiddenByAdmin: false,
      createdAt: now,
      updatedAt: now,
    };

    const result = await collections().packages.insertOne(doc);
    res.status(201).json({
      success: true,
      message: "Catering package created successfully",
      data: { _id: result.insertedId, ...doc },
    });
  } catch (err) {
    next(err);
  }
});

// Manager (own package) or Admin (any package): update package
router.patch("/:id", requireAuth, requireRole("manager", "admin"), async (req, res, next) => {
  try {
    const _id = parseObjectId(String(req.params.id), "package ID");
    const existing = await collections().packages.findOne({ _id });
    if (!existing) {
      throw new AppError("Catering package not found", 404);
    }

    if (req.user!.role === "manager" && existing.managerId !== req.user!.id) {
      throw new AppError("You can only modify your own catering packages", 403);
    }

    const parsed = updatePackageSchema.parse(req.body);
    const updateFields: Record<string, unknown> = {
      ...parsed,
      updatedAt: new Date(),
    };

    if (parsed.categoryId) {
      const catId = parseObjectId(parsed.categoryId, "category ID");
      const category = await collections().categories.findOne({ _id: catId });
      if (!category) {
        throw new AppError("Selected catering category does not exist", 400);
      }
      updateFields.categoryId = category._id!.toString();
      updateFields.categoryName = category.name;
    }

    // Admin moderation controls
    if (req.user!.role === "admin") {
      if (typeof req.body.isHiddenByAdmin === "boolean") {
        updateFields.isHiddenByAdmin = req.body.isHiddenByAdmin;
      }
      if (typeof req.body.isFeatured === "boolean") {
        updateFields.isFeatured = req.body.isFeatured;
      }
    }

    await collections().packages.updateOne({ _id }, { $set: updateFields });
    const updated = await collections().packages.findOne({ _id });

    res.json({
      success: true,
      message: "Catering package updated successfully",
      data: updated,
    });
  } catch (err) {
    next(err);
  }
});

// Manager (own package) or Admin: delete package safely without breaking historical bookings
router.delete("/:id", requireAuth, requireRole("manager", "admin"), async (req, res, next) => {
  try {
    const _id = parseObjectId(String(req.params.id), "package ID");
    const existing = await collections().packages.findOne({ _id });
    if (!existing) {
      throw new AppError("Catering package not found", 404);
    }

    if (req.user!.role === "manager" && existing.managerId !== req.user!.id) {
      throw new AppError("You can only delete your own catering packages", 403);
    }

    const existingBookingCount = await collections().bookings.countDocuments({
      packageId: _id.toString(),
    });

    if (existingBookingCount > 0) {
      // Preserve historical record integrity by archiving instead of hard-deleting
      await collections().packages.updateOne(
        { _id },
        {
          $set: {
            isArchived: true,
            isAvailable: false,
            updatedAt: new Date(),
          },
        }
      );
      return res.json({
        success: true,
        archived: true,
        message:
          "Package has existing booking history, so it was archived safely while preserving all historical booking records.",
      });
    }

    await collections().packages.deleteOne({ _id });
    await collections().wishlists.deleteMany({ packageId: _id.toString() });

    return res.json({
      success: true,
      archived: false,
      message: "Catering package deleted successfully",
    });
  } catch (err) {
    next(err);
  }
});

export default router;
