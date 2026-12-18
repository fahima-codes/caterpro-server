import { Router } from "express";
import { ObjectId } from "mongodb";
import { collections } from "../config/db";
import { requireAuth } from "../middleware/auth";
import { parseObjectId } from "../utils/validation";

const router = Router();

// Customer: list saved favorite packages
router.get("/", requireAuth, async (req, res, next) => {
  try {
    const items = await collections()
      .wishlists.find({ customerId: req.user!.id })
      .sort({ createdAt: -1 })
      .toArray();

    const pkgIds = items
      .map((i) => i.packageId)
      .filter((id) => ObjectId.isValid(id))
      .map((id) => new ObjectId(id));

    const packages =
      pkgIds.length > 0
        ? await collections()
            .packages.find({
              _id: { $in: pkgIds },
              isArchived: { $ne: true },
              isHiddenByAdmin: { $ne: true },
            })
            .toArray()
        : [];

    res.json({
      success: true,
      data: {
        packageIds: items.map((i) => i.packageId),
        packages,
      },
    });
  } catch (err) {
    next(err);
  }
});

// Customer: toggle package in wishlist
router.post("/:packageId", requireAuth, async (req, res, next) => {
  try {
    const packageId = parseObjectId(String(req.params.packageId), "package ID").toString();
    const existing = await collections().wishlists.findOne({
      customerId: req.user!.id,
      packageId,
    });

    if (existing) {
      await collections().wishlists.deleteOne({ _id: existing._id });
      return res.json({
        success: true,
        saved: false,
        message: "Removed from saved packages",
      });
    }

    await collections().wishlists.insertOne({
      customerId: req.user!.id,
      packageId,
      createdAt: new Date(),
    });

    return res.json({
      success: true,
      saved: true,
      message: "Saved to your wishlist",
    });
  } catch (err) {
    next(err);
  }
});

export default router;
