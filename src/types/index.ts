import { ObjectId } from "mongodb";

export type UserRole = "customer" | "manager" | "admin";

export type BookingStatus =
  | "Pending"
  | "Confirmed"
  | "Preparation"
  | "In Progress"
  | "Completed"
  | "Rejected"
  | "Cancelled";

export type PaymentStatus = "Pending" | "Paid" | "Failed" | "Refunded";

export interface UserDoc {
  _id: ObjectId;
  id?: string;
  name: string;
  email: string;
  image?: string | null;
  role: UserRole;
  phone?: string;
  address?: string;
  isActive: boolean;
  businessName?: string;
  businessDescription?: string;
  businessImage?: string;
  managerApproved?: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface CategoryDoc {
  _id?: ObjectId;
  name: string;
  slug: string;
  description: string;
  image: string;
  icon?: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface MenuItem {
  id: string;
  name: string;
  description: string;
  category: "Appetizer" | "Main Course" | "Dessert" | "Beverage" | "Side Dish";
  image?: string;
}

export interface PackageDoc {
  _id?: ObjectId;
  managerId: string;
  managerName: string;
  businessName: string;
  name: string;
  description: string;
  categoryId: string;
  categoryName: string;
  images: string[];
  pricePerPerson: number;
  minGuests: number;
  menuItems: MenuItem[];
  additionalInfo?: string;
  isAvailable: boolean;
  isFeatured: boolean;
  isHiddenByAdmin: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface BookingDoc {
  _id?: ObjectId;
  bookingCode: string;
  customerId: string;
  customerName: string;
  customerEmail: string;
  customerPhone?: string;
  managerId: string;
  businessName: string;
  packageId: string;
  packageName: string;
  packageImage: string;
  categoryName: string;
  menuSnapshot: MenuItem[];
  pricePerPerson: number;
  guestCount: number;
  totalAmount: number;
  eventType: string;
  eventDate: Date;
  eventLocation: string;
  specialInstructions?: string;
  status: BookingStatus;
  paymentStatus: PaymentStatus;
  rejectionReason?: string;
  isFlagged?: boolean;
  adminNote?: string;
  statusHistory: {
    status: BookingStatus;
    updatedAt: Date;
    updatedBy: string;
    note?: string;
  }[];
  createdAt: Date;
  updatedAt: Date;
}

export interface TransactionDoc {
  _id?: ObjectId;
  transactionId: string;
  bookingId: string;
  bookingCode: string;
  customerId: string;
  customerName: string;
  customerEmail: string;
  managerId: string;
  businessName: string;
  amount: number;
  currency: string;
  paymentMethod: "Stripe";
  stripeSessionId?: string;
  stripePaymentIntentId?: string;
  status: PaymentStatus;
  paidAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface ReviewDoc {
  _id?: ObjectId;
  bookingId: string;
  packageId: string;
  packageName: string;
  managerId: string;
  customerId: string;
  customerName: string;
  customerImage?: string;
  rating: number;
  comment: string;
  createdAt: Date;
}

export interface WishlistDoc {
  _id?: ObjectId;
  customerId: string;
  packageId: string;
  createdAt: Date;
}
