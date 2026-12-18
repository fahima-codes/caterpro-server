import { Router } from "express";
import { collections } from "../config/db";
import { requireAuth, requireRole } from "../middleware/auth";
import { AppError } from "../middleware/error";
import { createCategorySchema, parseObjectId, updateCategorySchema } from "../utils/validation";

const router = Router();

function toSlug(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

// Public: list all catering categories with active package counts
router.get("/", async (_req, res, next) => {
  try {
    const categories = await collections()
      .categories.aggregate([
        {
          $addFields: {
            idString: { $toString: "$_id" },
          },
        },
        {
          $lookup: {
            from: "packages",
            let: { catId: "$idString" },
            pipeline: [
              {
                $match: {
                  $expr: { $eq: ["$categoryId", "$$catId"] },
                  isAvailable: true,
                  isHiddenByAdmin: { $ne: true },
                  isArchived: { $ne: true },
                },
              },
              { $count: "count" },
            ],
            as: "pkgStats",
          },
        },
        {
          $addFields: {
            packageCount: {
              $ifNull: [{ $arrayElemAt: ["$pkgStats.count", 0] }, 0],
            },
          },
        },
        { $project: { pkgStats: 0, idString: 0 } },
        { $sort: { name: 1 } },
      ])
      .toArray();

    res.json({ success: true, data: categories });
  } catch (err) {
    next(err);
  }
});

// Admin: create category
router.post("/", requireAuth, requireRole("admin"), async (req, res, next) => {
  try {
    const parsed = createCategorySchema.parse(req.body);
    const slug = toSlug(parsed.name);

    const existing = await collections().categories.findOne({ slug });
    if (existing) {
      throw new AppError("A category with this name already exists", 409);
    }

    const now = new Date();
    const doc = {
      name: parsed.name,
      slug,
      description: parsed.description,
      image: parsed.image,
      icon: parsed.icon || "UtensilsCrossed",
      createdAt: now,
      updatedAt: now,
    };

    const result = await collections().categories.insertOne(doc);
    res.status(201).json({
      success: true,
      message: "Category created successfully",
      data: { _id: result.insertedId, ...doc },
    });
  } catch (err) {
    next(err);
  }
});

// Admin: update category
router.patch("/:id", requireAuth, requireRole("admin"), async (req, res, next) => {
  try {
    const _id = parseObjectId(String(req.params.id), "category ID");
    const parsed = updateCategorySchema.parse(req.body);

    const existing = await collections().categories.findOne({ _id });
    if (!existing) {
      throw new AppError("Category not found", 404);
    }

    const updateFields: Record<string, unknown> = {
      ...parsed,
      updatedAt: new Date(),
    };

    if (parsed.name && parsed.name !== existing.name) {
      const newSlug = toSlug(parsed.name);
      const duplicate = await collections().categories.findOne({
        slug: newSlug,
        _id: { $ne: _id },
      });
      if (duplicate) {
        throw new AppError("Another category already uses that name", 409);
      }
      updateFields.slug = newSlug;
    }

    await collections().categories.updateOne({ _id }, { $set: updateFields });

    if (parsed.name && parsed.name !== existing.name) {
      await collections().packages.updateMany(
        { categoryId: _id.toString() },
        { $set: { categoryName: parsed.name, updatedAt: new Date() } }
      );
    }

    const updated = await collections().categories.findOne({ _id });
    res.json({
      success: true,
      message: "Category updated successfully",
      data: updated,
    });
  } catch (err) {
    next(err);
  }
});

// Admin: delete category
router.delete("/:id", requireAuth, requireRole("admin"), async (req, res, next) => {
  try {
    const _id = parseObjectId(String(req.params.id), "category ID");
    const existing = await collections().categories.findOne({ _id });
    if (!existing) {
      throw new AppError("Category not found", 404);
    }

    const linkedPackages = await collections().packages.countDocuments({
      categoryId: _id.toString(),
      isArchived: { $ne: true },
    });
    if (linkedPackages > 0) {
      throw new AppError(
        `Cannot delete category while ${linkedPackages} active package(s) use it. Reassign or remove those packages first.`,
        400
      );
    }

    await collections().categories.deleteOne({ _id });
    res.json({ success: true, message: "Category deleted successfully" });
  } catch (err) {
    next(err);
  }
});

export default router;
