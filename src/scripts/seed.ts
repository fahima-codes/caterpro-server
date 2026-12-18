import { ObjectId } from "mongodb";
import { collections, connectDB } from "../config/db";

async function seed() {
  await connectDB();
  const now = new Date();

  const categorySeeds = [
    {
      name: "Wedding Catering",
      slug: "wedding-catering",
      description:
        "Grand multi-course wedding banquets, live chef stations, and royal desserts tailored for unforgettable receptions.",
      image:
        "https://images.unsplash.com/photo-1519225421980-715cb0215aed?auto=format&fit=crop&w=1200&q=80",
      icon: "HeartHandshake",
    },
    {
      name: "Corporate Catering",
      slug: "corporate-catering",
      description:
        "Executive luncheons, conference buffets, and boxed gourmet meals delivered with punctual precision.",
      image:
        "https://images.unsplash.com/photo-1555244162-803834f70033?auto=format&fit=crop&w=1200&q=80",
      icon: "Briefcase",
    },
    {
      name: "Birthday Party Catering",
      slug: "birthday-party-catering",
      description:
        "Crowd-pleasing celebratory menus, finger foods, artisanal sliders, and custom dessert bars for all ages.",
      image:
        "https://images.unsplash.com/photo-1530103862676-de8c9debad1d?auto=format&fit=crop&w=1200&q=80",
      icon: "Cake",
    },
    {
      name: "Outdoor Event Catering",
      slug: "outdoor-event-catering",
      description:
        "Live BBQ grills, garden cocktail stations, and weather-ready buffet setups for open-air venues.",
      image:
        "https://images.unsplash.com/photo-1529692236671-f1f6cf9683ba?auto=format&fit=crop&w=1200&q=80",
      icon: "Flame",
    },
    {
      name: "Family Gathering Catering",
      slug: "family-gathering-catering",
      description:
        "Warm traditional feasts, slow-cooked biryani platters, and homestyle favorites for intimate reunions.",
      image:
        "https://images.unsplash.com/photo-1544025162-d76694265947?auto=format&fit=crop&w=1200&q=80",
      icon: "Users",
    },
  ];

  const categoryMap = new Map<string, string>();
  for (const cat of categorySeeds) {
    const existing = await collections().categories.findOne({ slug: cat.slug });
    if (existing) {
      categoryMap.set(cat.slug, existing._id!.toString());
    } else {
      const res = await collections().categories.insertOne({
        ...cat,
        createdAt: now,
        updatedAt: now,
      });
      categoryMap.set(cat.slug, res.insertedId.toString());
    }
  }

  // Ensure demo manager profiles exist in `user` collection if not already present
  const demoManagers = [
    {
      email: "royalfeast@caterpro.demo",
      name: "Chef Tariq Rahman",
      role: "manager" as const,
      isActive: true,
      managerApproved: true,
      businessName: "Royal Feast Culinary House",
      businessDescription:
        "Award-winning wedding and heritage banquet caterers serving Dhaka and Chattogram since 2016.",
      businessImage:
        "https://images.unsplash.com/photo-1577219491135-ce391730fb2c?auto=format&fit=crop&w=900&q=80",
      phone: "+880 1711-000101",
      address: "House 42, Road 11, Banani, Dhaka",
    },
    {
      email: "saffronkitchen@caterpro.demo",
      name: "Nadia Karim",
      role: "manager" as const,
      isActive: true,
      managerApproved: true,
      businessName: "Saffron & Olive Events",
      businessDescription:
        "Contemporary corporate, birthday, and outdoor grill catering crafted with seasonal ingredients.",
      businessImage:
        "https://images.unsplash.com/photo-1556910103-1c02745aae4d?auto=format&fit=crop&w=900&q=80",
      phone: "+880 1711-000202",
      address: "Plot 18, Gulshan Avenue, Dhaka",
    },
  ];

  const managerIds: string[] = [];
  for (const m of demoManagers) {
    const existing = await collections().users.findOne({ email: m.email });
    if (existing) {
      managerIds.push(existing.id || existing._id.toString());
    } else {
      const id = new ObjectId();
      await collections().users.insertOne({
        _id: id,
        id: id.toString(),
        ...m,
        image: m.businessImage,
        createdAt: now,
        updatedAt: now,
      });
      managerIds.push(id.toString());
    }
  }

  const existingPackages = await collections().packages.countDocuments({});
  if (existingPackages === 0) {
    const packageSeeds = [
      {
        managerId: managerIds[0],
        managerName: demoManagers[0].name,
        businessName: demoManagers[0].businessName,
        name: "Grand Heritage Wedding Banquet",
        description:
          "Our signature wedding dining experience featuring slow-cooked saffron kacchi biryani, roasted lamb leg, reshmi kebab, and royal shahi tukra served by uniformed hospitality staff.",
        categoryId: categoryMap.get("wedding-catering")!,
        categoryName: "Wedding Catering",
        images: [
          "https://images.unsplash.com/photo-1555244162-803834f70033?auto=format&fit=crop&w=1200&q=80",
          "https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?auto=format&fit=crop&w=1200&q=80",
        ],
        pricePerPerson: 950,
        minGuests: 150,
        isAvailable: true,
        isFeatured: true,
        isHiddenByAdmin: false,
        additionalInfo: "Includes chafing dishes, porcelain tableware, and 4 hours of service.",
        menuItems: [
          {
            id: "m1",
            name: "Shahi Mutton Kacchi Biryani",
            description: "Aged basmati rice slow-cooked with marinated goat, saffron, and ghee.",
            category: "Main Course" as const,
            image:
              "https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?auto=format&fit=crop&w=800&q=80",
          },
          {
            id: "m2",
            name: "Charcoal Chicken Reshmi Kebab",
            description: "Silky cashew-marinated skewers grilled over live embers.",
            category: "Appetizer" as const,
            image:
              "https://images.unsplash.com/photo-1599487488170-d11ec9c172f0?auto=format&fit=crop&w=800&q=80",
          },
          {
            id: "m3",
            name: "Saffron Pistachio Firni & Jorda",
            description: "Traditional earthen-pot rice pudding topped with silver leaf.",
            category: "Dessert" as const,
          },
          {
            id: "m4",
            name: "Spiced Mint Borhani",
            description: "Chilled yogurt digestive blended with roasted cumin and fresh mint.",
            category: "Beverage" as const,
          },
        ],
      },
      {
        managerId: managerIds[1],
        managerName: demoManagers[1].name,
        businessName: demoManagers[1].businessName,
        name: "Executive Summit Buffet",
        description:
          "Designed for corporate conferences, town halls, and boardroom retreats. Clean, energized Mediterranean and Continental dishes built for effortless networking.",
        categoryId: categoryMap.get("corporate-catering")!,
        categoryName: "Corporate Catering",
        images: [
          "https://images.unsplash.com/photo-1540189549336-e6e99c3679fe?auto=format&fit=crop&w=1200&q=80",
        ],
        pricePerPerson: 650,
        minGuests: 30,
        isAvailable: true,
        isFeatured: true,
        isHiddenByAdmin: false,
        additionalInfo: "Setup completed 45 minutes before session break; eco-friendly serviceware.",
        menuItems: [
          {
            id: "m5",
            name: "Herb-Crusted Grilled Chicken",
            description: "Tender chicken supreme with rosemary jus and roasted baby potatoes.",
            category: "Main Course" as const,
          },
          {
            id: "m6",
            name: "Mediterranean Quinoa & Feta Salad",
            description: "Heirloom cherry tomatoes, cucumbers, olives, and lemon vinaigrette.",
            category: "Appetizer" as const,
          },
          {
            id: "m7",
            name: "Artisanal Tiramisu Cups",
            description: "Individual espresso-soaked mascarpone parfaits.",
            category: "Dessert" as const,
          },
          {
            id: "m8",
            name: "Freshly Brewed Tea & Cold Brew",
            description: "Single-origin coffee and spiced iced tea dispensers.",
            category: "Beverage" as const,
          },
        ],
      },
      {
        managerId: managerIds[1],
        managerName: demoManagers[1].name,
        businessName: demoManagers[1].businessName,
        name: "Celebration Birthday Feast",
        description:
          "Vibrant birthday buffet crafted for milestone parties and family celebrations, balancing crowd-favorite sliders, baked pasta, and festive desserts.",
        categoryId: categoryMap.get("birthday-party-catering")!,
        categoryName: "Birthday Party Catering",
        images: [
          "https://images.unsplash.com/photo-1555939594-58d7cb561ad1?auto=format&fit=crop&w=1200&q=80",
        ],
        pricePerPerson: 500,
        minGuests: 40,
        isAvailable: true,
        isFeatured: true,
        isHiddenByAdmin: false,
        additionalInfo: "Ideal for 40 to 250 guests; customizable spice levels for kids.",
        menuItems: [
          {
            id: "m9",
            name: "Smoky Beef & Brioche Sliders",
            description: "Juicy mini patties with caramelized onions and cheddar glaze.",
            category: "Appetizer" as const,
          },
          {
            id: "m10",
            name: "Creamy Alfredo Penne & Garlic Bread",
            description: "Baked parmesan pasta with grilled chicken strips and herbs.",
            category: "Main Course" as const,
          },
          {
            id: "m11",
            name: "Belgian Chocolate Brownie Bites",
            description: "Fudgy dark chocolate squares dusted with cocoa.",
            category: "Dessert" as const,
          },
          {
            id: "m12",
            name: "Sparkling Berry Lemonade",
            description: "Refreshing house-made strawberry citrus cooler.",
            category: "Beverage" as const,
          },
        ],
      },
      {
        managerId: managerIds[0],
        managerName: demoManagers[0].name,
        businessName: demoManagers[0].businessName,
        name: "Starlight Live BBQ & Grill",
        description:
          "An aromatic open-air grilling showcase with live charcoal skewers, garlic naan, smoky wings, and chilled mocktails for rooftop and garden parties.",
        categoryId: categoryMap.get("outdoor-event-catering")!,
        categoryName: "Outdoor Event Catering",
        images: [
          "https://images.unsplash.com/photo-1529692236671-f1f6cf9683ba?auto=format&fit=crop&w=1200&q=80",
        ],
        pricePerPerson: 780,
        minGuests: 50,
        isAvailable: true,
        isFeatured: true,
        isHiddenByAdmin: false,
        additionalInfo: "Includes 2 live grill chefs and full outdoor lighting setup.",
        menuItems: [
          {
            id: "m13",
            name: "Peri-Peri Flame Grilled Chicken",
            description: "Half-charred smoky chicken glazed with house chili citrus sauce.",
            category: "Main Course" as const,
          },
          {
            id: "m14",
            name: "Beef Seekh & Garlic Butter Naan",
            description: "Hand-minced spiced skewers paired with tandoori flatbread.",
            category: "Appetizer" as const,
          },
          {
            id: "m15",
            name: "Grilled Pineapple & Honey Glaze",
            description: "Caramelized skewers served warm with vanilla cream.",
            category: "Dessert" as const,
          },
        ],
      },
      {
        managerId: managerIds[0],
        managerName: demoManagers[0].name,
        businessName: demoManagers[0].businessName,
        name: "Homestyle Family Reunion Platter",
        description:
          "Warm, comforting traditional favorites prepared in generous sharing platters for anniversaries, Eid dinners, and intimate family get-togethers.",
        categoryId: categoryMap.get("family-gathering-catering")!,
        categoryName: "Family Gathering Catering",
        images: [
          "https://images.unsplash.com/photo-1504674900247-0877df9cc836?auto=format&fit=crop&w=1200&q=80",
        ],
        pricePerPerson: 450,
        minGuests: 25,
        isAvailable: true,
        isFeatured: false,
        isHiddenByAdmin: false,
        additionalInfo: "Delivered piping hot in insulated banquet warmers.",
        menuItems: [
          {
            id: "m16",
            name: "Morog Polao & Roast Chicken",
            description: "Fragrant butter-spiced polao served with classic Bangladeshi roast.",
            category: "Main Course" as const,
          },
          {
            id: "m17",
            name: "Shami Kebab & Crispy Salad",
            description: "Golden pan-seared lentil and beef patties.",
            category: "Appetizer" as const,
          },
          {
            id: "m18",
            name: "Classic Roshomalai",
            description: "Soft cottage cheese dumplings poached in saffron milk.",
            category: "Dessert" as const,
          },
        ],
      },
      {
        managerId: managerIds[1],
        managerName: demoManagers[1].name,
        businessName: demoManagers[1].businessName,
        name: "Ivory Pearl Reception Menu",
        description:
          "Elevated modern fusion wedding menu combining roasted duck breast, saffron risotto, artisanal grazing platters, and live gelato bars.",
        categoryId: categoryMap.get("wedding-catering")!,
        categoryName: "Wedding Catering",
        images: [
          "https://images.unsplash.com/photo-1414235077428-338989a2e8c0?auto=format&fit=crop&w=1200&q=80",
        ],
        pricePerPerson: 1350,
        minGuests: 100,
        isAvailable: true,
        isFeatured: true,
        isHiddenByAdmin: false,
        additionalInfo: "Includes white-glove plated or buffet presentation.",
        menuItems: [
          {
            id: "m19",
            name: "Truffle Wild Mushroom Risotto",
            description: "Creamy Arborio rice finished with aged parmesan.",
            category: "Main Course" as const,
          },
          {
            id: "m20",
            name: "Artisanal Mezze Grazing Table",
            description: "Hummus, baba ganoush, pita crisps, and marinated olives.",
            category: "Appetizer" as const,
          },
          {
            id: "m21",
            name: "Salted Caramel Mille-Feuille",
            description: "Crisp puff pastry layered with Madagascar vanilla custard.",
            category: "Dessert" as const,
          },
        ],
      },
    ];

    await collections().packages.insertMany(
      packageSeeds.map((p) => ({ ...p, createdAt: now, updatedAt: now }))
    );
  }

  const existingReviews = await collections().reviews.countDocuments({});
  if (existingReviews === 0) {
    const firstPkg = await collections().packages.findOne({});
    if (firstPkg) {
      await collections().reviews.insertMany([
        {
          bookingId: new ObjectId().toString(),
          packageId: firstPkg._id!.toString(),
          packageName: firstPkg.name,
          managerId: firstPkg.managerId,
          customerId: new ObjectId().toString(),
          customerName: "Farhana Yasmin",
          rating: 5,
          comment:
            "Every single dish arrived piping hot and the service team handled 220 wedding guests effortlessly. Being able to pay after completion gave our family complete peace of mind.",
          createdAt: now,
        },
        {
          bookingId: new ObjectId().toString(),
          packageId: firstPkg._id!.toString(),
          packageName: "Executive Summit Buffet",
          managerId: firstPkg.managerId,
          customerId: new ObjectId().toString(),
          customerName: "Tanvir Ahmed",
          rating: 5,
          comment:
            "Transparent per-person pricing saved us days of back-and-forth calls. Our annual leadership summit catering was right on schedule.",
          createdAt: now,
        },
        {
          bookingId: new ObjectId().toString(),
          packageId: firstPkg._id!.toString(),
          packageName: "Celebration Birthday Feast",
          managerId: firstPkg.managerId,
          customerId: new ObjectId().toString(),
          customerName: "Samira Chowdhury",
          rating: 5,
          comment:
            "CaterPro Assistant recommended the exact package for our 80-guest birthday budget! The sliders and pasta were gone in minutes.",
          createdAt: now,
        },
      ]);
    }
  }

  console.log("Seed completed successfully!");
  process.exit(0);
}

seed().catch((err) => {
  console.error("Seed error:", err);
  process.exit(1);
});
