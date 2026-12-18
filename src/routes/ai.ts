import { GoogleGenAI } from "@google/genai";
import { Router } from "express";
import { collections } from "../config/db";
import { env } from "../config/env";
import { AppError } from "../middleware/error";

const router = Router();

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

router.post("/chat", async (req, res, next) => {
  try {
    const message = typeof req.body?.message === "string" ? req.body.message.trim() : "";
    const history: ChatMessage[] = Array.isArray(req.body?.history)
      ? req.body.history.slice(-8)
      : [];

    if (!message || message.length > 1200) {
      throw new AppError("Please provide a valid question (1-1200 characters)", 400);
    }

    if (!env.geminiApiKey || env.geminiApiKey.includes("your_gemini")) {
      throw new AppError(
        "CaterPro AI Assistant is currently unavailable (GEMINI_API_KEY not configured).",
        503
      );
    }

    const [packages, categories] = await Promise.all([
      collections()
        .packages.find({
          isAvailable: true,
          isHiddenByAdmin: { $ne: true },
          isArchived: { $ne: true },
        })
        .sort({ isFeatured: -1, pricePerPerson: 1 })
        .limit(30)
        .toArray(),
      collections().categories.find({}).toArray(),
    ]);

    const packageContext =
      packages.length > 0
        ? packages
            .map((p) => {
              const menuSummary = p.menuItems
                .map((m) => `${m.name} (${m.category})`)
                .join(", ");
              return `- Package: "${p.name}" | ID: ${p._id?.toString()} | Category: ${
                p.categoryName
              } | Caterer: ${p.businessName} | Price: ${p.pricePerPerson} BDT/person | Min Guests: ${
                p.minGuests
              } | Link: /packages/${p._id?.toString()} | Menu: ${menuSummary}`;
            })
            .join("\n")
        : "No catering packages are currently published in the database.";

    const categoryContext = categories.map((c) => c.name).join(", ");

    const systemInstruction = `You are "CaterPro Assistant", the friendly and knowledgeable culinary & event planning AI concierge for CaterPro — an online catering service management platform.

Platform Rules & Workflow (answer FAQs accurately):
1. Customers browse packages, view fixed price per person and included menu items, and submit a booking request with event date, guest count (>= minimum guests), location, and special notes.
2. Total booking amount is strictly calculated as (Price Per Person × Guest Count). No price negotiation or advance/partial payments.
3. Pay-After-Service-Completion Model: When a Catering Manager accepts a request, the booking becomes Confirmed with no upfront payment. The manager updates progress (Confirmed -> Preparation -> In Progress -> Completed). Only AFTER the event is marked Completed can the customer pay the full amount securely online via Stripe.
4. After payment is verified as Paid, the customer can submit a review.

STRICT GROUNDING RULE:
- Recommend ONLY packages from the LIVE PLATFORM CATALOG below.
- NEVER invent package names, prices, minimum guest counts, or availability.
- If a user specifies a guest count and total budget (e.g., 80 guests, 40,000 BDT -> max 500 BDT/person), compute the exact total cost (pricePerPerson × guestCount), verify guestCount >= minGuests, and clearly explain which live packages fit or come closest.
- Include the exact package link path (e.g. /packages/<id>) when recommending a package so the customer can click it.
- Keep responses well-structured, concise, and helpful.

Available Categories: ${categoryContext || "General Catering"}

LIVE PLATFORM CATALOG:
${packageContext}`;

    const ai = new GoogleGenAI({ apiKey: env.geminiApiKey });

    const conversationTranscript = history
      .map((h) => `${h.role === "user" ? "Customer" : "CaterPro Assistant"}: ${h.content}`)
      .join("\n");

    const prompt = conversationTranscript
      ? `${conversationTranscript}\nCustomer: ${message}\nCaterPro Assistant:`
      : `Customer: ${message}\nCaterPro Assistant:`;

    const response = await ai.models.generateContent({
      model: env.geminiModel || "gemini-2.5-flash",
      contents: prompt,
      config: {
        systemInstruction,
        temperature: 0.4,
        maxOutputTokens: 700,
      },
    });

    const reply =
      response.text?.trim() ||
      "I am sorry, I could not generate a recommendation right now. Please try again.";

    res.json({
      success: true,
      data: {
        reply,
        packagesEvaluated: packages.length,
      },
    });
  } catch (err) {
    if (err instanceof AppError) {
      return next(err);
    }
    console.error("Gemini AI Assistant error:", err);
    return res.status(502).json({
      success: false,
      message:
        "CaterPro Assistant encountered a temporary AI service issue. Please try again in a moment.",
    });
  }
});

export default router;
