import { ObjectId } from "mongodb";
import { z } from "zod";
import { AppError } from "../middleware/error";

export function parseObjectId(id: string, label = "ID"): ObjectId {
  if (!ObjectId.isValid(id)) {
    throw new AppError(`Invalid ${label}`, 400);
  }
  return new ObjectId(id);
}

export const menuItemSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(2, "Menu item name must be at least 2 characters").max(120),
  description: z.string().trim().min(3, "Menu item description is required").max(400),
  category: z.enum(["Appetizer", "Main Course", "Dessert", "Beverage", "Side Dish"]),
  image: z.string().trim().url("Invalid image URL").optional().or(z.literal("")),
});

export const createPackageSchema = z.object({
  name: z.string().trim().min(3, "Package name must be at least 3 characters").max(140),
  description: z.string().trim().min(15, "Description must be at least 15 characters").max(2000),
  categoryId: z.string().min(1, "Category is required"),
  images: z.array(z.string().trim().url("Invalid package image URL")).min(1, "At least one package image is required"),
  pricePerPerson: z.coerce.number().positive("Price per person must be positive").max(100000),
  minGuests: z.coerce.number().int().min(1, "Minimum guests must be at least 1").max(10000),
  menuItems: z.array(menuItemSchema).min(1, "Include at least one menu item"),
  additionalInfo: z.string().trim().max(1500).optional(),
  isAvailable: z.boolean().optional().default(true),
  isFeatured: z.boolean().optional().default(false),
});

export const updatePackageSchema = createPackageSchema.partial();

export const createCategorySchema = z.object({
  name: z.string().trim().min(2, "Category name is required").max(80),
  description: z.string().trim().min(5, "Category description is required").max(400),
  image: z.string().trim().url("Valid category image URL is required"),
  icon: z.string().trim().max(60).optional(),
});

export const updateCategorySchema = createCategorySchema.partial();

export const createBookingSchema = z.object({
  packageId: z.string().min(1, "Package ID is required"),
  guestCount: z.coerce.number().int().positive("Guest count must be a positive integer"),
  eventType: z.string().trim().min(2, "Event type is required").max(100),
  eventDate: z.string().refine((val) => {
    const parsed = new Date(val);
    if (Number.isNaN(parsed.getTime())) return false;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return parsed >= today;
  }, "Event date must be today or in the future"),
  eventLocation: z.string().trim().min(4, "Event location is required").max(300),
  customerPhone: z.string().trim().min(6, "Contact phone is required").max(30).optional(),
  specialInstructions: z.string().trim().max(1000).optional(),
});

export const createReviewSchema = z.object({
  bookingId: z.string().min(1, "Booking ID is required"),
  rating: z.coerce.number().int().min(1).max(5),
  comment: z.string().trim().min(5, "Review comment must be at least 5 characters").max(1000),
});

export const updateProfileSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  image: z.string().trim().url().optional().or(z.literal("")),
  phone: z.string().trim().max(30).optional(),
  address: z.string().trim().max(300).optional(),
  businessName: z.string().trim().min(2).max(140).optional(),
  businessDescription: z.string().trim().max(1000).optional(),
  businessImage: z.string().trim().url().optional().or(z.literal("")),
});
